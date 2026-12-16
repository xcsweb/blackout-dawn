# 验收：feat/objective-clarity @ eefe1ae（dev26）

- 仓库：xcsweb/blackout-dawn
- 分支/提交：`feat/objective-clarity` @ `eefe1aeb8710c02acdd5816fa8f36af56b785a9e`
- 运行时版本：`infinite-canvas-dev26`
- 方式：只读验收，未改源码、未提交。Node + puppeteer-core 驱动本机 Chrome，DPR=1，视口 390×600 / 390×844 / 1280×800。
- 状态构造：使用仓库既有测试钩子 `__blackout.start / fastDescendForTest / completeForTest / teleportForTest`，截图前把 `state.status` 置为 `paused` 冻结；读条进度、噪声脉冲、守卫调查为直接构造的渲染输入（见文末限制）。
- 证据根目录：`/workspace/blackout-dawn-p8f85va5/acceptance-evidence-objective-clarity/`
- 原始指标：`.../metrics.json`、`.../supplement/metrics.json`、`.../supplement/extra.json`

## 逐项结论

### 1. 目标源统一与断电阻断指向 —— 通过
- 断电后：`currentObjective` 返回 `descend`，坐标 `(gate.centerX, gate.exitY+60)`，HUD「向下深入」，箭头身份「闸门」，三视口距离均为 104m，方向向下（南）。
  - 截图：`390x600/poweroff-descend.png`、`390x844/poweroff-descend.png`、`desktop-1280x800/poweroff-descend.png`
  - 源码：[rules.js](file:///workspace/blackout-dawn-p8f85va5/js/rules.js#L538-L541)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1039-L1040)
- 深度 02 未接入：HUD 标题「前往安检接入点」；A/B 为灰色 `#8295a1` + 锁 + 序号，不进入目标高亮；接入点为琥珀当前目标。
  - 截图：`390x600/depth2-noaccess.png`、`390x844/depth2-noaccess.png`、`desktop-1280x800/depth2-noaccess.png`；放大 `crops/depth2-locked-ab-390x600.png`
  - 源码：[rules.js](file:///workspace/blackout-dawn-p8f85va5/js/rules.js#L535-L537)、[rules.js](file:///workspace/blackout-dawn-p8f85va5/js/rules.js#L576-L586)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L690-L705)、[app.js](file:///workspace/blackout-dawn-p8f85va5/js/app.js#L324-L325)
- 备注：闸门距离按 `exitY+60` 计（104m）；到闸门出口线 `exitY` 为 98m、到门体为 89m。若“和闸门一致”指门体/出口，则有 6–15m 偏差（既有逻辑，[rules.js](file:///workspace/blackout-dawn-p8f85va5/js/rules.js#L540)）。

### 2. 标签字号 —— 通过
- 三视口运行时数据：所有点位标题 `titlePx=12`、副标题 `subPx=10`；稳压序号实际绘制字体 `1000 10px "Microsoft YaHei"`。
- 证据：`metrics.json` 各场景 `labels[].titlePx/subPx`；`supplement/metrics.json` 中 `seqFonts`；截图 `390x600/depth2-seq-hud.png`、`390x844/depth2-seq-hud.png`、`desktop-1280x800/depth2-seq-hud.png`
- 源码：[config.js](file:///workspace/blackout-dawn-p8f85va5/js/config.js#L35)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L758)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L790-L792)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L847-L854)

### 3. 裁切与小屏占位 —— 通过
- 390×600 交互半径矩阵（d=0/40/70/78，四方向）：所有可行走采样点均保留标签，且 `label.icon.drawn=true`，未出现“图标+标签同时消失”。部分方向不可行走，已跳过。
  - 数据：`metrics.json → 390x600.clipping`；截图 `390x600/access-near-70.png`
  - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L700-L716)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L801-L829)
- 稳压序号 + 顶栏涨高：390×600 的 HUD 下沿由 133px 涨到 165px，当前目标 A 标签 `top=356`，未被裁切；序号徽标 10px 保留。
  - 截图：`390x600/depth2-seq-hud.png`
- 落进底部操作区：390×600 的 B 图标被摇杆判为不可绘制（`iconDrawn=false`），但标签仍在 `411–438`；桌面完成态当前电源图标被操作区挡住，但标签 `592–619` 保留。
  - 截图：`390x600/bottom-control.png`、`desktop-1280x800/complete-stabilizer-c.png`

### 4. 完成态 —— 通过
- 未完成接入点不画 ✓：未接入图标为 `⌁`，不是勾。
  - 放大：`crops/access-not-done-icon-390x600.png`
  - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L746)
- 四类点完成后均保留带 ✓ 卡片，文案为 已接入 / 已破解 / 已稳压 / 已关闭；接入点不再整块消失。
  - 截图：`390x600/complete-access.png`、`complete-terminal-a.png`、`complete-stabilizer-c.png`、`complete-power.png`（844/桌面同目录）
  - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L774-L779)，接入点跳过逻辑已移除（[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L687-L696)）

### 5. 配色 —— 不通过
- 通过部分：
  - 电源图标/地面贴片为紫色 `#b48cff`，相对亮度 0.357，低于当前目标琥珀 `#ffd36a` 的 0.689；标签和箭头仍为琥珀。
    - 放大：`crops/power-current-icon-390x600.png`；源码 [render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L704-L705)、[config.js](file:///workspace/blackout-dawn-p8f85va5/js/config.js#L43-L45)
  - 锁定灰 `#8295a1`（0.288）/未解锁 `#78909a`（0.263）均不亮于当前目标（0.689）。
  - 噪声 `#bfe9ff`、守卫搜索 `?`/掩体搜索 `#ff9a6a`、EMP 芯片 `#a6b8ff` 三者在同屏可区分。
    - 截图：`supplement/390x600-emp-chip-color.png`、放大 `crops/colors-noise-emp-390x600.png`
- 不通过部分：琥珀仍用于非目标/箭头。
  - 玩家在掩体内被守卫搜索时，本体搜索环仍为琥珀 `#ffd36a`（[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1015)），而同状态的掩体横幅与守卫 `?` 已改橙 `#ff9a6a`（[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L521)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L951)）→ 同状态两色，且违反“琥珀只表示目标/箭头”。
  - 证据：`390x600/colors.png`、放大 `crops/colors-player-390x600.png`（玩家环为琥珀，守卫 `?` 为橙）
- 另见文末既有残留琥珀用法。

### 6. 遮挡 —— 不通过
- 不通过：390×600 站定读条时，当前目标 A 的标签块为 `242–269`，箭头被夹到 `y=269`，箭头多边形 `260–283` 覆盖副标题「当前目标 · 破解会发出噪声」，字被压住。
  - 截图：`supplement/390x600-depth2-seq-progress.png`；放大 `crops/seq-progress-arrow-label-390x600.png`
  - 原因：读条时交互按钮进入操作区，`drawObjectiveArrow` 的 `bottom` 收缩到 299，目标 `y=317` 被当成屏外；避让循环只在找到完全无碰撞候选时替换，否则保留 base，[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1037-L1038)、[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1054-L1062)。
- 轻微：同镜头下玩家精灵压住相邻「2/3 · 稳压节点 C」标签顶部约 7px（当前目标 A 的标签本身未被压）。
  - 放大：`crops/seq-progress-player-label-390x600.png`
- 通过部分：其他全部读数中距离文字与标签无相交（`supplement/metrics.json` 的 `hits` 全为空）；桌面各场景多标签两两无重叠（`metrics.json` 的 `labelOverlaps` 全空）。

### 7. 屏外箭头身份与方向 —— 通过
- 身份：`接入` / `A` / `B` / `闸门` 均在箭头文字中出现（[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1039)）。
  - 截图：`390x600/depth1-access-arrow.png`（接入）、`390x600/offscreen-a.png`（A）、`390x600/offscreen-b.png`（B）、`390x600/poweroff-descend.png`（闸门）；844/桌面同目录。
- 方向：箭头按 `atan2(目标屏幕坐标-屏幕中心)` 旋转，四向均指向目标。
  - 源码：[render.js](file:///workspace/blackout-dawn-p8f85va5/js/render.js#L1050-L1063)
- 备注：为避开标签，箭头位置可侧移最多 68px（如 390×600 深度 02 未接入时箭头在目标的右上侧），但箭头朝向仍按目标角度。

## 新引入/新暴露的不一致

1. **[中] 搜索态玩家搜索环仍是琥珀**：`render.js:1015` 用 `#ffd36a`，而同一搜索语义的掩体横幅/守卫 `?` 已统一为 `#ff9a6a`（`render.js:521`、`render.js:951`）。违反“琥珀只表示目标/箭头”。证据 `390x600/colors.png`、`crops/colors-player-390x600.png`。
2. **[中] 箭头避让失败时保留 base，压住当前目标副标题**：390×600 读条时出现，`render.js:1054-1062` 只在找到完全空位时替换，否则不回退到“碰撞最少”的位置。证据 `supplement/390x600-depth2-seq-progress.png`。
3. **[中] 点位标签的锁定文案另起一套，与 `nodeLock` 不一致**：`render.js:761-765` 的 `shortLock` 把电源锁定固定写成「需先完成稳压节点」，但深度 01 没有稳压点，`nodeLock` 实际返回「主电源室锁定：还需终端 A B」（`rules.js:587-589`）。三视口均可复现。证据 `supplement/390x600-power-lock-copy.png`、放大 `crops/power-lock-copy-390x600.png`。
4. **[中] 序列终端 HUD 详情仍写“稳压”**：`rules.js:551` 对 A/B 也返回「按 1→2→3 顺序站定稳压」，而卡片/交互/提示已统一为“破解”（`render.js:774`、`app.js:279`、`app.js:351`）。三视口 `depth2-seq-hud` 均可见。
5. **[低/潜在] `nodeLock` 在序列完成后返回全锁定**：`sequence.index=3` 时 `expected=undefined`，所有终端/稳压点返回 `locked`，理由会拼出「节点 UNDEFINED（4/3）」（`rules.js:581-585`）。当前完成态节点绕过 lock 绘制，未在画面暴露；一旦其他调用方查询已完成节点就会露馅。
6. **[低/既有] 残留琥珀用法**：得分浮字与稳压完成爆发仍用琥珀（`app.js:281`、`app.js:283`），稳压点世界光为 `255,211,106`（`generator.js:302`），HUD/菜单也有琥珀强调色（`style.css`）。这些不是本次新增，但与“琥珀只表示目标/箭头”的表述冲突。
7. **[低/既有] 闸门距离基准偏移**：`rules.js:540` 目标为 `exitY+60`，所以显示 104m；到出口线 98m、到门体 89m。

## 限制与说明
- 截图用测试钩子直接构造状态并冻结主循环，没有用键鼠完整通关；读数、标签位置与 HUD 文案是真实渲染结果。
- 读条进度、噪声脉冲、守卫调查、颜色测试中的搜索态为直接写入 `state` 的渲染输入；用于验证绘制语义，不代表实际对局触发路径。
- 每个视口随机 run seed，因此点位坐标各视口不同；所有断言按运行时坐标计算，不依赖固定坐标。
