# 复验：feat/objective-clarity @ 54b1b31（dev27）

- 基线：dev26 `eefe1ae`；main 仍 `60ae90d`；本轮只读，未改源码、未提交。
- 运行时版本：`infinite-canvas-dev27`（读取 `window.__blackout.version`）
- 视口：390×600 / 390×844 / 1280×800（canvas 520×800），DPR=1。
- 证据根目录：`/workspace/blackout-dawn-p8f85va5/acceptance-evidence-objective-clarity-dev27/`
- 原始数据：`metrics.json`（18 场景×3 视口）、`special/metrics.json`（取色/文案探针）

## 逐项结论

### 1. 玩家掩体搜索环 —— 通过
- 搜索态玩家环已改为橙红 `#ff9a6a`，与掩体搜索横幅、守卫「?」一致。
- 证据：`390x600/colors.png`；放大 `crops/colors-ring-390x600.png`（玩家环为橙红，EMP 芯片为蓝紫，守卫 `?` 为橙）。
- 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1054-L1056)（`search` 分支 `#ff9a6a`）；对照 [render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L990)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L976)。

### 2. 390×600 读条时箭头 / 相邻 C 标签 —— 不通过
- **箭头仍压当前目标副标题**：目标 A 标签 `241.6–268.6`，箭头 `y=269`，箭头多边形 `254–284` 盖住副标题「当前目标 · 破解会发出噪声」，字被箭头尖端压住。距离文字已移到右侧，未压标签（`A · 0m`），但箭头本体未解决。
  - 证据：`390x600/depth2-seq-progress.png`；放大 `crops/seq-progress-arrow-390x600.png`
  - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1077)（读条时 `bottom=299`）、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1094-L1102)（只在找到完全空位时移动箭头，否则保留 base）；文字隐藏逻辑在 [render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1117-L1130)。
  - 390×844 / 桌面该状态 `visible:true`，不画箭头，无此问题。
- **相邻 C 标签**：不再被玩家压住，但原因是整块标签被省略：C 图标中心在 390×600 为 `y=528`（低于 playBottom 460），新规则 `anchorScreen.y > bottomLimit-2` 直接跳过标签；390×844/桌面 C 图标本身已在画外。若要求 C 标签继续可见，这是回退，不是排版修复。
  - 证据：`390x600/depth2-seq-progress.png`、`390x844/depth2-seq-progress.png`
  - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L785-L787)

### 3. 电源锁定文案 —— 通过（含一处可见性回归）
- 文案已读 `nodeLock`：`AI 总电源 / 主电源室锁定：还需终端 A B`，深度 01 三视口运行时数据一致。
  - 证据：`390x600/power-lock-near.png`、`390x844/power-lock-copy.png`、`desktop-1280x800/power-lock-copy.png`；放大 `crops/power-lock-copy-390x844.png`
  - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L798-L803)、[rules.js](file:///workspace/blackout-dawn-p8f85va5/js/rules.js#L584-L589)
- 注意：390×600 默认中段机位下电源图标落在底部带（图标 `y=468–512`，playBottom 460），标签被同一条 `anchorScreen` 规则整块跳过，画面上只剩紫色图标；靠近电源后文案正常显示（`power-lock-near.png`）。

### 4. 序列终端 HUD 文案 —— 通过
- A/B：`按 1→2→3 顺序站定破解 · 当前 A`；C：`按 1→2→3 顺序站定稳压 · 当前 C`，标题 `2/3 · 稳压节点 C`。
- 证据：`390x600/depth2-seq-hud.png`、`special/390x600-current-c.png`（三视口数据一致）。
- 源码：[rules.js](file:///workspace/blackout-dawn-p8f85va5/js/rules.js#L548-L553)

### 5. 序列完成后 UNDEFINED —— 通过
- 三视口序列全完成后，`nodeLock` 对所有点返回 `locked:false, reason:''`；全部指标中无 `UNDEFINED` 字符串。
- 证据：`390x600/seq-done-locks.png`、`390x844/seq-done-locks.png`、`desktop-1280x800/seq-done-locks.png`
- 源码：[rules.js](file:///workspace/blackout-dawn-p8f85va5/js/rules.js#L584-L586)（`expected` 有空索引保护）

### 6. 琥珀清理与 HUD 强调色 —— 通过（有三处残留）
- 指定三项已去琥珀：得分浮字 `#bff3ff`、稳压完成爆发 `#72f6d2`、稳压点世界光 `120,210,220`（运行时读取）。
  - 源码：[app.js](file:///workspace/blackout-dawn-p8f85va5/js/app.js#L281-L283)、[generator.js](file:///workspace/blackout-dawn-p8f85va5/js/generator.js#L302)
- HUD/菜单保留的琥珀：序列当前节点（本身就是当前目标）、得分行 `#fff0b8`、EMP 按钮计数、交互进度条、菜单标题/结算数字。它们都不挂在世界点位上，不会被误读成“某点位是目标”；序列当前节点的琥珀与目标语义一致。结论：保留可接受。
- 残留（非本轮指定三项）：
  - **终端破解完成爆发仍是琥珀** `C.colors.objective`（[app.js](file:///workspace/blackout-dawn-p8f85va5/js/app.js#L279)），完成瞬间在世界里仍会出现琥珀爆发。
  - **总电源世界光仍是红色** `255,95,104`（[generator.js](file:///workspace/blackout-dawn-p8f85va5/js/generator.js#L303)），与“红色只给威胁”冲突。
- 证据：`390x600/colors.png`、`390x600/complete-terminal-a.png`（爆发已消失，代码见上）。

### 7. 闸门距离基准 —— 通过
- `currentObjective` 的 descend 目标改为门体中心：`door.y + door.h/2 = 2232+35 = 2267`；三视口箭头均显示 `闸门 · 93m`，与玩家到门体中心距离一致（不再是 `exitY+60` 的 104m）。
- 证据：`390x600/poweroff-descend.png`、`390x844/poweroff-descend.png`、`desktop-1280x800/poweroff-descend.png`
- 源码：[rules.js](file:///workspace/blackout-dawn-p8f85va5/js/rules.js#L536-L542)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1079)

### 8. dev26 通过项回归 —— 部分回退
- 标签字号：仍为 12 / 10 / 10，三视口实测无变化。**通过**
- 屏外箭头身份：A / B / 接入 / 闸门 均在，方向正确。**通过**
  - 证据：`offscreen-a.png`、`offscreen-b.png`、`depth1-access-arrow.png`、`poweroff-descend.png`
- 完成态：视口内完成点仍保留 ✓ 卡片，四类文案齐全（已接入/已破解/已稳压/已关闭）；但 dev27 新规则不再给“图标已离屏/落在底部带”的完成点画卡片，390×600 同一机位从 dev26 的 4 张卡变为 2 张。**条件通过 / 行为变化**
  - 证据：`390x600/complete-terminal-a.png`（仅接入 + A）、`390x600/complete-stabilizer-c.png`（B + C + 电源）、`390x600/complete-power.png`
  - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L785-L787)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L792-L793)
- 底部操作区“至少保留标签或图标之一”：**回退**。390×600 终端 B 图标位于 `x283–308,y466–490`，与摇杆 `x254–366,y468–580` 重叠约 22×22px；标签又被 `anchorScreen` 规则跳过 → 实际既看不到标签，也基本看不清图标。
  - 证据：`390x600/bottom-control.png`
- 电源主色：dev26 中“当前电源为紫色”已变；dev27 当前电源图标为琥珀 `#ffd36a`，紫色 `#b48cff` 只在锁定/非当前时出现。若旧口径仍要求“电源紫色”，这是回退；若是统一“当前目标都用琥珀”，则为有意变更。
  - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L705)

## 新问题（按严重度）

1. **高｜390×600 读条时箭头仍压当前目标副标题**：`bottom` 被交互按钮压到 299，箭头 base 被夹到 269，避让又找不到完全空位，箭头不移动；距离文字已隐藏但箭头本身没处理。`render.js:1077`、`1094-1102`。
2. **高｜390×600 底部操作区失去“标签或图标”保障**：标签规则 `anchorScreen.y>bottomLimit-2` 直接跳过 B 标签；B 图标又被摇杆 DOM 覆盖，实际不可读。`render.js:785-787`。截图 `390x600/bottom-control.png`。
3. **中｜相邻 C 标签以“整块删除”代替避让**：A 读条时 C 标签不再被玩家压住，但也不存在了（图标中心 528 > playBottom 460）。若验收要求 C 标签可见，则该问题未修复。`render.js:787`。
4. **中｜完成态离屏/底部卡片被移除**：dev27 不再画悬空卡片，390×600 同一完成机位从 4 张变 2 张；四类卡片各自在视口内仍可看到。需确认“四类都保留卡片”是否要求同屏。`render.js:787`。
5. **中｜当前电源主色变琥珀**：`node.current` 优先于 `kind==='power'`，紫色只在锁定/非当前态；与 dev26 “电源紫色”口径冲突，需产品确认。
6. **低｜终端破解完成爆发仍为琥珀**：`app.js:279` 使用 `C.colors.objective`；琥珀仍出现在非箭头的世界效果里。
7. **低｜总电源世界光仍为红色**：`generator.js:303` `255,95,104`，与“红色只给威胁”冲突（既有）。
8. **低｜390×600 电源锁定文案在底部带整块消失**：与问题 2 同源；靠近电源后文案正确（`power-lock-near.png`）。
9. **低｜站定当前目标时仍画箭头并显示 `A · 0m`**：目标已在画面内、标签可见，箭头属于重复引导，且正是压副标题的那一支。

## 证据索引（绝对路径）
- 搜索环：`/workspace/blackout-dawn-p8f85va5/acceptance-evidence-objective-clarity-dev27/390x600/colors.png`
- 读条箭头：`.../390x600/depth2-seq-progress.png`、`.../crops/seq-progress-arrow-390x600.png`
- 底部操作区：`.../390x600/bottom-control.png`
- 电源锁定文案：`.../390x600/power-lock-near.png`、`.../390x844/power-lock-copy.png`
- 序列 HUD / C：`.../390x600/depth2-seq-hud.png`、`.../special/390x600-current-c.png`
- 完成态：`.../390x600/complete-terminal-a.png`、`complete-stabilizer-c.png`、`complete-power.png`
- 断电下行：`.../390x600/poweroff-descend.png`、`.../390x844/poweroff-descend.png`、`.../desktop-1280x800/poweroff-descend.png`
- 屏外箭头：`.../390x600/offscreen-a.png`、`offscreen-b.png`、`depth1-access-arrow.png`
- 原始指标：`.../metrics.json`、`.../special/metrics.json`

## 限制
- 仍使用仓库既有测试钩子构造状态并冻结主循环；读条进度、噪声、守卫调查为直接写入的渲染输入。
- 每视口随机 run seed，坐标不同；断言均按运行时坐标计算。
