const assert = require("node:assert");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const baseURL = process.env.DEMO_URL || "http://127.0.0.1:4173/";
const outputDir = path.join(__dirname, "..", "screenshots");
fs.mkdirSync(outputDir, { recursive: true });

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const results = [];
const record = (id, detail) => results.push({ id, ok: true, detail });

async function openIssue(page, taskId, issue) {
  await page.locator(`[data-product-id="${taskId}"] [data-action="open-exception"]`).click();
  await page.locator(`[data-action="choose-issue"][data-issue="${issue}"]`).click();
}

async function assertNoInventedUI(page) {
  const selectors = [
    '[data-screen-id="document-pipeline"]',
    '[data-screen-id="replacement-result"]',
    '[data-screen-id="batch-result"]',
    '[data-screen-id="ticket-result"]',
    '[data-action="remove-batch"]',
    ".sumline",
    ".toast"
  ];
  for (const selector of selectors) assert.strictEqual(await page.locator(selector).count(), 0, `仍存在越界 UI：${selector}`);
}

async function checkViewport(page, width, height, name) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => window.__P1_DEMO__.reset());
  const metrics = await page.evaluate(() => ({
    bodyScroll: document.body.scrollWidth,
    bodyClient: document.body.clientWidth,
    deviceScroll: document.querySelector(".device").scrollWidth,
    deviceClient: document.querySelector(".device").clientWidth
  }));
  assert(metrics.bodyScroll <= metrics.bodyClient, `${name} body 横向溢出`);
  assert(metrics.deviceScroll <= metrics.deviceClient, `${name} device 横向溢出`);
  await page.screenshot({ path: path.join(outputDir, `${name}.png`), fullPage: true });
  record(name.toUpperCase(), "无横向溢出");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const consoleProblems = [];
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) consoleProblems.push(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => consoleProblems.push(`pageerror: ${error.message}`));

  try {
    await page.goto(baseURL, { waitUntil: "networkidle" });
    await page.locator('[data-screen-id="shelf-list"]').waitFor();
    await assertNoInventedUI(page);
    assert.strictEqual(await page.locator(".summary-strip, .bottom-toolbar").count(), 0, "顶部汇总或底部提交条仍存在");
    const defaultPath = path.join(outputDir, "default-390x844.png");
    await page.screenshot({ path: defaultPath, fullPage: true });

    await page.locator('[data-product-id="shelf-task-7301"] [data-action="open-exception"]').click();
    const secondHero = await page.locator('[data-region="current-product"]').innerText();
    assert(secondHero.includes("阿莫西林胶囊") && secondHero.includes("处方分类：处方药"), "第二张卡未绑定自己的商品数据");
    await page.locator('[data-action="close-modal"]').click();
    await page.locator('[data-product-id="shelf-task-7314"] [data-action="open-exception"]').click();
    const thirdHero = await page.locator('[data-region="current-product"]').innerText();
    assert(thirdHero.includes("布洛芬缓释胶囊") && thirdHero.includes("存储分类：常温"), "第三张卡未绑定自己的商品数据");
    record("TASK-MAP", "三张任务卡分别打开自己的当前商品资料");

    await page.evaluate(() => window.__P1_DEMO__.reset());
    await openIssue(page, "shelf-task-7295", "location");
    const hero = await page.locator('[data-region="current-product"]').innerText();
    assert(hero.includes("处方分类：非处方药") && hero.includes("存储分类：常温"), "当前商品资料缺少处方或存储分类");
    const noDrug = page.locator('[data-candidate-id="candidate-no-drugid"]');
    assert(await noDrug.isDisabled(), "无 drugid 候选未置灰禁用");
    assert((await noDrug.innerText()).includes("商品无drugid不可选择入库，请联系管理员处理"), "无 drugid 提示不精确");
    const validCandidate = page.locator('[data-candidate-id="candidate-valid"]');
    assert.strictEqual(await page.locator('.candidate .radio, .candidate input[type="checkbox"], .candidate input[type="radio"]').count(), 0, "候选卡仍显示勾选控件");
    assert.strictEqual(await validCandidate.evaluate((element) => element.tagName), "BUTTON", "候选商品未使用整卡点击目标");
    assert((await validCandidate.innerText()).includes("条码：6901070392017"), "替换品未展示条码");
    await page.selectOption("#storage-category", "冷藏");
    await page.locator('[data-action="confirm-storage"]').click();
    await page.locator('[data-screen-id="operation-loading"]').waitFor();
    const locking = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(locking.busy && locking.backend.taskLockedDuringOperation, "加载期间未锁定当前上架任务");
    await page.locator('[data-layer="main-dialog"]').waitFor({ state: "detached", timeout: 3000 });
    const storageState = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(storageState.tasks[0].product.storage === "冷藏", "存储分类未更新");
    assert(storageState.backend.baseStorageUpdated && storageState.backend.recommendationRefreshed && storageState.backend.searchRefreshed, "存储分类后台联动不完整");
    await assertNoInventedUI(page);
    record("STORAGE", "未选择替换品时无需二次确认；单一加载后刷新分类、货位和列表");

    await page.evaluate(() => window.__P1_DEMO__.reset());
    await openIssue(page, "shelf-task-7295", "product");
    assert.strictEqual(await page.locator('[data-action="confirm-storage"]').count(), 0, "商品资料路径出现了额外确定按钮");
    await page.locator('[data-candidate-id="candidate-valid"]').click();
    await page.locator('[data-screen-id="replacement-confirm"]').waitFor();
    const compare = await page.locator(".compare").innerText();
    assert(compare.includes("条码：6901339910327") && compare.includes("条码：6901070392017"), "二次确认未展示替换前后完整资料");
    await page.locator('[data-action="confirm-replacement"]').click();
    await page.locator('[data-screen-id="operation-loading"]').waitFor();
    await page.locator('[data-layer="main-dialog"]').waitFor({ state: "detached", timeout: 3000 });
    const replacementState = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(replacementState.tasks[0].product.code === "80004123", "替换后最新列表商品未更新");
    const flow = replacementState.backend;
    assert(flow.returnOrderGenerated && flow.returnOrderPushedToWarehouse && flow.oldShelfTaskOffset, "采退与仓店对冲内部状态缺失");
    assert(flow.purchaseOrderGenerated && flow.oneClickInboundSubmitted && flow.splitChecked, "采购、一键入库或拆零检查内部状态缺失");
    assert(flow.inboundOrderPushedToWarehouse && flow.newShelfTaskGenerated && flow.searchRefreshed, "新上架任务或搜索刷新内部状态缺失");
    assert.strictEqual(await page.getByText(/采退单|采购单|入库单/).count(), 0, "后台单据被错误展示到前台");
    await page.screenshot({ path: path.join(outputDir, "replacement-refreshed-390x844.png"), fullPage: true });
    record("REPLACEMENT", "置灰候选、完整二次确认、单一加载和内部单据链路通过");

    await page.evaluate(() => window.__P1_DEMO__.reset());
    await openIssue(page, "shelf-task-7295", "batch");
    assert.strictEqual(await page.locator('[data-batch-id="batch-1"] [data-field="qty"]').count(), 0, "单批不应展示数量");
    await page.locator('[data-batch-id="batch-1"] [data-field="batchNo"]').fill("20241101S");
    await page.locator('[data-action="confirm-batches"]').click();
    await page.locator('[data-screen-id="operation-loading"]').waitFor();
    await page.locator('[data-layer="main-dialog"]').waitFor({ state: "detached", timeout: 3000 });
    const singleState = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(singleState.lastOperation === "batch" && Object.keys(singleState.traceCodes).length === 0, "单批错误进入追溯码步骤");
    assert(singleState.backend.returnOrderGenerated && singleState.backend.searchRefreshed, "单批后台链路未完成");
    record("BATCH-SINGLE", "单批不展示数量、不进入追溯码；单一加载后刷新");

    await page.evaluate(() => window.__P1_DEMO__.reset());
    await openIssue(page, "shelf-task-7295", "batch");
    await page.locator('[data-action="add-batch"]').click();
    assert.strictEqual(await page.locator('[data-action="remove-batch"]').count(), 0, "新增批次出现了需求未定义的删除");
    for (const field of ["qty", "batchNo", "expiryDate", "productionDate"]) {
      assert.strictEqual(await page.locator(`[data-batch-id="batch-2"] [data-field="${field}"]`).inputValue(), "", `新增批次 ${field} 未保持空值`);
    }
    await page.locator('[data-batch-id="batch-1"] [data-field="qty"]').fill("2");
    await page.locator('[data-batch-id="batch-2"] [data-field="qty"]').fill("2");
    await page.locator('[data-batch-id="batch-2"] [data-field="batchNo"]').fill("20241101");
    await page.locator('[data-batch-id="batch-2"] [data-field="expiryDate"]').fill("2027-01-09");
    await page.locator('[data-batch-id="batch-2"] [data-field="productionDate"]').fill("2025-01-10");
    await page.locator('[data-action="confirm-batches"]').click();
    await page.getByText("不同批次之间批号不可相同，请检查！").waitFor();
    await page.locator('[data-batch-id="batch-2"] [data-field="batchNo"]').fill("20250110B");
    await page.locator('[data-batch-id="batch-2"] [data-field="qty"]').fill("3");
    await page.locator('[data-action="confirm-batches"]').click();
    await page.getByText("批次数量之和必须等于剩余待上架数量，请检查！").waitFor();
    await page.locator('[data-batch-id="batch-2"] [data-field="qty"]').fill("2");
    await page.locator('[data-action="confirm-batches"]').click();
    await page.locator('[data-screen-id="trace-code-editor"]').waitFor();
    record("BATCH-GUARDS", "新增空批次、数量合规和新版批号校重通过");

    assert.strictEqual(await page.locator('[data-action="open-package"]').count(), 2, "每个批次没有各自的大中包装码入口");
    await page.locator('[data-batch-id="batch-1"] [data-action="open-package"]').click();
    await page.locator("#package-code").fill("1234567890123456789");
    assert(await page.locator("#package-code").evaluate((node) => node.classList.contains("invalid")), "大中包装码不足20位未显示红色");
    await page.locator('[data-action="confirm-package"]').click();
    await page.getByText("请输入20位追溯码").waitFor();
    await page.locator("#package-code").fill("12345678901234567890");
    assert(await page.locator("#package-code").evaluate((node) => node.classList.contains("valid")), "大中包装码20位未显示蓝色");
    await page.locator('[data-action="confirm-package"]').click();
    await page.locator('[data-layer="package-dialog"]').waitFor({ state: "detached" });
    assert.strictEqual(await page.locator(".toast").count(), 0, "包装码成功后出现了需求未定义的 toast");
    const afterPackage = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(afterPackage.traceCodes["batch-1-0"] && afterPackage.traceCodes["batch-1-1"], "大中包装码未写入当前批次");
    assert(!afterPackage.traceCodes["batch-2-0"], "大中包装码越界写入其他批次");
    await page.locator('[data-batch-id="batch-1"] [data-action="open-package"]').click();
    await page.locator("#package-code").fill("12345678901234567890");
    await page.locator('[data-action="confirm-package"]').click();
    await page.getByText("剩余可录入条码数量不够").waitFor();
    await page.getByRole("button", { name: "取消", exact: true }).click();

    const clearButtons = page.locator('[data-action="clear-code"]');
    assert(await clearButtons.evaluateAll((buttons) => buttons.every((button) => button.textContent.trim() === "清空")), "追溯码行按钮不是清空");
    await page.locator('[data-trace-key="batch-1-0"][data-action="clear-code"]').click();
    await page.locator('[data-trace-key="batch-2-1"][data-action="trace-input"]').fill("69012345678900000004");
    assert.strictEqual(await page.evaluate(() => document.activeElement?.id), "trace-batch-1-0", "20位完成后未聚焦全局最小未完成行");
    await page.locator('[data-trace-key="batch-1-0"][data-action="trace-input"]').fill("69012345678900000005");
    await page.locator('[data-trace-key="batch-2-0"][data-action="trace-input"]').fill("69012345678900000004");
    assert.strictEqual((await page.locator('[data-trace-key="batch-2-0"][data-action="trace-input"]').inputValue()).length, 19, "手工重复未退回19位");
    await page.getByText("请勿录入相同追溯码").waitFor();

    const scanInvalid = await page.evaluate(() => window.__P1_DEMO__.scanTrace("batch-2-0", "123"));
    assert.strictEqual(scanInvalid, false, "非20位扫码被错误接受");
    await page.getByText("请扫描追溯码录入").waitFor();
    const scanDuplicate = await page.evaluate(() => window.__P1_DEMO__.scanTrace("batch-2-0", "69012345678900000004"));
    assert.strictEqual(scanDuplicate, false, "同批次重复扫码被错误接受");
    const scanValid = await page.evaluate(() => window.__P1_DEMO__.scanTrace("batch-2-0", "69012345678900000003"));
    assert.strictEqual(scanValid, true, "有效扫码未覆盖当前输入行");
    const codes = await page.locator(".trace-input").evaluateAll((inputs) => inputs.map((input) => input.value));
    assert(codes.length === 4 && codes.every((code) => code.length === 20), "追溯码未全部补齐20位");
    await page.screenshot({ path: path.join(outputDir, "trace-codes-390x844.png"), fullPage: true });
    record("TRACE", "红蓝状态、全局最小序号聚焦、清空、手工重复、扫码与批内包装码通过");

    await page.evaluate(() => window.__P1_DEMO__.setCurrentTaskEligibility(false, ""));
    await page.locator('[data-action="confirm-trace"]').click();
    await page.getByText("当前商品不再满足入库前提，请提报工单说明异常").waitFor();
    assert.strictEqual(await page.locator('[data-screen-id="operation-loading"]').count(), 0, "商品失效后仍进入加载");
    await page.evaluate(() => window.__P1_DEMO__.setCurrentTaskEligibility(true, "DRG-80000001"));
    await page.locator('[data-action="confirm-trace"]').click();
    await page.locator('[data-screen-id="operation-loading"]').waitFor();
    await page.locator('[data-layer="main-dialog"]').waitFor({ state: "detached", timeout: 3000 });
    const batchState = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(batchState.backend.returnOrderGenerated && batchState.backend.searchRefreshed, "批次后置内部链路或搜索刷新缺失");
    await assertNoInventedUI(page);
    record("BATCH-FINAL", "最终商品准入守卫、单一加载和后台链路通过");

    await page.evaluate(() => window.__P1_DEMO__.reset());
    await openIssue(page, "shelf-task-7295", "batch");
    await page.locator('[data-action="add-batch"]').click();
    await page.locator('[data-batch-id="batch-1"] [data-field="qty"]').fill("3");
    await page.locator('[data-batch-id="batch-2"] [data-field="qty"]').fill("1");
    await page.locator('[data-batch-id="batch-2"] [data-field="batchNo"]').fill("20250110C");
    await page.locator('[data-batch-id="batch-2"] [data-field="expiryDate"]').fill("2027-01-09");
    await page.locator('[data-batch-id="batch-2"] [data-field="productionDate"]').fill("2025-01-10");
    await page.locator('[data-action="confirm-batches"]').click();
    await page.locator('[data-screen-id="trace-code-editor"]').waitFor();
    await page.evaluate(() => window.__P1_DEMO__.scanTrace("batch-1-0", "69012345678123456001"));
    await page.locator('[data-batch-id="batch-1"] [data-action="open-package"]').click();
    await page.locator("#package-code").fill("12345678901234567890");
    await page.locator('[data-action="confirm-package"]').click();
    await page.getByText("请勿录入相同追溯码").waitFor();
    record("PACKAGE-DUP", "大中包装拆包结果与同批次已录码重复时使用需求原文拦截");

    await page.evaluate(() => window.__P1_DEMO__.reset());
    await openIssue(page, "shelf-task-7295", "ticket");
    await page.locator('[data-action="submit-ticket"]').click();
    await page.locator('[data-layer="main-dialog"]').waitFor({ state: "detached" });
    const ticketState = await page.evaluate(() => window.__P1_DEMO__.getState());
    assert(ticketState.ticketSubmitted, "工单表单确定未完成内部提交");
    await assertNoInventedUI(page);
    await page.locator(".tab").nth(1).click();
    assert.strictEqual(await page.locator(".toast").count(), 0, "标签页点击出现了越界提示");
    record("TICKET", "工单只保留表单，无自造必填 toast、工单号或结果页");

    await page.evaluate(() => window.__P1_DEMO__.reset());
    const resetPath = path.join(outputDir, "default-reset-390x844.png");
    await page.screenshot({ path: resetPath, fullPage: true });
    assert.strictEqual(sha256(defaultPath), sha256(resetPath), "默认静态基线 reset 后不一致");
    record("STATIC-REG", "默认页 reset 截图逐字节一致");

    await checkViewport(page, 1440, 900, "default-1440x900");
    await checkViewport(page, 1280, 800, "default-1280x800");
    await checkViewport(page, 390, 844, "default-final-390x844");

    assert.strictEqual(consoleProblems.length, 0, `控制台问题：${consoleProblems.join(" | ")}`);
    record("CONSOLE", "0 error / 0 warning / 0 pageerror");
    console.log(JSON.stringify({ ok: true, baseURL, results, consoleProblems }, null, 2));
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: error.stack, results, consoleProblems }, null, 2));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
