# 《断电行动：人类黎明》目标提示收口验收（dev27）

- 验收对象：`feat/objective-clarity` @ `54b1b3118c0f5f391a6866def735473fb7053db1`（dev27，提交信息 `fix(objective): 收口徽标/锁定提示/电源主色与箭头回退`）
- 基线：`main` @ `60ae90d`；对比上一轮：`eefe1ae`（dev26）
- 验收日期：2026-12-16
- 环境：Chrome 157.0.8103.38（CDP 真实渲染，headless=new）；Node 22.23.4；视口 390×600 / 390×844 / 1440×900（画布 520×900），DPR=1
- 测试种子：`accept-dev27`（布局固定；布局类用例把守卫置为 offline，避免随机追捕干扰）
- 约束：未修改游戏代码、未提交源码；本地仅新增 `acceptance-evidence/dev27-objective-clarity/`
- **结论：8 个复验项全部通过，三视口共 87 项断言 0 失败；上一轮 1 个 P2 + 3 个 P3 均已修复。仅保留 2 条口径说明（见第六节），不构成功能缺陷。**

---

## 一、逐项结论

| # | 复验项 | 结果 |
| --- | --- | --- |
| 1 | 390×600 序号徽标与当前目标标签正文重叠为 0；图标离开可视游玩区时徽标隐藏 | **通过** |
| 2 | 深度 02 未接入站到终端 A，底部按钮保留并显示「锁定 · 请先完成安检接入」，点击不触发交互 | **通过** |
| 3 | 当前目标图标落进底部控制带仍绘制（缩绘 + 回指连线），不再 `iconDrawn=false` | **通过** |
| 4 | 当前总电源的卡片/贴片/进度环/外圈/标签统一琥珀；非目标电源保持紫 | **通过** |
| 5 | 离屏目标无悬空标签，只留带身份的箭头 | **通过** |
| 6 | 箭头距离文字找不到空位时暂隐，不压副标题 | **通过** |
| 7 | 锁定文案、终端 HUD「破解」、UNDEFINED 保护、门体距离基准与实现一致 | **通过** |
| 8 | 交互半径/读条/软警戒/失败页/暂停/存档回归；无限画布 3 段、缓存 4–6、帧率、0 控制台错误 | **通过** |

上一轮问题回归：

| 上一轮问题 | 本轮结果 | 关键数据/证据 |
| --- | --- | --- |
| P2-1 390×600 序号徽标压当前目标标签 | **已修复** | 三视口各 261 个有效扫描样本，徽标×标签正文重叠 **0** |
| P2-2 锁定态底部无提示 | **已修复** | 按钮可见、文案「锁定 · 请先完成安检接入」、progress 0%、点击后状态零变化 |
| P3-1 当前图标落进底部控制带被整块剔除 | **已修复** | `drawn=true`、scale=.55、宽度 26.2px、回指虚线 4 次/帧 |
| P3-2 当前总电源仍按紫色绘制 | **已修复** | 图标/贴片/标签均为 `#ffd36a`，紫色像素 0 |
| P3-3 离屏目标标签悬空夹在 HUD 下沿 | **已修复** | 屏外 A 无标签、无徽标，只有「A · 95m」箭头 |

---

## 二、逐项验证明细

### 1. 序号徽标避让与离屏隐藏：通过

**口径与脚本方法**：在深度 02 分别构造当前目标 A / C / B 三种顺序状态，沿玩家相对目标点的纵向 `-950..950`（步长 25）与横向 `-520..520`（步长 30）逐点传送，每点触发一次真实重绘后读取 `renderer.terminalBadges`、`renderer.terminalLabels`，按 pad=2px 计算矩形相交。

| 视口 | 有效样本（A/C/B） | 徽标×标签正文重叠 | 非夹回态图标离屏仍有徽标 | 非夹回态图标离屏仍有标签 | 箭头距离文字压标签/图标 |
| --- | --- | --- | --- | --- | --- |
| 390×600 | 261（107/77/77） | **0** | **0** | **0** | **0** |
| 390×844 | 261（107/77/77） | **0** | **0** | **0** | **0** |
| 1440×900 | 261（107/77/77） | **0** | **0** | **0** | **0** |

- 上一轮 390×600 的两个具体场景已复现并确认修复：
  - 目标在屏上方（A 图标中心 y=-176）：无标签、无徽标，只有「A · 95m」箭头。
  - 目标在屏下方（A 图标中心 y=809）：无标签、无徽标，只有「A · 95m」箭头。
  - 目标刚跨出游玩区、部分图标仍在屏内（A 图标中心 y=602）：图标按 dev27 规则缩绘并夹回游玩区，标签与徽标随夹回后的图标绘制（不悬空），徽标与标签正文重叠仍为 0。
- 三视口中当前目标被夹回（`clamped=true`）的样本共 39/46/33 个，徽标随夹回图标绘制 36/42/29 个；这些徽标均不在 HUD 下沿单独悬浮，且与标签正文零重叠。
- 非当前目标（B/C/电源）图标离开游玩区时，徽标与标签均为 0。

复现步骤：深度 02 完成安检后，在 A 前后各 ±950px 范围内上下移动，观察序号徽标；再完成 A 后对 C、B 重复。徽标始终贴在图标右上角，找不到空位时整枚隐藏，不会退回 HUD 边缘。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-05b-badge-hud-zoom.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-12b-badge-label-pair.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m844-390x844-12b-badge-label-pair.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/desk-1440x900-12b-badge-label-pair.png`

### 2. 深度 02 未接入、站在终端 A 上的锁定底部提示：通过

三视口实测（玩家距 A 中心 40px，未接入）：

| 指标 | 390×600 | 390×844 | 1440×900 |
| --- | --- | --- | --- |
| `nearbyInteraction` | a / locked / 请先完成安检接入 | 同左 | 同左 |
| 按钮可见 | 是 | 是 | 是 |
| `locked` 样式 | 是（非 automatic） | 是 | 是 |
| 主文案 | 锁定 · 请先完成安检接入 | 同左 | 同左 |
| 副文案 | 完成前置目标后自动解锁 | 同左 | 同左 |
| progress / aria | 0% / 0 | 0% / 0 | 0% / 0 |
| 按钮矩形 | 200.5,362–368,428（167.5×66） | 200.5,606–368,672 | 790.5,662–958,728 |
| A 标签副标题 | 请先完成安检接入 | 同左 | 同左 |
| HUD 详情 | 请先完成安检接入 | 同左 | 同左 |

**点击验证**：用 CDP 在按钮中心派发真实 `mousePressed/mouseReleased`（命中元素为 `#interact-key`，属于 `#btn-interact` 内）。点击前后完整状态字符串比较一致：

- `interaction = {id:null, progress:0, held:false}` 不变；
- `terminals={a:false,b:false}`、`access=false`、`objective=access`、`player=(930,3540)`、`status=playing` 全部不变；
- 无新 toast（`hidden=true`），无控制台错误。

结论：锁定态按钮保留、文案准确，点击不会误触发交互或移动。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-04-depth02-lockedA.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-04b-after-click.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m844-390x844-04-depth02-lockedA.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/desk-1440x900-04-depth02-lockedA.png`

### 3. 当前图标落进底部控制带：通过

构造位置：深度 02、当前目标 A、玩家 (650,3200)，A 图标原始中心 (340.1,472.1)，落在摇杆控制矩形 (254–366, 468–580) 内。

| 视口 | 原始中心 | 夹回后图标矩形 | 位移 | 尺寸（满尺寸 92px） | scale | 回指虚线 | `drawn` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 390×600 | (340.1,472.1) | 327.0–353.2 × 421.8–448.0 | y −37.2 | 26.2 | 0.55 | 4 次/帧 | true |
| 390×844 | (340.1,688.2) | 327.0–353.2 × 641.8–668.0 | y −33.3 | 26.2 | 0.55 | 4 次/帧 | true |
| 1440×900 | (394.9,759.0) | 377.5–412.4 × 689.0–724.0 | y −52.5 | 35.0 | 0.55 | 4 次/帧 | true |

- 图标不再被整块剔除（`terminalIcons` 中存在 A，`icon.drawn=true`），并按控制带空间缩到 0.55。
- 回指连线通过 `setLineDash([5,5]) + lineWidth 1.5 + rgba(base,0.34)` 实际触发，三视口均捕获 4 次/帧（对应 4 次重绘）。
- 夹回后图标矩形均在 `hudBottom..playBottom` 内（最高 421.8 ≥ 165.25，最低 448.0 ≤ 460）。
- 标签仍随图标绘制，且徽标×标签重叠为 0。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-14-clamp-bottom-control.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-14b-clamp-full.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m844-390x844-14b-clamp-full.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/desk-1440x900-14b-clamp-full.png`

### 4. 电源主色：通过

当前目标为总电源（顺序全部完成、未断电）：

| 视口 | 图标/卡片色 | 标签色 | 图标区琥珀像素 | 图标区紫色像素 | 地面贴片琥珀像素 | 贴片紫色像素 |
| --- | --- | --- | --- | --- | --- | --- |
| 390×600 | #ffd36a | #ffd36a | 353 | 0 | 98 | 0 |
| 390×844 | #ffd36a | #ffd36a | 339 | 0 | 88 | 0 |
| 1440×900 | #ffd36a | #ffd36a | 556 | 0 | 312 | 0 |

- 当前高亮外圈使用 `palette.objective`（#ffd36a），站位进度环与地面贴片使用 `base`（当前目标=琥珀），与卡片、标签同源。
- 非目标电源（顺序进行中，目标为终端 A）：图标/卡片色 `#b48cff`，紫色像素 244/157/268，琥珀像素 0，保持紫；标签文案为「主电源室锁定：请先完成节点 A（1/3）」。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-09b-power-current-full.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-09-power-current-amber.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-10b-power-nontarget-full.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-10-power-nontarget-purple.png`
- 同名的 m844 / desk 版本

### 5. 离屏目标只留箭头：通过

深度 02、当前目标 A，玩家移动到 A 完全离开可视区：

| 视口 | 样本 | A 图标中心 | 是否离屏 | A 标签 | A 徽标 | 箭头 |
| --- | --- | --- | --- | --- | --- | --- |
| 390×600 | 上方 | (195,−176) | 是 | 无 | 无 | `targetId=a`、`tag=A`、不可见、`A · 95m` |
| 390×600 | 下方 | (195,809) | 是 | 无 | 无 | `targetId=a`、`tag=A`、不可见、`A · 95m` |
| 390×844 | 上方 | (195,−63) | 是 | 无 | 无 | `A · 95m` |
| 390×844 | 下方 | (195,921) | 是 | 无 | 无 | `A · 95m` |
| 1440×900 | 上方 | (260,−199) | 是 | 无 | 无 | `A · 95m` |
| 1440×900 | 下方 | (260,1114) | 是 | 无 | 无 | `A · 95m` |

- 扫描中所有非夹回态离屏节点，标签 0、徽标 0。
- 屏外箭头仍保留 A/B/C/电源/接入/闸门 身份，A 与 B 可分辨。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-12-offscreen-above.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-13-offscreen-below.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m844-390x844-13-offscreen-below.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/desk-1440x900-12-offscreen-above.png`

### 6. 箭头距离文字无空位时暂隐：通过

- 正常场景：箭头文字「电源 · 69m」绘制于 (187.7,378)，矩形 160.2–215.1 × 367–382，与所有标签/图标重叠 **0**。
- 强制无空位：用 231 个合成障碍矩形铺满可排版区域后直接调用 `drawObjectiveArrow`，结果：
  - `arrowLayout.text = null`；
  - 本帧 `fillText` 未绘制任何箭头距离文字（`drawnText=0`）；
  - 箭头本体仍绘制（`targetId=power`、`tag=电源`、`dist=69`、`visible=false`）。
- 三视口 261 个扫描样本中，箭头文字与标签/图标/徽标重叠均为 0。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-15-arrow-distance-text.png`

### 7. 文案、UNDEFINED 保护、门体距离基准：通过

**Node 复用 `rules.js`/`generator.js` 验证 68 项断言全部通过**（`/tmp/dev27-logic.json`）：
- 深度 01 新开局目标 `access`；深度 02/03/04 未接入目标均为 `access`。
- 断电后目标 `descend`，坐标为门体中心：
  - 深度 01（sector0）：`(600,2267)` = `door.y+door.h/2 = 2232+35`；dev26 为 `exitY+60=2380`，新基准向门内收 **113px（11.3m）**。
  - 深度 02（sector1）：`(600,4667)` = `door.y+door.h/2`；dev26 为 `4780`。
- 顺序目标标题/详情：A/B 为「…站定破解…」，C 为「…站定稳压…」；无 UNDEFINED。
- 锁定判定：未接入时 A/B/C 均「请先完成安检接入」；顺序阶段只有当前节点解锁，其余给出「顺序锁定：请先前往节点 X（n/3）」；电源锁定提示指向当前节点。
- **UNDEFINED 保护**：顺序索引 = 3/4/9/−1 时，`nodeLock` 不再生成 `请先前往节点 UNDEFINED（4/3）`，终端与电源均解锁且无异常文案。dev26↔dev27 对照仅 6 处差异，全部是该修复（seq3 / poweroff 状态下的 A、B、C）。

浏览器实测：
- HUD 详情分别为「按 1→2→3 顺序站定破解 · 当前 A」「…稳压 · 当前 C」「…破解 · 当前 B」，与实现一致。
- A 锁定标签副标题 = `near.reason` =「请先完成安检接入」。
- 全量收集所有场景的 HUD 标题/详情、标签标题/副标题、near.reason、按钮文案，**UNDEFINED/undefined 出现 0 次**。
- 闸门箭头：`targetId=descend`、`tag=闸门`，从深度 02 出生点距离 209m，与 `round(hypot(objective−player)/10)` 完全一致。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-05-nearA-sequence.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-06-nearC-stabilizer.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-07-nearB.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-11-gate-arrow.png`

### 8. 交互与系统回归：通过

三视口结果一致：

| 项目 | 结果 |
| --- | --- |
| 交互半径 | 77px 命中 `access`，79px 返回 `null`；78px 命中 |
| 读条时长（30fps 步进） | 接入 1.40s、终端 2.23s、稳压 2.63s、电源 4.03s（与 dev26/dev25 一致） |
| 78px 读条态 | `held=true`，读条 45.0033%；图标 scale 1、drawn true；标签在 HUD 下且不裁切；按钮「正在接入安检」45% |
| 顺序读条 | A 45.0033%、C 55.004%、B 60.004%，按钮文案分别「正在破解终端 A」「正在稳压节点 C」「正在破解终端 B」 |
| 软警戒 | 首次生命 3→2、警戒回落 72–79、EMP 锁定 1.2s；第二次生命 2→0，`failed`，原因「连续暴露，守卫完成了合围」 |
| 暂停/恢复 | 暂停面板显示、`status=paused`；恢复后 `playing` |
| 失败页 | 三视口正常显示失败面板 |
| 存档恢复 | 正常新开一局推进到深度 02，刷新后菜单显示「继续深入 · 深度 02」，点击恢复 `sector=1, depth=2, status=playing`，目标为深度 02 接入点 |
| 无限画布 | `fastDescendForTest(3)` 后 `sector=3, depth=4`；渲染块缓存 **6**（4–6 内）；扇区缓存 4；`paintMsAvg≈1.98`、`paintMsMax=4.7` |
| 帧率 | 4 秒连续下行 `last≥59.99`，`min≥59.98`，最差帧 16.8ms |
| 控制台 | 三视口 `Runtime.exceptionThrown / Log error / console.error` 共 **0** |

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-16-paused.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-17-failed.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-18-infinite-depth04.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-19-infinite-motion.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-20-menu-continue.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/m600-390x600-21-restored.png`
- 同名的 m844 / desk 版本

---

## 三、三视口完整流程覆盖

每个视口均走完：深度 01 出生 → 接入点 78px 读条 45% → 接入完成 → 深度 02 未接入站 A（锁定按钮 + 点击）→ 接入 → A 45% → C 55% → B 60% → 电源作为目标 55% → 断电 → 闸门箭头 → 暂停 → 失败 → 深度 04 无限画布 → 连续下行 → 刷新恢复。

- 390×600：34 个场景、27 张截图、0 控制台错误
- 390×844：34 个场景、27 张截图、0 控制台错误
- 1440×900：34 个场景、27 张截图、0 控制台错误

---

## 四、量化汇总

| 指标 | 390×600 | 390×844 | 1440×900 |
| --- | --- | --- | --- |
| 徽标×标签重叠（261 样本） | 0 | 0 | 0 |
| 离屏节点标签/徽标残留 | 0 / 0 | 0 / 0 | 0 / 0 |
| 箭头文字压标签/图标 | 0 | 0 | 0 |
| 当前电源琥珀像素 / 紫色像素 | 353 / 0 | 339 / 0 | 556 / 0 |
| 非目标电源紫色像素 / 琥珀像素 | 244 / 0 | 157 / 0 | 268 / 0 |
| 夹回图标尺寸（满 92px） | 26.2px（scale .55） | 26.2px（scale .55） | 35.0px（scale .55） |
| 夹回位移 | −37.2px | −33.3px | −52.5px |
| 回指虚线 | 4 次/帧 | 4 次/帧 | 4 次/帧 |
| 读条时长 接入/终端/稳压/电源 | 1.40 / 2.23 / 2.63 / 4.03s | 同左 | 同左 |
| 帧率 min | 59.996 | 59.988 | 59.996 |
| 渲染块缓存 | 6 | 6 | 6 |
| 控制台错误 | 0 | 0 | 0 |

---

## 五、复现步骤（关键路径）

1. **徽标避让**：任意视口进入深度 02，完成安检接入；从终端 A 上方向下接近到 A 刚好离开屏幕，再绕到 A 下方重复；观察徽标，不会压住「1/3 · 终端 A · 数据库」。
2. **锁定按钮**：深度 02 不接安检，直接走到终端 A 的 40px 内；底部应出现灰色按钮「锁定 · 请先完成安检接入 / 完成前置目标后自动解锁」，点击后无读条、无移动、无状态变化。
3. **控制带回指**：深度 02 完成接入后，站在终端 A 正上方约 300px（A 落在摇杆区域），应看到 A 图标缩到 0.55、虚线连回真实位置、标签在上方。
4. **电源主色**：完成 A→C→B 后站在总电源 78px 内，卡片/外圈/贴片/标签全为琥珀；顺序未完成时靠近电源，卡片/贴片为紫、标签为锁定灰。
5. **离屏目标**：深度 02 接入后远离 A 至其完全出屏，屏内只剩带 A 身份的箭头和距离，无标签、无序号徽标。
6. **箭头文字**：目标在屏外且周围标签密集时，距离文字若找不到空位会整段隐藏，箭头本身仍显示。
7. **文字口径**：顺序 HUD 显示「破解/稳压」，锁定标签与按钮文案同源于 `nodeLock`；全部完成（index=3）时不再出现 UNDEFINED 锁定。
8. **回归**：按正常玩法接入、破解、稳压、断电、下行；刷新后从菜单「继续深入」恢复；观察帧率与控制台。

---

## 六、口径说明（不构成缺陷）

1. **非目标电源的标签颜色**：图标/卡片/贴片/外圈保持紫 `#b48cff`；标签因处于锁定态使用统一锁定灰 `#8295a1`，与其它锁定节点一致。若要求“非目标电源标签也必须紫”，需单独调整标签取色优先级；按“锁定态统一灰”的现有设计不算缺陷。
2. **边缘夹回与“只留箭头”的边界**：当前目标图标中心离开游玩区、但图标仍有一部分在画布内时，dev27 会缩绘并夹回游玩区、保留标签与连线（同时仍显示箭头）；当图标完全离开画布（中心超出约 86px）后，才只保留箭头。前者是第 3 项要求的“回指”行为，后者满足第 5 项；如需“只要图标中心离开游玩区就只留箭头”，需要再收窄夹回触发条件。

---

## 七、证据文件

全部截图与报告位于：
`/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/`

- 报告：`/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/acceptance-report.md`
- 截图命名：`m600-390x600-*`、`m844-390x844-*`、`desk-1440x900-*`（共 81 张，含完整流程、放大图与对比图）
- 机器可读数据（与报告同目录 `data/`）：
  - `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/data/dev27-logic.json`（Node 68 项）
  - `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/data/dev27-analysis.json`（三视口 87 项断言）
  - `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev27-objective-clarity/data/dev27-metrics-m600.json`、`dev27-metrics-m844.json`、`dev27-metrics-desk.json`（原始测量）
