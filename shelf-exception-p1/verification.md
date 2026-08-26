# Verification

- 最后验收时间：2026-08-25 19:14（Asia/Shanghai）
- 飞书 revision：`1831`
- 浏览器：本机 Google Chrome，由 Playwright 真实驱动
- 自动化入口：`tests/e2e.cjs`
- 结果：14 组回归全部通过；控制台 `0 error / 0 warning / 0 pageerror`

| 用例 | 关键断言 | 结果 |
| --- | --- | --- |
| TASK-MAP | 3 张任务卡分别打开阿莫西林、布洛芬等各自商品资料 | 通过 |
| STORAGE | 无候选直接修正分类；仅一层加载；内部 base、货位和搜索刷新 | 通过 |
| REPLACEMENT | 无 drugid 置灰；前后完整资料；内部采退、仓店对冲、采购、一键入库、拆零检查、新任务 | 通过 |
| BATCH-SINGLE | 单批不展示数量、不进入追溯码；单一加载后刷新 | 通过 |
| BATCH-GUARDS | 新增卡片全空；无删除；数量合规和批号校重使用需求原文 | 通过 |
| TRACE | 红蓝状态、全局最小未完成行、清空、手工重复、硬件扫码模拟、每批包装码 | 通过 |
| BATCH-FINAL | 当前商品失效时使用需求原文拦截；恢复后单一加载并刷新 | 通过 |
| PACKAGE-DUP | 大中包装拆包结果与同批次已录码重复时使用原文拦截 | 通过 |
| TICKET | 空表单可按需求原型提交；无额外 toast、工单号或结果页 | 通过 |
| STATIC-REG | `reset` 前后默认截图 SHA-256 一致 | 通过 |
| 1440×900 | 无横向溢出，仅桌面承载韧性 | 通过 |
| 1280×800 | 无横向溢出，仅桌面承载韧性 | 通过 |
| 390×844 | 参考视口无横向溢出 | 通过 |
| CONSOLE | 0 error / 0 warning / 0 pageerror | 通过 |

截图：

- `screenshots/default-390x844.png`
- `screenshots/replacement-refreshed-390x844.png`
- `screenshots/trace-codes-390x844.png`
- `screenshots/default-1440x900.png`
- `screenshots/default-1280x800.png`
- `screenshots/default-final-390x844.png`

复跑：

```bash
python3 -m http.server 4174 --directory demo/shelf-exception-p1
NODE_PATH="/Users/lfq/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules" \
  DEMO_URL="http://localhost:4174/" node demo/shelf-exception-p1/tests/e2e.cjs
```
