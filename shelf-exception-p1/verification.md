# Verification

- 最后验收时间：2026-08-24 16:55（Asia/Shanghai）
- 飞书 revision：`1439`
- 浏览器：本机 Google Chrome，由 Playwright 真实驱动
- 自动化入口：`tests/e2e.cjs`
- 结果：13 组断言全部通过，控制台 `0 error / 0 warning / 0 pageerror`

| 用例 ID | 初始 fixture | 操作步骤 | 状态 / 页面断言 | 证据 | 结果 |
| --- | --- | --- | --- | --- | --- |
| A11Y-01 | 默认待上架列表 | 键盘 Tab | 焦点进入语义化按钮，存在 `focus-visible` | 自动化日志 | 通过 |
| REP-ERR | 目标商品 + 过期替换候选 | 异常 → 货位 → 选过期候选 → 二次确认 | 状态 / `drugid` 守卫拦截；0 张单据；加载锁解除 | 自动化日志 | 通过 |
| REP-OK | 目标商品 + 有效候选 | 点击候选文字与卡片空白 → 确认 | 生成采退 / 采购 / 入库 3 张 Mock 单据；商品、分类、货位、刷新时间同源更新 | `screenshots/replacement-result-390x844.png` | 通过 |
| STATIC-REG | 默认 fixture | 完成替换后调用 reset | 初始与 reset 截图逐字节一致 | `default-390x844.png` / `default-reset-390x844.png` | 通过 |
| BATCH-SINGLE | 1 批，剩余 4 | 修改批号 → 确定 | 不展示数量、不进入追溯码；直接补单 | 自动化日志 | 通过 |
| BATCH-ERR | 2 批，数量 2+3 | 混批确定 | 原文数量合计错误；留在编辑页且批号不丢失 | 自动化日志 | 通过 |
| UI-CORRECTION | 用户标注截图 | 检查默认页与当前商品资料 | 顶部汇总、底部提交条 DOM 均为 0；当前商品资料显示处方分类 | `default-390x844.png` / `current-product-390x844.png` | 通过 |
| TRACE-DUP | 混批 2+2 | 同批次手工录入重复码 | 重复码退回 19 位并提示；跨批次不误判 | 自动化日志 | 通过 |
| BATCH-OK | 混批 2+2 | 批次 1 大中包装码填 2 条；逐行清空与手工补录 → 确定 | 4 个输入框旁均为“清空”；每个批次卡片各 1 个大中包装码入口；只写当前批次；2 批结果与 3 张单据同源闭环 | `trace-codes-390x844.png` / `batch-result-390x844.png` | 通过 |
| TICKET-OK | 默认 fixture | 其他异常 → 标签、描述、Mock 照片 → 提交 | 返回工单号并关联采购单与上架任务 | 自动化日志 | 通过 |
| VIEW-1440 | 默认 fixture | 1440×900 打开 | body 与设备内容无横向溢出 | `default-1440x900.png` | 通过（非设计保真） |
| VIEW-1280 | 默认 fixture | 1280×800 打开 | body 与设备内容无横向溢出 | `default-1280x800.png` | 通过（非设计保真） |
| VIEW-390 | 默认 fixture | 390×844 打开 | body / device 均 390px，无横向溢出，滚动边界正常 | `default-final-390x844.png` | 通过 |
| CONSOLE | 全流程 | 监听 console / pageerror | 0 error、0 warning、0 pageerror | 自动化日志 | 通过 |

复跑命令：

```bash
python3 -m http.server 4173 --directory demo/shelf-exception-p1
NODE_PATH="/Users/lfq/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules" node demo/shelf-exception-p1/tests/e2e.cjs
```

桌面视口仅验证居中承载与布局韧性；飞书设计源只给出 PDA 参考，因此不把桌面截图声明为设计适配。
