# 《断电行动：人类黎明》占领点提示统一改造验收（dev26）

- 验收对象：`feat/objective-clarity` @ `eefe1aeb8710c02acdd5816fa8f36af56b785a9e`（dev26）
- 基线：`main` @ `60ae90d`（dev25）
- 验收日期：2026-12-16
- 环境：Chrome 157.0.8103.38（CDP 真实渲染，headless=new）；Node 22.23.4；390×600 / 390×844 / 1440×900（画布 520×900），DPR=1
- 测试种子：`accept-dev26`；关卡布局固定，守卫在布局类用例中置为 offline，避免随机追捕干扰
- 约束：未修改游戏代码；本地仅新增本报告与截图目录，`git status` 仅显示 `?? acceptance-evidence/dev26-objective-clarity/`
- **结论：核心目标链路（断电指向闸门、未接入指向接入点、锁定/读条/完成态、屏外箭头、无限画布）通过；发现 1 个 P2 视觉缺陷（390×600 稳压序号压住当前目标标签）和 1 个 P2 口径待确认（锁定态底部无提示）。**

---

## 一、逐项结果

| # | 验收项 | 结果 |
| --- | --- | --- |
| 1 | 断电后目标=闸门；深度≥02 未接入目标=接入点，A/B 锁定不可交互 | **通过** |
| 2 | 78px / 读条 / 完成全过程四要素同步；顶栏涨高不裁目标；底部至少一种提示 | **不通过（P2）**：前三段通过；390×600 稳压序号压住当前目标标签；锁定态底部无提示 |
| 3 | 四类完成态与文案（已接入/已破解/已稳压/已关闭），完成后保留 ✓ 卡片 | **通过** |
| 4 | 交互半径、读条时长、锁定判定、软警戒、失败页、暂停、存档恢复保持原样 | **通过**（锁定提示优先级有 1 处按需求变更，见 4.3） |
| 5 | 屏外箭头身份与方向正确，A/B 可分辨 | **通过** |
| 6 | 无限画布跨 3 段、缓存 4–6 块、帧率 59.8 上下、0 控制台错误、三视口 | **通过** |

上一轮 6 个问题的回归状态：

| 上一轮问题 | 本轮结果 | 关键证据 |
| --- | --- | --- |
| 断电后箭头仍指总电源（167m vs 闸门 208m） | 已修复：箭头 `targetId=descend`、`tag=闸门`，距离 45m，与 objective/闸门目标点 45m 一致 | `mobile600-390x600-08-poweroff-gate.png`；dev25 对比 `baseline-dev25-poweroff.png`（箭头仍在电源、无 ✓） |
| 深度≥02 未接入时终端 A 被当成当前目标 | 已修复：`currentObjective=access`，A 标签“锁定 · 先完成安检接入”，A 不可完成 | `mobile600-390x600-04-depth02-unaccessed-nearA.png` 等三视口 |
| 390×600 进 78px 半径点位整块消失 | 已修复（被接近的当前点）：图标 scale=1 绘制、标签、45% 读条、45% 站位环全部可见 | `mobile600-390x600-02-near78-reading.png`、`zoom-station-p25/p90.png` |
| 顶栏涨高后目标被裁 | 标签层已修复：HUD 133→165，当前目标标签 top=169.25/260.98 ≥ hudBottom+4；但序号徽标引入新遮挡（P2-1） | `zoom-seq-hud-target-above.png`、`390x600-seq-badge-overlap-above/below.png` |
| 箭头压标签 | 已修复：四方向扫掠 + A/B/C 目标，箭头矩形与标签/图标重叠均为 0 | 见 5.2 数据；`mobile600-390x600-06-arrow-A.png` |
| 完成态不一致 | 已修复：四类分别 已接入/已破解/已稳压/已关闭，且全部保留 ✓ 卡片 | `mobile600-390x600-09-all-done.png`、`mobile844-390x844-09-all-done.png` |

---

## 二、逐项验证明细

### 1. 目标源统一：通过

脚本（Node，复用 `rules.js`）对深度 1–4 的固定布局逐项检查：

| 场景 | currentObjective | 箭头目标 | 距离 |
| --- | --- | --- | --- |
| 断电后（`powerOff=true`） | `descend`，坐标 (600,2380)，标题“向下深入” | `targetId=descend`、`tag=闸门` | 箭头 45m；目标点 45m；闸门门槛(exitY=2320) 39m |
| 深度 02/03/04 未接入 | `access` | `tag=接入` | 与实际接入点距离一致 |
| 深度 02 已接入未完成顺序 | 顺序节点 A/C/B | 对应 A/C/B 标签 | 与实际节点距离一致 |

- 三视口断电截图均显示 HUD“向下深入”、琥珀箭头“闸门 · 45m”，总电源卡片已变为“✓ AI 总电源 · 已关闭”。
- **说明**：`currentObjective` 的闸门目标点固定为 `gate.exitY+60`，因此箭头距离（45m）比闸门门槛（39m）多 6m；这是目标点定义，不是箭头回退到旧电源目标。dev25 对比中箭头仍落在总电源（`arrowLayout` 指向玩家脚下，屏幕内不画箭头，且电源标题无 ✓）。

深度 ≥02 未接入（390×600 / 390×844 / 桌面）：

| 检查 | 结果 |
| --- | --- |
| `currentObjective` | `access`（三视口深度 2/3/4 全部） |
| A/B `nodeLock` | `locked=true`，reason=`请先完成安检接入` |
| 站到 A 上（gap=40） | `nearbyInteraction= a, locked=true`，底部交互按钮隐藏 |
| 强制 `completeInteraction(A)` | 返回 `false`，A 状态仍为 false |
| HUD | 标题“前往安检接入点”，详情“请先完成安检接入” |

复现步骤（正常玩法）：深度 02 出生后不接安检，直接走向终端 A，站在 A 的 78px 内；HUD 应显示“前往安检接入点 / 请先完成安检接入”，A 标签显示“锁定 · 先完成安检接入”，不出现读条。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-04-depth02-unaccessed-nearA.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile844-390x844-04-depth02-unaccessed-nearA.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/desktop900-1440x900-04-depth02-unaccessed-nearA.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-08-poweroff-gate.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/baseline-dev25-poweroff.png`

### 2. 78px / 读条 / 完成 / 顶栏 / 底部：不通过（P2）

#### 2.1 78px 全过程：通过

| 指标 | 390×600 | 390×844 | 桌面 |
| --- | --- | --- | --- |
| 玩家与接入点距离 | 78.0 | 78.0 | 78.0 |
| `interaction.held` | true | true | true |
| 读条进度 | 45.0003% | 45.0003% | 45.001% |
| 交互按钮 | 可见，“正在接入安检”，进度条 45% | 同左 | 同左 |
| 图标 | scale=1，drawn=true | scale=1 | scale=1 |
| 标签 | “安检接入点 / 当前目标 · 站定自动接入”，top 185.2（HUD 133.25 / 底部 460） | top 297.7 | top 297.7 |
| 站位环 | 25% / 90% 两张放大图可见弧长随进度增长 | 可见 | 可见 |

复现步骤：深度 01 走到接入点 78px 内站定，读条到约 45% 截图；再分别把进度设为 25%/90% 对比地面弧长。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-02-near78-reading.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/zoom-station-p25.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/zoom-station-p90.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile844-390x844-02-near78-reading.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/desktop900-1440x900-02-near78-reading.png`

四类站定点贴片/站位环均在对应点位复验：终端 A、稳压节点 C、总电源在 55% 时均显示同一套地面椭圆贴片 + 55% 弧长；接入点为 45%。截图：

- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/zoom-station-terminal-55.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/zoom-station-stabilizer-55.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/zoom-station-power-55.png`

#### 2.2 顶栏出现稳压序号：目标不消失，但序号压标签（P2-1）

- HUD 高度：390×600 由 123.25 → 155.25（hudBottom 133.25 → 165.25）；390×844 128 → 160；桌面 128 → 160。
- 稳压序号轨道正常显示：`1 A → 2 C → 3 B`，完成后 `✓ A → ✓ C → ✓ B`。
- 当前目标 HUD 标题保持“1/3 · 终端 A”，未变回锁定原因。
- 目标标签在 HUD 涨高后仍在可视区：390×600 上方离屏时 top=169.25（=hudBottom+4），在屏时 top=260.98；未出现被顶栏裁切。

**缺陷**：390×600 下，当前目标刚好在屏幕上方/下方离屏时，序号徽标被夹到可视区边缘，压在当前目标标签正文上：

| 场景 | 标签矩形 | 序号徽标矩形 | 重叠 | 实际观感 |
| --- | --- | --- | --- | --- |
| 目标在屏上方 520px | (133, 169)-(257, 196)，`1/3 · 终端 A · 数据库` | (196, 167)-(210, 182) | 是 | 徽标“1”盖住“A”，读成“终端 ① 数据库” |
| 目标在屏下方 520px | (133, 427)-(257, 454)，`2/3 · 稳压节点 C` | (196, 438)-(210, 452) | 是 | 徽标“2”盖住“稳”字 |
| 390×844 同场景 | — | — | 否 | 正常 |
| 1440×900 同场景 | — | — | 否 | 正常 |

复现步骤（正常玩法）：深度 02 完成安检接入后，从下方接近终端 A，在 A 刚离开屏幕上方（约 10–15m）时观察；或完成 A 后从上方接近稳压节点 C，在 C 刚离开屏幕下方时观察。两种情况下当前目标标签都会被序号徽标盖住一个字。

根源（代码定位，供开发参考）：`js/render.js` 的序号徽标绘制在标签之后，且仅用 `node.icon.drawn` 判断是否绘制；图标离屏/进入 HUD 时 `drawn` 仍为 true，徽标被 `Math.max(hudBottom+br+2, ...)` 夹到 HUD 下沿，落在标签矩形内。徽标未参与标签的避让布局，也未判断“图标中心是否在可视游玩区内”。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/390x600-seq-badge-overlap-above.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/390x600-seq-badge-overlap-below.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/zoom-seq-hud-target-above.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/390x844-seq-badge-overlap-above.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/1440x900-seq-badge-overlap-above.png`

验收口径：三视口下，当前目标在屏内/刚离屏（上下左右各 45°/垂直方向）时，序号徽标与目标标签正文矩形（pad=2px）重叠必须为 0；图标不在可视游玩区时徽标应隐藏或并入箭头，不得单独夹在 HUD 下沿。

#### 2.3 底部操作区：读条态通过，锁定态无提示（P2-2，口径待确认）

| 状态 | 交互按钮 | 控制提示 `#control-hint` | 底部可见提示 |
| --- | --- | --- | --- |
| 78px 可读条 | 可见，`正在接入安检` + `自动进行 · 移动/离开重置` + 45% 进度条 | 已隐藏 | 有（按钮文案+进度） |
| 站在锁定 A 上 | 隐藏 | 已隐藏（`near` 触发关闭） | 仅摇杆/EMP，无锁定提示文字 |

复现步骤：深度 02 未接入，站到终端 A 上；底部交互区为空，锁定原因只出现在 HUD 详情“请先完成安检接入”和 A 标签副标题。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-04-depth02-unaccessed-nearA.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-lockedB-long-hud.png`

验收口径：
- 若“底部至少保留一种提示”指读条态，则通过（按钮文案+进度条始终在）。
- 若指锁定态也必须在底部给锁定提示，则不通过；建议锁定态保留按钮并显示“锁定 · 请先完成安检接入”（progress=0），或保留一行底部锁定 hint。

### 3. 四类完成态与文案：通过

逐项完成后的标签文本（脚本读取 `renderer.terminalLabels`）：

| 类型 | 完成文案 | 副标题 | ✓ 卡片 |
| --- | --- | --- | --- |
| 安检接入点 | `✓ 安检接入点 · 已接入` | 数据库权限已解锁 | 保留，图标 glyph=✓ |
| 终端 A | `✓ 1/3 · 终端 A · 数据库 · 已破解` | 终端已上线 · 进度已保存 | 保留 |
| 稳压节点 C | `✓ 2/3 · 稳压节点 C · 已稳压` | 稳压完成 · 进度已保存 | 保留 |
| 终端 B | `✓ 3/3 · 终端 B · 数据库 · 已破解` | 终端已上线 · 进度已保存 | 保留 |
| 总电源 | `✓ AI 总电源 · 已关闭` | 安全模式已启用 | 保留 |

- dev25 对比：总电源完成文案为 `AI 总电源 · 已关闭`（无 ✓），本轮已补齐。
- 完成态颜色统一为薄荷绿，标签与卡片同时保留；脚本在玩家分别传送到 5 个点位时均能读到上述文本。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-03-access-done.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-09-all-done.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile844-390x844-09-all-done.png`

### 4. 交互行为回归：通过

#### 4.1 半径与读条时长

dev25 / dev26 的 `C.interaction` 完全一致：`range=78, access=1.4, terminal=2.2, stabilizer=2.6, power=4.0`。
实测站定完成时间（30fps 步进，含 1 帧误差）：

| 类型 | dev25 | dev26 |
| --- | --- | --- |
| 接入 | 1.40s | 1.40s |
| 终端 | 2.23s | 2.23s |
| 稳压 | 2.63s | 2.63s |
| 电源 | 4.03s | 4.03s |

半径边界：距接入点 77px 返回 `access`，79px 返回 `null`；78px 在浏览器内 `held=true`、进度正常增长。

#### 4.2 锁定判定

16 组状态（深度 1/2/4 × 未接入/已接入/各顺序阶段/断电）逐节点比较 dev25 与 dev26：

- 锁定布尔值 **0 差异**；可交互节点集合 **0 差异**。
- 差异仅在提示文案优先级：未接入时，非首个顺序节点 B/C 的 reason 由 dev25 的“顺序锁定：请先前往节点 A（1/3）”变为 dev26 的“请先完成安检接入”。这与“靠近只给正确的锁定提示”一致，属于本次目标改造的预期变化；锁定判定本身未变。

#### 4.3 软警戒 / 失败 / 暂停 / 存档

| 项目 | 结果 |
| --- | --- |
| 软警戒第一次 | 生命 3→2，警戒回落到 78（配置 70–80），EMP 锁定 1.2s，状态 playing |
| 软警戒第二次 | 生命 2→0，状态 failed，原因“连续暴露，守卫完成了合围” |
| 暂停 / 恢复 | `status=paused`，暂停面板显示；恢复后 `playing` |
| 失败页 | 390×600 正常显示“行动失败 / 深度 02 · 验收测试失败页 / 同种子重开 / 换一局 / 返回首页” |
| 存档恢复 | 正常新开一局推进到深度 02 后刷新，菜单出现“继续深入 · 深度 02”，点击后恢复 `sector=1, depth=2, status=playing`，目标为该层接入点 |

说明：用脚本强行替换 `state.level` 后刷新，会因保存的 run seed 与替换关卡不一致触发“本局地图版本不一致”，这是测试注入导致的无效场景；按正常流程 `fastDescendForTest(1)` 后刷新可正常恢复。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-10-paused.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-11-failed.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile844-390x844-11-failed.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/desktop900-1440x900-11-failed.png`

### 5. 屏外箭头身份与方向：通过

#### 5.1 身份标签

| 目标 | tag | 示例文本 |
| --- | --- | --- |
| 终端 A | `A` | `A · 60m` |
| 终端 B | `B` | `B · 57m` |
| 稳压节点 C | `C` | `C · 42m` |
| 安检接入点 | `接入` | `接入 · 64m` |
| 断电后闸门 | `闸门` | `闸门 · 45m` |

A/B 在屏外时文字标签与箭头方向均不同，可分辨。

#### 5.2 方向与避让

390×600 四方向扫掠（目标 A/B/C，玩家在目标 400–420px 外）：

| 方位 | 目标屏幕点 | 箭头位置 | 同侧 | 与标签/图标重叠 |
| --- | --- | --- | --- | --- |
| 目标在上 | (195, 99) | (195, 231) | 是 | 0 |
| 目标在下 | (195, 534) | (195, 356) | 是 | 0 |
| 目标在右 | (413, 317) | (328, 306) | 是 | 0 |
| 目标在左 | (-23, 317) | (62, 306) | 是 | 0 |

箭头避让会把箭头沿目标方向向内收（如 B 情况收至 (161,291)），但始终位于目标同侧，未压住任何点位标签/图标。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-06-arrow-A.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-07-arrow-B.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/zoom-arrow-a.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/zoom-arrow-c.png`

**P3 观察**：390×600 下 A/B 点位若正好落在底部摇杆/EMP 控制带（图标 rect y≈557–584），图标仍被整块剔除（`iconDrawn=false, scale=0.55`），只保留标签和箭头；这与“图标缩而不删”的目标只部分一致。当前被接近的 78px 点位不受影响。验收口径：当前目标图标在可视游玩区内必须 `iconDrawn=true`；非当前点至少保留标签/序号。

### 6. 无限画布回归：通过

三视口 `fastDescendForTest(3)` 后稳态：

| 视口 | 深度 | 状态 | chunks | sectorCache | chunkBuilds | queue | 控制台错误 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 390×600 | 4 | playing | 6 | 4 | 16 | 0 | 0 |
| 390×844 | 4 | playing | 6 | 4 | 16 | 0 | 0 |
| 1440×900 | 4 | playing | 6 | 4 | 16 | 0 | 0 |

持续下行 4s（自动向南）：

| 视口 | 位移 | 帧率 last | 帧率 min | worstFrame | chunks |
| --- | --- | --- | --- | --- | --- |
| 390×600 | +810.5px | 60.008 | 59.988 | 16.8ms | 6 |
| 390×844 | +805.9px | 60.008 | 60.000 | 16.8ms | 6 |
| 1440×900 | +711.1px | 59.996 | 59.996 | 16.8ms | 6 |

- 连续跨 3 段无卡死/空洞，`status=playing`，目标自动切到新层接入点。
- 跳段后首次读取 fps 曾为 58.1（390×600）/56.0（桌面），1.2s 后稳定 59.99–60.01；属于跳段预热的瞬态，未影响持续帧率。
- 三视口控制台 `Runtime.exceptionThrown` / `Log.entryAdded(error)` / `console.error` 均为 **0**。

截图：
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-12-depth04-infinite.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile600-390x600-13-infinite-motion.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/mobile844-390x844-12-depth04-infinite.png`
- `/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/desktop900-1440x900-12-depth04-infinite.png`

---

## 三、缺陷清单（按严重度）

### P2-1 稳压序号压住当前目标标签（390×600）

- 页面：对局内 HUD + 地图点位标签
- 复现步骤：
  1. 进入深度 02，完成安检接入，稳压顺序 `A→C→B`；
  2. 从下方接近终端 A，停在 A 刚离开屏幕上方约 10–15m 处；
  3. 观察 A 的目标标签与序号徽标。
  4. 也可完成 A 后，从上方接近稳压节点 C，停在 C 刚离开屏幕下方处。
- 现象：序号徽标（1/2）被夹到 HUD 下沿，压住标签正文；`1/3 · 终端 A · 数据库` 的“A”被“1”盖住，`2/3 · 稳压节点 C` 的“稳”被“2”盖住；390×844/桌面不复现。
- 期望：徽标与标签正文不重叠；图标不在可视游玩区时徽标隐藏，或徽标参与标签避让。
- 证据：`390x600-seq-badge-overlap-above.png`、`390x600-seq-badge-overlap-below.png`、`zoom-seq-hud-target-above.png`；量化：标签 (133,169)-(257,196) vs 徽标 (196,167)-(210,182)，重叠为真。
- 验收口径：三视口、目标在屏内及上下左右刚离屏时，徽标与标签正文（pad=2）重叠必须为 0；重叠即不通过。

### P2-2 锁定态底部操作区无提示（口径待确认）

- 页面：对局内底部交互区
- 复现步骤：深度 02 未接入，走到终端 A 的 78px 内站定。
- 现象：`#btn-interact` 隐藏，`#control-hint` 因靠近点位被关闭，底部只剩摇杆/EMP；锁定原因只在 HUD 详情与 A 标签副标题。
- 期望（若按“底部至少保留一种提示”严格口径）：底部保留锁定文案，例如按钮显示“锁定 · 请先完成安检接入”。
- 证据：`mobile600-390x600-04-depth02-unaccessed-nearA.png`、`mobile600-lockedB-long-hud.png`；量化：三视口 `interact.visible=false, hint=false`，`near.reason=请先完成安检接入`。
- 验收口径：读条态必须有“文案+进度条”；锁定态是否必须保留底部文案需产品确认。确认需要则在 390×600/844/桌面均需可见。

### P3-1 当前目标图标在底部控制带被整块剔除

- 页面：对局内点位图标
- 复现步骤：390×600，深度 02 已完成接入，玩家站在接入点附近，让终端 A/B 落到屏幕底部摇杆/EMP 区域。
- 现象：A/B 的 `iconDrawn=false`（scale 已缩到 0.55 仍被 `blocked` 整块跳过），只剩标签；当前目标 A 在部分站位下也会这样（如 `06-arrow-A.png` 中 A 为当前目标，图标 rect (363,557)-(389,584) 被摇杆区剔除）。
- 期望：按“图标缩而不删”，当前目标图标应始终保留；非当前点至少保留标签或独立小标记。
- 证据：`mobile600-390x600-06-arrow-A.png`、`mobile600-390x600-03-access-done.png`；量化：A/B `iconDrawn=false, scale=0.55`。
- 验收口径：当前目标 `iconDrawn` 在可视游玩区内必须为 true；非当前点若必须避让控制区，需保留可辨认的替代标记。

### P3-2 当前总电源图标/贴片仍为紫色，与“当前目标”琥珀色不一致

- 页面：对局内总电源点位
- 复现步骤：深度 01 完成接入与两个终端，站到总电源 78px 内读条。
- 现象：电源卡片、地面贴片、进度环为紫色；标签与目标外圈为琥珀色。当前目标的主色不统一。
- 期望：当前目标的主高亮使用琥珀色；电源紫色可作为非当前态或次级装饰。
- 证据：`zoom-station-power-55.png`。
- 验收口径：当前目标点位卡片/贴片/环的主色必须与 HUD/箭头同源（琥珀）；如产品确认“电源永远紫色”，需在验收口径中明确豁免。

### P3-3 离屏目标标签被夹到 HUD 下沿、与图标分离

- 页面：对局内点位标签
- 复现步骤：390×600 带稳压序号，当前目标在屏幕上方刚离屏。
- 现象：标签 top=169.25（HUD 下沿 +4），图标在屏外（rect top=34），标签单独悬在 HUD 下方，靠箭头指示方向。
- 期望：可读性优先的兜底可以接受；若要求标签始终跟图标绑定，应改为“图标离屏时只保留箭头，不画悬空标签”。
- 证据：`zoom-seq-hud-target-above.png`。
- 验收口径：标签必须完整落在 [hudBottom+4, playBottom] 内，且不得与 HUD/控制区/徽标重叠；是否允许脱离图标需产品确认。

---

## 四、测试方法与限制

- 布局类用例用 `window.__blackout` 的 `generateWorld('accept-dev26')`、`teleportForTest`、`step`、`completeForTest` 固定状态；守卫置 offline，避免随机追捕影响点位排版。
- 点位标签/图标/箭头矩形直接读取 `renderer.terminalLabels`、`renderer.terminalIcons`、`renderer.arrowLayout`，重叠判定使用 pad=2/3/4 的矩形相交。
- 骨架逻辑用 Node 直接 require `js/rules.js`、`js/generator.js`，与 dev25 worktree 逐状态对比。
- 未覆盖：真实手指摇杆手势、音频、长时间连续游玩；本轮聚焦目标提示与回归路径。
- 截图与报告目录：`/workspace/blackout-dawn-vzodtojl/acceptance-evidence/dev26-objective-clarity/`
