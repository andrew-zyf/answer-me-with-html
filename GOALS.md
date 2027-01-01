# Project Goals

How success is measured, overall and per subsystem. Every goal has a metric,
a baseline, a target, and a guardrail. Ordering = priority when goals conflict.

## Project goals

### G1 — 中文看板与渐进披露暗坑零回归

- **Metric:** 针对7类已识别通用暗坑的回归用例通过率（外链`target="_blank"`、`<details>`美化与全展开/打印展开、`<details>`漏空行自动补齐、CJK加粗裸`**`、表格`err`状态别名、图表千分位与`limits`混单位、SVG暗色底与远程`@import`净化）
- **Baseline:** 0/7类暗坑由上游`v0.6.6`（`0cb929d`）原生覆盖；2027-01-01基线测试全绿（`2005`项：`1723`通过、`0`失败、`282`跳过，耗时`10.9s`）；工作区22份`am.mjs`产物实测：185条外链仅28条（15.1%）含`target="_blank"`，8/22份含24处无主题样式`<details>`块
- **Target:** Phase 2结束前，7/7类回归用例100%通过，且在22份工作区样本草稿回测中裸`**`与外链缺失`target="_blank"`均降至0
- **Guardrail:** 上游115个既有`test/*.test.js`测试文件100%通过（含`test/language.test.js`英文注释/字符串规则）；不破坏任何既有Markdown/组件语法
- **Method:** `npm test`（经Takt运行，或经用户显式授权本机运行）及新增Fork回归测试`test/az-*.test.js`

### G2 — 双端零视觉P0与外发零泄露

- **Metric:** 1440×900桌面端与430×900移动端在`am verify`下的P0缺陷数；`--clean` / `share: external`外发产物中的工具署名（`am-colophon`）、源稿（`#am-source`）、交互壳与外网请求残留数
- **Baseline:** 上游`v0.6.6`（`0cb929d`）无内置`am verify`子命令（仅FPGA调研技能独享787行`verify_browser_cdp.mjs`）；无`--clean`外发模式，100%默认渲染页面携带`am-colophon`与`<textarea id="am-source">`；2027-01-01实测22份工作区HTML体积中位数218 KB（144–759 KB），代表性中文看板（`XCZU3TCG`设计兼容性看板`#am-source`，7,489字符）基线渲染体积**539,610字节**、中位耗时**165.3 ms**
- **Target:** Phase 3结束前，样本语料经`am verify`在1440×900与430×900均实现0 P0缺陷；`--clean`产物实测0工具署名、0 `#am-source`、0交互壳、0外网请求
- **Guardrail:** 常规单页HTML字节体积与渲染耗时相对上游`v0.6.6`基线增量不超过15%
- **Method:** `node skills/answer-me-with-html/scripts/am.mjs verify <page.html> --json`与`--clean`输出静态正则/DOM审计脚本（经Takt或授权运行）

### G3 — 下游业务技能通用基础设施去重

- **Metric:** 下游3个`az-*`技能中可被`am.mjs`原生替代的4项通用基础设施能力上线数（SVG远程`@import`自动净化、`--no-overwrite`自动递增、`--asset-dir`资源目录、通用CDP验证命令`am verify`）
- **Baseline:** 2027-01-01审计：0/4项原生内置；相关胶水分散在FPGA调研（`verify_browser_cdp.mjs` 787行、`sanitize_svg.py` 156行、`compile_report.py` 444行）、公司尽调（`compile_report.py` 288行）及销售周报（`compile_weekly_report.py` 273行、`validate_weekly_report.py` 603行）
- **Target:** Phase 3结束前，4/4项能力在`am.mjs`原生交付并验证通过，具备替换下游重复胶水的接口条件
- **Guardrail:** 3个下游技能在迁移前零破坏性变更，迁移后各自既有`tests/`测试集100%通过
- **Method:** 对照`am render --help`、`am verify --help`功能清单及下游技能兼容烟测结果

### G4 — 上游同步低摩擦可维护性

- **Metric:** 相对上游`v0.6.6`（`0cb929d`）直接修改的核心上游文件数，以及模拟/实际合入上游新版本时需手工处理冲突的核心文件数
- **Baseline:** 2027-01-01刚完成Fork克隆于`0cb929d`：0个已改核心文件；上游近2个月发布8个版本（`v0.5.10`至`v0.6.6`，约4版/月）
- **Target:** Phase 1–3全部落地后，合入上游任一小版本更新时需手工处理冲突的核心上游文件不超过3个，大部分新增逻辑隔离在`src/az/`
- **Guardrail:** 严禁为刻意压低改动文件数而删减已确认的Phase 1–3 P0功能或破坏既有CLI契约
- **Method:** `git diff --stat origin/main...HEAD`与合入上游标签时的`git merge --no-commit --no-ff`冲突文件统计

## Subsystem goals

### Markdown与`<details>`管线 → serves G1

- **Metric:** 外链`target="_blank" rel="noopener noreferrer"`覆盖率、`<details>`漏空行自动修复成功率、CJK紧邻`**`裸星号残留率、表格`err`红灯徽标识别率
- **Baseline:** 2027-01-01实测：外链`target="_blank"`覆盖率28/185（15.1%）；`<details>`漏空行自动修复0%；表格`err`识别0%（仅认`ok`/`no`/`warn`）；CJK加粗依赖作者人工避坑
- **Target:** Phase 1结束前，上述4项回归集均达100%覆盖与0裸星号残留
- **Guardrail:** 上游`test/raw-html.test.js`、`test/table.test.js`、`test/render.test.js`全部通过，不放行不安全的`javascript:`/`vbscript:`协议或未授权`<script>`
- **Method:** `node --test test/az-markdown.test.js test/raw-html.test.js test/table.test.js test/render.test.js`（经Takt或授权运行）

### 外发脱敏与SVG离线净化 → serves G2

- **Metric:** `--clean`外发HTML残留敏感壳（`am-colophon`、`#am-source`、`am-btn--reply`/`remark`/`update`）个数；内嵌SVG中残留`@import`/`fonts.googleapis.com`/`<link rel="stylesheet" href="https://...">`个数
- **Baseline:** 2027-01-01实测：上游`src/images.js`无SVG远程导入剥离逻辑，`src/render.js`无`--clean`剥离选项，默认产出均含`#am-source`与`am-colophon`（`colophon=on`）
- **Target:** Phase 2结束前，含远程字体导入的SVG测试样本净化后残余0处；`--clean`模式下敏感壳与源稿残留0处，且常规SVG在深色模式下可读
- **Guardrail:** 不误删SVG正常矢量图形与本地合法`data:`图片；非`--clean`模式下`am patch`读取`#am-source`功能100%完好
- **Method:** `node --test test/az-clean.test.js test/az-svg.test.js test/patch.test.js`（经Takt或授权运行）

### 原生`am verify`与`am export`增强 → serves G3

- **Metric:** `am verify`检测维度覆盖数（零外网请求、JS零报错、1440+430双视口零溢出、SVG文本越界/重叠、`<details>`点击切换、破图/空面板/窄列挤字、断锚点、裸`**`）与`am export`新参数（`--width`、`--expand-details`、`--full-page`）可用率
- **Baseline:** 2027-01-01审计：上游`src/export.js`固定`VIEWPORT = 1200`且无`--width`/`--expand-details`/`--full-page`参数；无`am verify`子命令（`0/8`检测项内置）
- **Target:** Phase 3结束前，8/8检测项与3/3导出参数全部就绪并输出稳定JSON/非零退出码
- **Guardrail:** 上游`test/page-export.test.js` 100%通过，且不改变未传新参数时的默认导出行为
- **Method:** `node --test test/az-verify.test.js test/page-export.test.js`（经Takt或授权运行）

### `src/az/`扩展架构与钩子边界 → serves G4

- **Metric:** 改动触达的核心上游文件清单数与`am.mjs`打包体积变化率（对比`v0.6.6`基线1,304,385字节）
- **Baseline:** 2027-01-01克隆基线`0cb929d`：`skills/answer-me-with-html/scripts/am.mjs`为1,304,385字节（`115`个测试文件），`src/az/`尚不存在
- **Target:** Phase 1–3完成构建后，单文件`am.mjs`仍无外部运行时依赖，体积增量不超过15%（目标≤1,500,000字节），核心钩子点保持薄封装
- **Guardrail:** 不修改`src/templates/`、`src/components/flow.js`、`src/components/sequence.js`等高变动布局引擎；所有`src/az/`代码遵循`test/language.test.js`英文注释规则
- **Method:** `npm run build`（经Takt或授权运行）、`wc -c skills/answer-me-with-html/scripts/am.mjs`及`git diff --stat origin/main...HEAD`

## Met goals

<!-- Move achieved goals here with the date and final number. Don't delete
     them; they are the evidence the system works. -->

- 2027-01-01 — Phase 1子目标`Markdown与<details>管线`就绪：`19/19`样本外链含`target="_blank"`、`0`裸`**`、`0` SVG远程导入；护栏`am.mjs` `+1.15%`、HTML体积`+0.98%`、渲染耗时`+1.12%`、`2011/2011`测试零失败。
- 2027-01-01 — Phase 2子目标`外发脱敏与SVG离线净化`及`--no-overwrite`/`--asset-dir`/默认`cols`/`chart`/`limits`护栏就绪：`--clean`产物8项敏感残留全`0`且体积`-4.02%`；常规护栏`am.mjs` `+1.76%`、HTML体积`+1.10%`、耗时`+1.88%`、`2016/2016`测试零失败。
- 2027-01-01 — Phase 3静态检查、`am verify`（静态+CDP适配器）、`am export`（`--width`/`--expand-details`/`--full-page`）及22份工作区样本静态回放就绪：`2020`项测试（`1738`通过/`0`失败/`282`跳过，`11.0s`）；`22/22`常规+`22/22` `--clean`零渲染错误、零静态问题；`am.mjs`=`1,349,736`字节（`+3.48%`），代表性中文看板常规体积`545,543`字节（`+1.10%`）、`--clean`体积`517,944`字节（`-4.02%`）、中位耗时`164.9 ms`（`-0.24%`）。**待补测**：`az-m2m`未安装Chrome/Chromium（且按零干扰原则不启动`ego lite`），真浏览器CDP端到端验收需在装有Chrome的宿主补跑；`G4`的“合入上游冲突≤3个文件”待首次同步新上游tag时实测验证。
