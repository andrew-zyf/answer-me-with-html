# Design Principles

The durable decision rules for this project, in priority order. When two
principles conflict, the earlier one wins. Agents: load this file before
proposing options on any tradeoff. Humans approve changes to this file.

## P1 — 薄补丁优先于深度魔改

**Rule:** 当个人体验优化与低成本同步上游冲突时，选择薄补丁与独立模块隔离；所有定制优先落在独立目录`src/az/`、样式覆层或CLI/frontmatter开关内，禁止重写上游核心布局引擎。
**Because:** 上游`QingYunA/answer-me-with-html`近2个月连发8版（`v0.5.10`至`v0.6.6`），深度分叉会导致后续安全修复与新组件同步成本失控。
**Example:** 新增`am verify`和SVG离线净化均作为独立模块接入，而拒绝重写`src/templates/sheet.js`的网格布局算法或裁剪上游模块；合入上游新版本时需手工处理冲突的核心文件不超过3个。

## P2 — CLI与技能名100%向后兼容

**Rule:** 当新特性设计或内部重构可能改变现有CLI参数、默认退出码或技能目录名时，保持100%向后兼容并保留全部上游能力（含`video`、`explorer`、`reply`）。
**Because:** 下游3个`az-*`技能均按固定路径查找`answer-me-with-html/scripts/am.mjs`，且三机通过Magpie同步覆盖。
**Example:** 拒绝另起`az-am`命令或删除上游`Video`/`Explorer`模块；新行为如`--clean`、`--no-overwrite`、`--asset-dir`均以可选参数或新配置项引入，不破坏旧调用。

## P3 — 默认离线安全与零痕迹外发

**Rule:** 当视觉丰富度或便利性与离线自包含、外发零泄露冲突时，选择离线自包含与零痕迹外发。
**Because:** 产物高频流转于iPad/手机邮件离线阅读、内部审阅与外部客户/AMD原厂正式交付，任何外网字体请求、工具署名或源稿泄露都不可接受。
**Example:** 内嵌本地`.svg`或`svg`围栏时自动剥离Google Fonts `@import`与远程`<link>`；`--clean`或`share: external`必须移除`am-colophon`、`<textarea id="am-source">`及Reply/Comment/Remark/Update交互壳，拒绝以“保留调试能力”为由在外发版留存源稿。

## P4 — 渐进披露与多端可读优先于视觉装饰

**Rule:** 当炫技排版或桌面单视图与`<details>`渐进披露、外链不丢上下文或430px窄屏可读性冲突时，优先保障渐进披露与双端可读性。
**Because:** 高频阅读顺序为Mac桌面自看、iPad/手机邮件离线看、内部团队分享、外部客户/AMD外发与PDF/PNG导出；正文外链冲掉看板或手机端横向溢出直接损害可用性。
**Example:** 正文全部外部`http(s)://`链接默认输出`target="_blank" rel="noopener noreferrer"`；`<details><summary>`提供主题适配卡片样式、一键全展开/收起及漏空行自动容错，并支持打印/PDF/导出前自动展开；拒绝为了桌面视觉紧凑而省略430px窄屏溢出检查。

## P5 — 通用渲染能力进内核，业务领域规则留技能

**Rule:** 当某个需求属于通用HTML/Markdown/SVG渲染与验证能力时评估进入Fork；当它涉及特定业务领域知识、私有协议或定制图型时，坚决留在下游`az-*`技能或专业绘图技能中。
**Because:** 内核保持通用才能守住P1的薄补丁边界，也避免把上游已有的`test/language.test.js`规范与业务规则耦合。
**Example:** 接受在内核修复CJK加粗裸星号、表格`err`徽标别名、图表千分位逗号/混单位告警、SVG暗色底保护及通用`am verify`；拒绝将AMD FPGA端口防呆、CSL出口管制枚举、`obsidian://`/`doxent://`协议定制、可配置中文STE业务词表（如`抓手`/`闭环`）或复杂雷达图/象限气泡图塞进`am.mjs`（复杂图继续由`diagram-design`产出）。

## P6 — 实证基线与护栏先于实现

**Rule:** 当开发速度与可验证证据冲突时，先确定最小证伪检查与护栏阈值，再动手写代码；没有前后实测对比与护栏结果不得合入。
**Because:** 无基线的改造容易把偶然感官误判为收益，或在修复一个痛点时破坏上游测试、膨胀单页HTML体积。
**Example:** 每期改造前锁定回归用例并核验护栏（上游`test/*.test.js` 100%通过、常规单页HTML字节体积与渲染耗时相对上游`v0.6.6`增量不超过15%）；同时遵守上游`test/language.test.js`约束，`src/az/`及新增测试文件中的代码与注释统一使用英文（必要样本标记`// lang-ok:`）。

## Changelog

- 2027-01-01 — 初始版本经`andrew-zyf`确认生效（回复`2 B`），基于22份工作区HTML实测、3个下游`az-*`技能审计与Q0–Q11需求访谈。
