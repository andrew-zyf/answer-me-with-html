# Research: answer-me-with-html Fork功能分析与三期薄补丁改造

- **Date:** 2027-01-01
- **Verdict:** adapt
- **Ask from:** andrew-zyf (Q0–Q11 interview)
- **Outcome:** implemented (Phase 1–3 complete locally on `az/enhancements`; live Chrome E2E pending on a Chrome-equipped host)

## Claim

将`QingYunA/answer-me-with-html`（`v0.6.6`，`0cb929d`）以“薄补丁+独立`src/az/`扩展模块”方式Fork改造，按三期落地通用阅读/离线安全/质检导出增强，可在满足`P1`–`P6`前提下将7类中文看板暗坑清零（`G1`）、实现双端零P0与外发零泄露（`G2`）、提供下游3个`az-*`技能所需的4项通用基础设施（`G3`），同时将合入上游时的核心冲突控制在3个文件以内（`G4`）；护栏为上游115个测试文件100%通过且常规单页HTML体积与渲染耗时增量不超过15%。

## Principles check

- **P1（薄补丁优先于深度魔改）**：拒绝重写核心布局引擎，拒绝删除上游`Video`/`Explorer`/`Reply`重功能（Q9=A）；全部新增逻辑下沉至`src/az/`并在上游文件留最小调用钩子。
- **P2（CLI与技能名100%向后兼容）**：保持`answer-me-with-html`名称与全部既有参数/退出码契约（Q2=A），支持后续无缝替换Magpie三机源。
- **P3（默认离线安全与零痕迹外发）**：支持SVG远程`@import`自动净化、`--no-overwrite`/`--asset-dir`及`--clean` / `share: external`一键外发脱敏（Q5=ABC），契合iPad邮件离线看与客户/AMD原厂外发场景（Q8=ABCDE）。
- **P4（渐进披露与多端可读优先于视觉装饰）**：将正文`<details>`美化/一键全展开/打印展开/漏空行容错与外链`target="_blank"`设为P0（Q3=ABC），并修复430px窄屏与默认`cols`配置（Q7=D）。
- **P5（通用渲染能力进内核，业务领域规则留技能）**：明确剔除以下原本出现在候选池中的需求，触发本条**adapt**判定：
  - Layer 0配置项（默认`theme=shadcn`、`open=off`、`colophon=off`、`resize=on`）直接用`am config set`处理，不改内核；
  - 放弃将`obsidian://`/`doxent://`协议样式与渲染期业务断链规则写入内核（Q3未选D）；
  - 放弃将可配置中文STE业务词表（如释放`抓手`/`闭环`）与CJK字体栈大改写入内核（Q4未选CD）；
  - 放弃原生新增雷达图/象限气泡图等复杂业务图型（Q7选C未选B），复杂图继续由`diagram-design`出SVG；
  - 拒绝将AMD FPGA端口防呆、CSL枚举、`insights.json`实证门禁等业务规则混入内核。
- **P6（实证基线与护栏先于实现）**：确认上游`test/language.test.js`会强制扫描`src/`与`test/`内的JS/CSS注释和字符串要求使用英文，因此后续`src/az/`与新增测试必须使用英文注释/字符串（中文样本用`// lang-ok:`显式标记）。

## Goals check

- **G1（中文看板与渐进披露暗坑零回归）**：Baseline为0/7类原生覆盖（工作区22份HTML中仅28/185即15.1%外链含`target="_blank"`，8/22份含24处无主题样式`<details>`块）；Target为7/7回归集100%通过。
- **G2（双端零视觉P0与外发零泄露）**：Baseline为无`am verify`、无`--clean`模式、常规HTML体积中位数218 KB（144–759 KB）；Target为1440×900与430×900零P0及`--clean`零敏感残留。
- **G3（下游业务技能通用基础设施去重）**：Baseline为0/4项内置（重复分散在3个`az-*`技能脚本中）；Target为4/4项原生提供。
- **G4（上游同步低摩擦可维护性）**：Baseline为0个已改文件（上游`v0.6.6`近2个月连发8版）；Target为合入上游时需手工冲突解决的核心文件≤3个。
- **Guardrails at risk**：上游115个测试文件通过率、`test/language.test.js`英文规范、`am.mjs`体积（基线1,304,385字节）及常规单页HTML体积/耗时（增量≤15%）。

## Cheapest falsifying check

在写任何生产代码前，按期设计最低成本证伪检查与预先阈值：

1. **Step 0基线检查（当前阶段）**：
   - 方法：克隆上游`0cb929d`，核对`scripts/build.mjs`、`src/`模块结构、`test/language.test.js`扫描范围及`test/*.test.js`数量；尝试经Takt运行上游基线`npm test`与`npm run build`。
   - 阈值：若上游根目录存在禁止`PRINCIPLES.md`/`GOALS.md`的硬编码测试，或Takt不可用导致无法运行测试，则记录阻塞并先由人确认。
2. **Phase 1最小证伪（Rung 3–4 · 阅读与写作P0）**：
   - 方法：以独立模块`src/az/markdown.js`、`src/az/details.js`、`src/az/svg.js`与最小样式覆层接入`src/markdown.js`、`src/images.js`、`src/render.js`，在工作区22份真实草稿（或构造最小样本集）运行回归测试与上游`test/raw-html.test.js`、`test/table.test.js`、`test/render.test.js`、`test/language.test.js`。
   - 阈值：**Adopt**若7类用例（外链、`<details>`样式/容错、CJK加粗、`err`徽标、SVG净化）100%通过且上游单测零回归；**Adapt**若`<details>`自动补空行误伤代码块/HTML围栏，则改为仅对`</summary>`/`</details>`边界做严格状态机匹配；**Reject**该子项若导致`test/raw-html.test.js`安全策略回退。
3. **Phase 2最小证伪（Rung 4 · 外发脱敏、参数与图表防失真）**：
   - 方法：实现`--clean`/`share: external`、`--no-overwrite`、`--asset-dir`、默认`cols`配置、430px窄屏CSS修复及`chart`/`limits`千分位/混单位告警；对`--clean`输出跑零残留扫描并在常规页对比上游字节体积与渲染耗时。
   - 阈值：**Adopt**若`--clean`产物含0处`am-colophon`/`#am-source`/交互壳且体积与耗时增量≤15%；**Adapt**若某些组件在去掉`#am-source`后破坏`am patch`预期，则明确文档化`--clean`为单向发布产物（不可再`patch`）。
4. **Phase 3最小证伪（Rung 4–5 · 原生`am verify`与`am export`增强）**：
   - 方法：复用上游`src/chrome.js`实现`src/az/verify.js`并在`src/export.js`支持`--width`/`--expand-details`/`--full-page`，对工作区22份历史HTML运行`am verify --json`。
   - 阈值：**Adopt**若`am verify`在真实样本上零崩溃且检出已知溢出/外网/断锚点缺陷、上游`test/page-export.test.js` 100%通过；若`verify`与`export`单次启动耗时过高或出现偶发挂起，则先查明CDP复用/超时机制再合入。

## Evidence

### 1. 上游仓库基线（2027-01-01克隆实测）
- **上游与Fork**：`origin`=`https://github.com/QingYunA/answer-me-with-html.git`，`fork`=`https://github.com/andrew-zyf/answer-me-with-html.git`，分支`az/enhancements`基于`main`（`0cb929d`，`chore: release 0.6.6 (#520)`）。
- **构建与产物**：`scripts/build.mjs`使用`esbuild`打包`bin/am.js`至单文件`skills/answer-me-with-html/scripts/am.mjs`（基线**1,304,385字节**），零运行时外部依赖；`temml`以字符串按需编译；`src/assets.js`统一内联CSS/JS。
- **测试规模与约束**：`test/*.test.js`共**115**个测试文件；`test/language.test.js:122-135`强制要求`src/`、`bin/`、`scripts/`及`test/*.test.js`中的代码注释/字符串为英文（中文豁免需`EXCEPTIONS`或`// lang-ok:`）。
- **Root目录兼容性**：经检索`scripts/`与`test/`内的`readdirSync`，`PRINCIPLES.md`、`GOALS.md`、`docs/research/`不会触发任何上游文件白名单冲突。
- **Takt与本地基线实测（2027-01-01，用户`2 B`显式授权于`az-m2m`本机执行）**：Takt coordinator（`az-m5m.tail85c84d.ts.net`）暂不可达；本机`npm ci`耗时2s、`npm test`结果**2005 tests / 1723 pass / 0 fail / 282 skipped / 10.9s**、`npm run build`耗时25ms且产出与上游`am.mjs`字节完全一致（**1,304,385字节**）。代表性中文看板样本（`XCZU3TCG-1SFVC784I_vs_XCZU3TEG-1SFVD784I_设计兼容性看板_v2.html` `#am-source`，7,489字符）渲染基线：**539,610字节**、中位耗时**165.3 ms**（`[166.9, 165.3, 163.4]`）。

### 2. 工作区真实使用遥测（2027-01-01扫描，51份非`temp`HTML中22份由`am.mjs`生成）
- **模板与主题**：`sheet`13份（59%）、`doc`9份（41%）、`explorer`0份；`cols: 2`10份，`shadcn`10份、`auto`11份、`paper`1份。
- **组件频次**：`callout`(28)、`svg`(28)、`flow`(15)、`chart`(14)、`kv`(13)、`limits`(6)、`tree`(4)、`bash`(3)、`annot`(3)、`timeline`(2)、`html`(2)；另有9张内嵌`data:image/svg+xml`和3张光栅图。
- **渐进披露与外链**：8/22份（36%）含`<details>`共24处；185条外链中仅28条（15.1%）带`target="_blank"`。
- **文件体积**：中位数218 KB，范围144–759 KB。
- **本机配置**：`am config`目前均为默认（`open=on`、`theme=auto`、`colophon=on`、`resize=off`、`style=80`、`update_check=on`）。

### 3. 下游3个`az-*`技能重复补丁清单
- `az-study-amd-fpga-app-research`：`compile_report.py`（444行）、`verify_html_report.py`（1048行）、`verify_browser_cdp.mjs`（787行）、`sanitize_svg.py`（156行）。
- `az-study-company-research`：`compile_report.py`（288行）及重复的SVG净化/stage逻辑。
- `az-sales-weekly-report`：`compile_weekly_report.py`（273行）、`validate_weekly_report.py`（603行）。
- 跨技能共性痛点：自动递增防覆盖（3次）、`<details>`结构与漏空行校验（3次）、裸`**`检测（2次+文档）、表格`err `拦截（2次）、SVG净化与图片stage（2次）、图表千分位/大数裁切/`limits`混单位（3次）、通用CDP双视口校验（仅1个技能独享）。

### 4. Phase 1–3 上游最小钩子映射（验证`P1`/`G4`）

| 期次 | 独立新模块（零冲突） | 需轻触的上游文件 | 钩子性质 |
|---|---|---|---|
| **Phase 1** | `src/az/markdown.js`（外链`target="_blank"`、`<details>`空行容错、CJK加粗预处理）<br>`src/az/svg.js`（远程`@import`/`<link>`净化与暗色底保护）<br>`src/themes/az-enhancements.css`（`<details>`卡片化、全展开按钮、打印展开、状态徽标防折行） | `src/markdown.js`（`STATUS`加`err`别名+调`az`预处理/外链渲染器）<br>`src/images.js`（SVG读入时调`sanitizeSvg`）<br>`src/assets.js` + `src/themes/index.js`（注册覆层CSS） | 极薄单行调用，不改布局引擎 |
| **Phase 2** | `src/az/clean.js`（`--clean` / `share: external`壳剥离）<br>`src/az/versioning.js`（`--no-overwrite`递增命名）<br>`src/az/chart-guard.js`（千分位/混单位/`pie` 100%校验与提示） | `src/render.js`（`--clean`与`--asset-dir`透传）<br>`src/config.js`（新增默认`cols`配置项）<br>`src/cli.js`（新增CLI参数）<br>`src/components/limits.js`（混单位告警）<br>`src/components/chart.js`（千分位容错与`pie`提示） | 仅开关/透传钩子 |
| **Phase 3** | `src/az/verify.js`（复用`src/chrome.js`实现通用CDP双视口+SVG+交互校验）<br>`test/az-*.test.js`（全量回归单测） | `src/cli.js`（注册`verify`子命令与`export`新参数）<br>`src/export.js`（`--width`/`--expand-details`/`--full-page`） | 独立子命令为主 |

## Verdict and next step

**Verdict:** adapt — 从原始“全面深度魔改想法”收敛为**三期薄补丁架构**（剥离Layer 0配置项与Layer 2业务规则，保留全部上游重功能，并新增`test/language.test.js`英文注释约束与`src/az/`隔离策略）。

### Phase 1实测结果（2027-01-01）
- **新增独立模块**：`src/az/markdown.js`、`src/az/svg.js`、`src/az/labels.js`、`src/themes/az-enhancements.css`、`src/themes/az-details.css`、`src/runtime/az-details.js`、`test/az-phase1.test.js`；轻触上游8个文件（均为极薄单点钩子，未改动布局引擎或语言文件）。
- **测试**：`npm test` **2011 tests / 1729 pass / 0 fail / 282 skipped / 10.9s**（含`test/language.test.js`、`test/site.test.js`、`test/style-sanitizer.test.js`、`test/bundle.test.js`及6项`test/az-phase1.test.js`全部通过）。
- **护栏对比（vs上游`v0.6.6`）**：
  - `skills/answer-me-with-html/scripts/am.mjs`：`1,304,385 -> 1,319,438`字节（`+1.15%`，阈值`<=15%`）。
  - 代表性中文看板渲染体积：`539,610 -> 544,882`字节（`+0.98%`，阈值`<=15%`）。
  - 代表性中文看板渲染耗时中位数：`165.3 -> 167.1 ms`（`+1.12%`，阈值`<=15%`）。
- **工作区5份真实样本回放**：外链`target="_blank"`覆盖`19/19`（`100%`）、裸`**`=`0`、SVG远程导入=`0`、用户`<details>`抽屉按需挂载`toggle=True`（纯图表`.am-ch-data`与无抽屉页`toggle=False`）。

### Phase 2实测结果（2027-01-01）
- **新增独立模块**：`src/az/config.js`（默认`cols`配置，不改动上游`src/config.js`与`test/config.test.js`）、`src/az/versioning.js`（`--no-overwrite`自动递增`_v2`/`_v3`）、`src/az/chart-guard.js`（浏览器安全，无Node内置依赖）、`test/az-phase2.test.js`。
- **轻触上游文件**：`src/cli.js`、`src/render.js`、`src/images.js`、`src/templates/panel.js`、`src/components/chart.js`、`src/components/chart-bar.js`、`src/components/limits.js`、`src/themes/az-enhancements.css`（新增430px窄屏适配）。
- **测试**：`npm test` **2016 tests / 1734 pass / 0 fail / 282 skipped / 11.0s**（含`test/config.test.js`、`test/chart.test.js`、`test/language.test.js`、`test/site.test.js`、`test/style-sanitizer.test.js`、`test/bundle.test.js`及全部`az-phase1`/`az-phase2`测试）。
- **护栏对比（vs上游`v0.6.6`）**：
  - `skills/answer-me-with-html/scripts/am.mjs`：`1,304,385 -> 1,327,367`字节（`+1.76%`，阈值`<=15%`）。
  - 代表性中文看板常规渲染：`539,610 -> 545,543`字节（`+1.10%`），耗时中位数`165.3 -> 168.4 ms`（`+1.88%`，阈值`<=15%`）。
  - 代表性中文看板`--clean`外发渲染：`517,944`字节（`-4.02%`），零泄露审计8项全`0`（`tool_name`/`generator`/`am_source`/`colophon`/`reply_btn`/`remark_btn`/`export_btn`/`update_div`）。

### Phase 3实测结果（2027-01-01）
- **新增独立模块**：`src/az/verify.js`（静态7项+CDP浏览器11项检查、`--static-only`/`--json`/`--expect-clean`/`--strict-narrow`/`--strict-p1`、复用`src/page.js`的`readPage()`满足`test/page-format.test.js`）、`test/az-phase3.test.js`（静态规则、mock-CDP适配器、CLI退出码与`export`新参数单测）。
- **轻触上游文件**：`src/chrome.js`（增加向后兼容的`on()`事件订阅与`beforeNavigate`/`onEvent`钩子）、`src/export.js`（`CHROME_CSS`隐藏`.am-btn--details-toggle`；新增`--width`/`--expand-details`/`--full-page`，保留既有5参签名）、`src/cli.js`（注册`verify`子命令、`help verify`及`export`新参数校验）。
- **测试**：`npm run build && npm test` **2020 tests / 1738 pass / 0 fail / 282 skipped / 11.0s**（含全部115个上游测试文件、`test/page-format.test.js`、`test/language.test.js`、`test/page-export.test.js`及`az-phase1`/`az-phase2`/`az-phase3`）。注：首轮`npm test`被`test/page-format.test.js`拦截`src/az/verify.js`手写`id="am-source"`正则，改为复用`readPage(html).source`后全绿。
- **22份工作区历史样本回放**（从`#am-source`解出，经`am render`常规/`--clean`双轨重建，再用`am verify --static-only --json`及`--expect-clean`验收；临时目录已清理）：
  - `total=22`、`renderErrors=0`、`normalPass=22/22`、`cleanPass=22/22`、`issuesByRule={}`、`cleanIssuesByRule={}`。
- **最终护栏对比（vs上游`v0.6.6` `0cb929d`）**：
  - `skills/answer-me-with-html/scripts/am.mjs`：`1,304,385 -> 1,349,736`字节（`+3.48%`，阈值`<=15%`）。
  - 代表性中文看板常规渲染：`539,610 -> 545,543`字节（`+1.10%`，阈值`<=15%`）。
  - 代表性中文看板`--clean`外发渲染：`517,944`字节（`-4.02%`），零泄露审计全通过。
  - 代表性中文看板渲染耗时中位数：`165.3 -> 164.9 ms`（`-0.24%`，`[164.5, 164.9, 165.7]`，阈值`<=15%`）。
  - 变更规模（含Phase 1–3）：`src/az/`下新增7个独立模块+3个`test/az-*.test.js`+2个`src/themes/az-*.css`+`src/runtime/az-details.js`；触达上游源码/构建文件15个（均保持薄钩子，未修改布局引擎）。
- **明确未验证项（诚实披露）**：
  - **真浏览器CDP E2E未在`az-m2m`运行**：`az-m2m`未安装Google Chrome/Chromium（且按macOS零干扰约束不启动`ego lite.app`），`am verify`真浏览器路径与`am export`新参数仅通过mock-CDP单测覆盖，需在装有Chrome的宿主补跑实测。
  - **`G4`上游合并冲突数未实测**：待上游发布下一小版本tag时跑`git merge --no-commit --no-ff`确认实际冲突文件是否`<=3`。
  - **`elemental.py`检查器缺失**：本机`empirical-research`技能包未附带`tools/elemental.py`，未执行该自动检查。

**下一步（待用户拍板）**：
- **A**：将本地`az/enhancements`构建产物替换至Magpie技能源并同步（执行前先备份既有配置与技能目录）；
- **B**：将`az/enhancements`推送至个人远端`fork`（`andrew-zyf/answer-me-with-html`）；
- **C**：暂仅保留本地，等在装有Chrome的宿主补跑真浏览器E2E验收后再决定合并与部署。
