# 快速复验：feat/objective-clarity @ 7293be2（dev28）

- 只跑聚焦场景，三视口各 6 张：390×600 / 390×844 / 1280×800，DPR=1。
- 版本：`infinite-canvas-dev28`；未改源码、未提交。
- 证据：`/workspace/blackout-dawn-p8f85va5/acceptance-evidence-objective-clarity-dev28/`（`metrics.json`）

## 结论

1. **2 倍交互半径内箭头让位 —— 通过（有新问题）**
   - 距当前接入点 120px（2R=156，交互半径 78）时，三视口 `arrow.suppressed=true`、`visible=false`、`text=null`，无箭头、无距离字；标签外圈出现琥珀脉冲。
   - 证据：`390x600/near-objective-2r.png`；放大 `crops/pulse-390x600.png`
   - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1101-L1103)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L876-L879)、[config.js](file:///workspace/blackout-dawn-p8f85va5/js/config.js#L36)
   - **新问题**：从北侧接近时玩家正好压在标签文字上（三视口均重叠），脉冲只剩外框，正文被角色盖住。见下方问题 1。

2. **390×600 读条箭头 —— 通过**
   - 站定 A 读条（进度 0.65）时箭头被抑制：`suppressed=true,text=null`；副标题「当前目标 · 破解会发出噪声」完整，无箭头、无 `A · 0m`；标签外圈脉冲保留。
   - 证据：`390x600/read-arrow.png`；放大 `crops/read-label-390x600.png`
   - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1101-L1103)

3. **非当前点落入底部控制带 —— 通过**
   - 390×600 终端 B 在摇杆区时，B 的图标与标签同时消失（labels 仅 access、icons 仅 access），摇杆上不再有 B 图标。
   - 证据：`390x600/bottom-b.png`；390×844 同样只剩 access。
   - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L718-L726)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L792)

4. **爆发/世界光颜色 —— 通过**
   - 终端破解爆发运行时为 `#72f6d2`；总电源世界光为 `180,140,255`（紫）；画面中红色只剩守卫本体和红色视锥。
   - 证据：`390x600/power-light.png`；放大 `crops/red-lock-390x600.png`（红色物为守卫本体）
   - 源码：[app.js](file:///workspace/blackout-dawn-p8f85va5/js/app.js#L279)、[config.js](file:///workspace/blackout-dawn-p8f85va5/js/config.js#L47)、[generator.js](file:///workspace/blackout-dawn-p8f85va5/js/generator.js#L303)

5. **390×600 电源锁定按钮文案 —— 通过**
   - 按钮文字完整：`主电源室锁定：还需终端 A B`，第二行 `完成前置目标后自动解锁`；文字矩形 `x199.7–353` 在按钮 `x184.7–368` 内，无截断。
   - 证据：`390x600/power-lock-button.png`
   - 源码：[app.js](file:///workspace/blackout-dawn-p8f85va5/js/app.js#L348-L355)、[rules.js](file:///workspace/blackout-dawn-p8f85va5/js/rules.js#L584-L589)

6. **回归抽查 —— 未回退**
   - 字号仍为 12/10（三视口）；完成卡仍为 `✓ 1/3 · 终端 A · 数据库 · 已破解`；序列 HUD 仍分别为“破解/稳压”；屏外箭头身份代码未改动。
   - 证据：`390x600/regression-cards.png`、`390x600/read-arrow.png`

## 新问题

1. **中｜2R 让位区内玩家压住当前目标标签（三视口）**
   - 玩家从北侧接近当前目标到 120px 时，标签块与玩家矩形重叠：390×600 标签 `283–310` / 玩家 `y=301`；844 `396–423` / `y=413`；桌面 `374–401` / `y=391`。此时箭头已被抑制，标签是唯一引导，却有一半正文被角色挡住。
   - 证据：`crops/pulse-390x600.png`；源码：标签排版 [render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L823-L858)，抑制区 [render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L876-L879)。

2. **信息（非本轮回归）**：dev27 已记录的“离屏/底部完成点不再画卡片”仍存在；本轮 390×600 回归图同样只显示视口内的 A 卡片。
