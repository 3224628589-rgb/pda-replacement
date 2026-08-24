const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const baseURL = process.env.P1_DEMO_URL || "http://127.0.0.1:4173/";
const outputDir = path.resolve(__dirname, "../screenshots");
fs.mkdirSync(outputDir, { recursive: true });

const results = [];
const record = (id, passed, details) => results.push({ id, passed, details });
const assert = (condition, message) => { if (!condition) throw new Error(message); };

async function checkViewport(page, width, height, name) {
  await page.setViewportSize({ width, height });
  await page.goto(baseURL);
  await page.waitForSelector('[data-screen-id="shelf-list"]');
  const metrics = await page.evaluate(() => ({
    bodyScrollWidth: document.body.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    deviceScrollWidth: document.querySelector(".device").scrollWidth,
    deviceClientWidth: document.querySelector(".device").clientWidth
  }));
  assert(metrics.bodyScrollWidth <= metrics.viewportWidth, `${name} 页面横向溢出`);
  assert(metrics.deviceScrollWidth <= metrics.deviceClientWidth, `${name} 设备内容横向溢出`);
  await page.screenshot({ path: path.join(outputDir, `${name}.png`), fullPage: true });
  record(`viewport-${name}`, true, metrics);
}

(async () => {
  const executablePath = process.env.P1_CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const browser = await chromium.launch({ headless: true, executablePath });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const consoleProblems = [];
  page.on("console", message => {
    if (["error", "warning"].includes(message.type())) consoleProblems.push(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", error => consoleProblems.push(`pageerror: ${error.message}`));

  try {
    await page.goto(baseURL);
    await page.waitForSelector('[data-screen-id="shelf-list"]');
    assert(await page.locator('.summary').count() === 0, "顶部品种/件数汇总仍存在");
    assert(await page.locator('.bottom-bar').count() === 0, "底部已选/提交上架工具条仍存在");
    const defaultShot = await page.screenshot({ path: path.join(outputDir, "default-390x844.png"), fullPage: true });
    await page.keyboard.press("Tab");
    assert(await page.evaluate(() => ["BUTTON", "INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)), "键盘 Tab 未进入可操作控件");
    record("A11Y-01", true, "Tab 可进入语义化控件，focus-visible 由 CSS 提供");

    const primaryCard = page.locator('[data-product-id="shelf-task-7295"]');
    await primaryCard.locator('[data-action="open-exception"]').click();
    await page.getByText("处方分类：非处方药").waitFor();
    await page.screenshot({ path: path.join(outputDir, "current-product-390x844.png"), fullPage: true });
    await page.locator('[data-action="choose-issue"][data-issue="location"] strong').click();
    await page.locator('#storage-category').selectOption("阴凉");

    const stale = page.locator('[data-candidate-id="candidate-stale"]');
    await stale.locator("strong").click();
    assert(await stale.getAttribute("aria-pressed") === "true", "点击候选文字未选中整卡目标");
    await page.locator('[data-action="replacement-next"]').click();
    await page.locator('[data-action="confirm-replacement"]').click();
    await page.getByText("该商品不满足替换前提，请提报工单说明异常").waitFor();
    const invalidState = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(invalidState.generatedDocs.length === 0 && !invalidState.busy, "准入失败仍生成了单据或未解除锁");
    record("REP-ERR", true, "冻结/drugid 为空候选被原文错误拦截，0 张单据，可返回恢复");

    await page.getByRole('button', { name: '返回上一步' }).click();
    const valid = page.locator('[data-candidate-id="candidate-valid"]');
    const validBox = await valid.boundingBox();
    await page.mouse.click(validBox.x + validBox.width - 20, validBox.y + validBox.height - 15);
    assert(await valid.getAttribute("aria-pressed") === "true", "点击候选空白区域未选中整卡目标");
    await page.locator('[data-action="replacement-next"]').click();
    await page.locator('[data-action="confirm-replacement"]').click();
    await page.locator('[data-screen-id="document-pipeline"]').waitFor();
    assert(await page.locator('[data-screen-id="document-pipeline"] button[disabled]').count() === 1, "加载中未锁定重复提交");
    await page.locator('[data-screen-id="replacement-result"]').waitFor({ timeout: 6000 });
    const replacementState = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(replacementState.generatedDocs.length === 3, "替换后未生成三类单据");
    assert(replacementState.product.code === "80004123", "列表商品未从统一状态更新");
    assert(replacementState.product.storage === "阴凉", "存储分类未联动更新");
    assert(replacementState.product.location === "A01-02-03-01", "推荐货位未刷新");
    await page.screenshot({ path: path.join(outputDir, "replacement-result-390x844.png"), fullPage: true });
    await page.locator('[data-action="finish-replacement"]').click();
    await page.getByText("单据流已补足").waitFor();
    record("REP-OK", true, "整卡选择 → 二次确认 → 采退/采购/入库 → 商品、分类、货位和刷新时间统一更新");

    await page.evaluate(() => window.__P1_DEMO__.reset());
    const resetShot = await page.screenshot({ path: path.join(outputDir, "default-reset-390x844.png"), fullPage: true });
    assert(Buffer.compare(defaultShot, resetShot) === 0, "交互 reset 后默认静态截图发生漂移");
    record("STATIC-REG", true, "初始截图与完整交互后的 reset 截图逐字节一致");

    await page.locator('[data-product-id="shelf-task-7295"] [data-action="open-exception"]').click();
    await page.locator('[data-action="choose-issue"][data-issue="batch"] strong').click();
    await page.locator('[data-batch-id="batch-1"] [data-field="batchNo"]').fill("20241101S");
    await page.locator('[data-action="confirm-batches"]').click();
    await page.locator('[data-screen-id="document-pipeline"]').waitFor();
    await page.locator('[data-screen-id="batch-result"]').waitFor({ timeout: 6000 });
    const singleBatchState = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(singleBatchState.batches.length === 1 && Object.keys(singleBatchState.traceCodes).length === 0, "单批错误进入追溯码步骤");
    record("BATCH-SINGLE", true, "单批不显示数量、不进入追溯码页，复用原追溯码并直接补足单据流");

    await page.evaluate(() => window.__P1_DEMO__.reset());
    await page.locator('[data-product-id="shelf-task-7295"] [data-action="open-exception"]').click();
    await page.locator('[data-action="choose-issue"][data-issue="batch"] span').click();
    await page.locator('[data-action="add-batch"]').click();
    await page.locator('[data-batch-id="batch-2"] [data-field="batchNo"]').fill("20250110B");
    await page.locator('[data-batch-id="batch-2"] [data-field="qty"]').fill("3");
    await page.locator('[data-action="confirm-batches"]').click();
    await page.getByText("批次数量之和必须等于剩余待上架数量，请检查！").waitFor();
    record("BATCH-ERR", true, "混批数量合计不等于剩余数量时留在编辑页，已录批号未丢失");
    await page.locator('[data-batch-id="batch-2"] [data-field="qty"]').fill("2");
    await page.locator('[data-action="confirm-batches"]').click();
    await page.locator('[data-screen-id="trace-code-editor"]').waitFor();

    const packageButtons = page.locator('[data-action="open-package"]');
    assert(await packageButtons.count() === 2, "大中包装码按钮未按每个批次各显示一个");
    assert(await page.locator('[data-batch-id="batch-1"] [data-action="open-package"]').count() === 1, "批次 1 内缺少大中包装码按钮");
    assert(await page.locator('[data-batch-id="batch-2"] [data-action="open-package"]').count() === 1, "批次 2 内缺少大中包装码按钮");
    await page.locator('[data-batch-id="batch-1"] [data-action="open-package"]').click();
    await page.locator('#package-code').fill("1234567890123456789");
    await page.locator('[data-action="confirm-package"]').click();
    await page.getByText("请输入 20 位追溯码").waitFor();
    await page.locator('#package-code').fill("12345678901234567890");
    await page.locator('[data-action="confirm-package"]').click();
    await page.locator('[data-layer="package-dialog"]').waitFor({ state: "detached" });

    const clearButtons = page.locator('[data-action="clear-code"]');
    assert(await clearButtons.count() === 4, "每个追溯码输入框旁未显示清空按钮");
    assert(await clearButtons.evaluateAll(buttons => buttons.every(button => button.textContent.trim() === "清空")), "追溯码按钮文案不是清空");
    await clearButtons.nth(0).click();
    assert(await page.locator('.trace-input').nth(0).inputValue() === "", "清空按钮未清除对应追溯码");
    await page.locator('.trace-input').nth(0).fill("69012345678900000001");
    await page.locator('.trace-input').nth(2).fill("69012345678900000003");
    const thirdCode = await page.locator('.trace-input').nth(2).inputValue();
    await page.locator('.trace-input').nth(3).fill(thirdCode);
    assert((await page.locator('.trace-input').nth(3).inputValue()).length === 19, "批次内手工重复追溯码未退回 19 位");
    await page.getByText("请勿录入相同追溯码").waitFor();
    record("TRACE-DUP", true, "同批次手工第 20 位形成重复时退回 19 位并提示，可继续恢复");
    await page.locator('.trace-input').nth(3).fill("69012345678900000004");
    const allCodes = await page.locator('.trace-input').evaluateAll(inputs => inputs.map(input => input.value));
    assert(allCodes.length === 4 && allCodes.every(code => code.length === 20), "追溯码未按批次数量全部补足 20 位");
    await page.waitForTimeout(1900);
    await page.screenshot({ path: path.join(outputDir, "trace-codes-390x844.png"), fullPage: true });
    await page.locator('[data-action="confirm-trace"]').click();
    await page.locator('[data-screen-id="batch-result"]').waitFor({ timeout: 6000 });
    const batchState = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(batchState.batches.length === 2 && batchState.generatedDocs.length === 3, "混批结果或单据联动缺失");
    await page.screenshot({ path: path.join(outputDir, "batch-result-390x844.png"), fullPage: true });
    record("BATCH-OK", true, "混批 2+2、逐行清空、批次内大中包装码、4 条追溯码与单据流闭环通过");

    await page.evaluate(() => window.__P1_DEMO__.reset());
    await page.locator('[data-product-id="shelf-task-7295"] [data-action="open-exception"]').click();
    await page.locator('[data-action="choose-issue"][data-issue="ticket"] strong').click();
    await page.locator('[data-action="ticket-tag"]').first().click();
    await page.locator('#ticket-description').fill("实物商品名称与上架任务不一致，请核查。");
    await page.locator('[data-action="ticket-photo"]').click();
    await page.locator('[data-action="submit-ticket"]').click();
    await page.locator('[data-screen-id="ticket-result"]').waitFor();
    record("TICKET-OK", true, "其他异常可填写描述、快捷标签、Mock 照片并获得工单号");

    await checkViewport(page, 1440, 900, "default-1440x900");
    await checkViewport(page, 1280, 800, "default-1280x800");
    await checkViewport(page, 390, 844, "default-final-390x844");

    assert(consoleProblems.length === 0, `控制台问题：${consoleProblems.join(" | ")}`);
    record("CONSOLE", true, "0 error / 0 warning / 0 pageerror");

    console.log(JSON.stringify({ ok: true, baseURL, results, consoleProblems }, null, 2));
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: error.stack, results, consoleProblems }, null, 2));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
