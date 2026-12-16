# 点位提示一致性诊断 · dev25（main 60ae90d）

**结论：引导链路整体可用，但未达到“提示一致、不会走错点”的验收线。**
共发现 **1 个高严重度、4 个中严重度、3 个低严重度 + 1 个观察项**；核心问题是深度 ≥02 未接入时终端 A 被标成“当前目标”，以及 390×600 短视口在进入交互半径后目标图标/标签整块消失。未修改任何游戏代码，未提交。

---

## 1. 环境与口径

| 项 | 值 |
|---|---|
| 仓库 / 提交 | xcsweb/blackout-dawn，`60ae90d`（工作分支 `trae/agent-9fac646a71488d29`） |
| 资源版本 | dev25（`C.storage = blackout-protocol-v1`） |
| 固定种子 | `run-loyw3v28-f4bipx4`（覆写 `Date.now/Math.random` 后 `start()`） |
| 视口 | 390×600；390×844；1280×900（游戏画布 `W=min(vw,520)`，桌面实际舞台 520×900，截图左右为留白） |
| 运行方式 | 本地 `python3 -m http.server`；Chrome headless + CDP；冻结 rAF 后手动 `step/draw`，保证截图时刻可控 |
| 实测缩放 | 基础 0.518（390 宽）/0.691（520 宽）；靠近守卫时威胁取景会降到 0.48（采样中大量出现） |
| 守卫/音频 | 守卫保留、未主动关闭；音乐/音效关闭；三视口 0 条 console error |
| 未覆盖 | 触屏真实手势、死亡/复活、刷新恢复存档（不属于本次点位提示范围） |

**可复现脚本与原始采样（绝对路径）**

- `/workspace/blackout-dawn-t9ab9xd7/audit/node-clarity-dev25/logic-probe.cjs` → `logic-report.json`
- `/workspace/blackout-dawn-t9ab9xd7/audit/node-clarity-dev25/capture.mjs` → `shots-*.json`、`sweep-*.json`、`overlaps.json`、84 张截图
- `/workspace/blackout-dawn-t9ab9xd7/audit/node-clarity-dev25/summarize.cjs` → `summary.json`
- 截图目录：`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/`

复跑命令：

```bash
node audit/node-clarity-dev25/logic-probe.cjs
node audit/node-clarity-dev25/capture.mjs
node audit/node-clarity-dev25/summarize.cjs
```

---

## 2. 覆盖路径

| 路径 | 实测内容 |
|---|---|
| 安检接入点 | 出生首见、130px 外、78px 边界、60px 读条、完成、深度02 未接入灰色✓、跨段后的新接入点 |
| 终端 A/B | 首见、读条、完成、A/B 同屏、A 完成后指向 B、未接入直接走 A、深度02 顺序锁定 |
| 稳压节点 C | 作为当前目标、读条、完成、错序锁定 |
| AI 总电源 | 首见、读条、断电完成、深度02 读条 |
| 闸门（旧称连接井） | 断电前关闭提示、断电后开启、“继续向南 · 深度 02/03”、断电后箭头、跨闸门进入下一深度 |

> dev25 里没有“连接井/维护井”实体；断电后向下的落点是 **安全闸门**（门体 + “安全通道开启 / 继续向南 · 深度 NN”）。本次按闸门验收。

---

## 3. 第一次遇到每类点位：画面线索

| 点位 | 图标/形状 | 文字 | 屏幕外箭头+距离 | 目标卡 | 地面高亮 | 首见问题 |
|---|---|---|---|---|---|---|
| 安检接入点 | 方形舱 + 44px 圆环；符号 **✓** | “安检接入点” | 有，黄色 42m | “前往安检接入点 / 站定后自动接入…” | 青色光池 | 未完成就显示✓；390×600 出生点图标/标签被整块剔除，只剩箭头 |
| 终端 A/B | ⌁ 图标；深度01 两个都是琥珀色 | “终端 A · 数据库”等 | 有（目标距离 60/80m 等） | “启动终端 A / 站定自动破解，任意顺序” | 青色光池 | 深度02 未接入时 A 被标“当前目标”，但实际锁定 |
| 稳压节点 C | ϟ 图标，仅深度≥2 出现 | “2/3 · 稳压节点 C · 数据库” | 有 | “2/3 · 稳压节点 C / 按 1→2→3 顺序站定稳压…” | 琥珀光池 | 深度02 未接入时同样灰色，只有 A 被错标为当前 |
| AI 总电源 | ⏻ 红色图标 + 105/150px 警戒环 | “AI 总电源”；“权限已解除/需要完成稳压顺序” | 有 | “关闭区域电源 / 进入核心并站定…” | 红色脉冲光池 | 无 |
| 安全闸门 | 门体，无节点图标 | 关：“安全闸门 / 关闭区域电源后开启”；开：“安全通道开启 / 继续向南 · 深度 NN” | 无（只有 HUD 向下箭头） | 断电后“向下深入” | 开启后绿色安全光 | 正常；断电后箭头的 target 仍指向已完成的总电源（见 P2-03） |

**“站到这里”是否清楚？**
- 站到图标附近确实会触发；四类点位交互半径统一 78px，不需要靠猜。
- 但 78px 触发半径没有对应的地面圈：画出来的圆环固定 44px，触发半径是圆环的 **1.77 倍**，玩家会“还没走到圈里就开始读条”。
- 没有任何“可交互”预提示；按钮/读条只在 78px 内出现（这是设计选择，不算缺陷）。
- 390×600 在 **78px 边界**反而会把接入点/A/B/电源图标和标签整块剔除，只剩箭头和读条；C 在 78/60/30px 都不显示，站到 0px 才回来（P2-02）。

---

## 4. 交互反馈一致性

| 项 | 安检接入点 | 终端 A/B | 稳压节点 C | AI 总电源 |
|---|---|---|---|---|
| 触发半径 | 78 | 78 | 78 | 78 |
| 可见圆环 | 44 | 44 | 44 | 44 |
| 读条时长 | 1.4s | 2.2s | 2.6s | 4.0s |
| 读条组件 | 同一按钮+进度条 | 同 | 同 | 同 |
| 提示动词 | 正在接入安检 | 正在破解终端 / 正在稳压节点 A | 正在稳压节点 C | 正在关闭电源 |
| 副提示 | 移动/离开重置 | 移动/离开重置；深度02 变为“噪声可能吸引守卫” | “噪声可能吸引守卫” | 深度02 也显示“噪声可能吸引守卫”（不产生噪声） |
| 完成反馈 | 音效+粒子+加分+toast | 同 | 同 | 同 |
| 完成后图标 | **整块消失**（连标签一起） | 保留 ✓，绿色，“· 已稳压” | 保留 ✓，绿色，“· 已稳压” | 保留 ✓，绿色，“AI 总电源 · 已关闭” |
| 离开重置 | 已验证：progress 归零、交互 id 清空 | 同 | 同 | 同 |

**半径一致性结论：** 四种点位完全一致（77.5px 命中，78.5px 不命中，见 `logic-report.json`）。
**反馈一致性结论：** 读条机制一致；**完成态不一致**（接入消失，其它保留），且终端/C 共用“已稳压”文案（P2-04、P3-06）。

---

## 5. 三视口实测差异

| 场景 | 390×600 | 390×844 | 桌面 1280×900（舞台 520） |
|---|---|---|---|
| 出生首见接入点 | 图标/标签被底部 120px 规则剔除，只有箭头 42m | 图标+✓+标签可见；42m 与图标上缘相贴 | 图标+✓+标签可见，箭头在图标上方，基本不压 |
| 78px 刚进入交互 | 接入点/A/B/电源图标+标签整块消失；只剩箭头 8m+读条 | 图标、标签、读条同时可见 | 同 844 |
| 深度02 C 读条 | 78→30px 无图标/标签，0px 才恢复 | 全距离可见 | 全距离可见 |
| 深度02 总电源读条 | 60px 无图标/标签 | 可见 | 可见 |
| 读条时箭头 | 箭头重新出现并压住“安检接入点/终端A/AI总电源”标签 | 无箭头（目标在屏内） | 无箭头 |
| 多点同屏 A/B | 基础缩放 0.48 时两标签都在，图标贴边；箭头指向 B 时 40m 紧贴 B 标签 | 同 | 视野更宽，A/B 可同屏，箭头不贴边 |
| 深度02 未接入矛盾 | 可见（A 琥珀“当前目标”，接入点灰✓） | 可见 | 可见 |
| 桌面错序箭头 | — | — | 指向 A 的 70m 箭头压住 A 标签，文字不可读 |

采样中的实际缩放多为 0.48（威胁取景）。基础 0.518 下可视世界宽 753px，A/B 间距 792px，**不能同屏**；只有降到 0.48（可视 813px）才能勉强同屏，此时两个图标都贴边裁切。

---

## 6. 问题清单

### P1-01（高）深度02 起，未接入时终端 A 被标成“当前目标”，接入点却是灰色 ✓

- **页面/场景**：主游戏界面，深度 ≥02 起始段（安检接入点与终端 A 之间）。
- **复现步骤**：
  1. 完成深度01，穿过开启的闸门进入深度02；
  2. 不完成安检接入，向下走到接入点与终端 A 之间；
  3. 再走到 A 的 78px 范围内。
- **现象**：
  - HUD 目标卡和箭头都指向“前往安检接入点”；
  - 世界里接入点是**灰色 ✓**、无副标题；终端 A 是**琥珀色**，标题“1/3 · 终端 A · 数据库”，副标题“**当前目标** · 稳压会发出噪声”；B/C 灰色“顺序锁定”；
  - 走到 A 后，HUD/toast 变成“请先完成安检接入”，但 A 仍显示“当前目标”。
- **期望**：未接入时唯一当前目标是接入点（琥珀高亮）；A/B/C 显示“需先完成安检接入”或灰色，不出现“当前目标”；接入点不得使用 ✓。
- **原因定位**：`current` 只看 `sequence.index`，没有把 `state.access` 纳入；接入点不在顺序表里，所以被归为灰色。[render.js](file:///workspace/blackout-dawn-t9ab9xd7/js/render.js#L671-L673)、[RCurrent](file:///workspace/blackout-dawn-t9ab9xd7/js/render.js#L920-L929)、[规则锁定](file:///workspace/blackout-dawn-t9ab9xd7/js/rules.js#L572)。
- **截图证据（绝对路径，点击预览）**：
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-15-depth2-access-vs-A.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-15-depth2-access-vs-A.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-15-depth2-access-vs-A.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-15-depth2-access-vs-A.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/desktop-1280x900-15-depth2-access-vs-A.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/desktop-1280x900-15-depth2-access-vs-A.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-15b-depth2-A-before-access.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-15b-depth2-A-before-access.png)（走到 A 后的锁定反馈）
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-15b-depth2-A-before-access.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-15b-depth2-A-before-access.png)
- **验收口径**：
  1. 三视口进入深度02、未接入时，HUD/箭头/世界标签三处目标必须都是接入点；
  2. A/B/C 不得出现“当前目标”副标题或琥珀高亮，副标题应为“需先完成安检接入/顺序锁定”；
  3. 走近 A 时 HUD/toast 出现“请先完成安检接入”，同时 A 不得仍被标为当前目标；
  4. 接入点未完成时不得显示 ✓，完成后才允许进入完成态。

---

### P2-02（中）390×600：进入交互半径后目标图标+标签整块消失

- **页面/场景**：390×600；深度01 接入点 78px 边界；深度02 稳压 C / AI 总电源读条。
- **复现步骤**：
  1. 390×600 视口，走到接入点 78px（刚好进范围）；再走到 60px；
  2. 或进入深度02，完成 A，走到 C 的 78/60/30px；
  3. 或深度02 走到总电源 60px 开始读条。
- **现象**：
  - 78px 时接入点图标和“安检接入点”标签全部消失，画面只剩黄色箭头 8m 和右侧读条；60px 时图标/标签又回来；
  - 深度02 的 C 在 78/60/30px 全部不显示，站到 0px 才恢复；总电源在 60px 读条时也不显示；
  - 同位置 390×844 和桌面四类点位全程保留图标+标签。
- **期望**：交互按钮出现不得把正在交互的目标从画面剔除；78→0px 全程可见，且不闪烁。
- **原因定位**：`drawTerminals` 只要图标矩形碰到操作区（交互按钮所在 `controlBounds`，外扩 8px）就 `continue`。深度01 的 78px 边界帧里，接入点图标下缘（约 368px）刚好碰到按钮上缘扣除 8px 后的 361px；深度02 的 HUD 序列轨再把 `focusY` 抬高，目标图标整体下移，C/总电源在 30–60px 也持续落入该区域。[render.js](file:///workspace/blackout-dawn-t9ab9xd7/js/render.js#L663-L670)。
- **截图证据**：
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-03b-range-edge-78.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-03b-range-edge-78.png)（78px，节点全消失）
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-03b-range-edge-78.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-03b-range-edge-78.png)（同距离正常）
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-18-depth2-C-progress.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-18-depth2-C-progress.png)（C 读条中消失）
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-21-depth2-power-progress.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-21-depth2-power-progress.png)（总电源读条中消失）
  - 扫描原始数据：`/workspace/blackout-dawn-t9ab9xd7/audit/node-clarity-dev25/sweep-390x600.json`（access `noLabelInRange=[78]`；c `[78,60,30]`；0 恢复）
- **验收口径**：
  1. 390×600 从 78px 到 0px，目标图标和标题全程存在；
  2. 交互按钮出现/隐藏不得造成任何一帧目标消失；
  3. 深度02 的 C、总电源与深度01 的接入点表现一致；三视口一致。

---

### P2-03（中）断电后目标箭头仍指向已完成的 AI 总电源，距离少 41m

- **页面/场景**：主游戏界面，AI 总电源断电后、南侧闸门之前。
- **复现步骤**：完成断电 → 回到段首（约 y=300）或任何让总电源离开屏幕的位置 → 看黄色目标箭头。
- **现象**：
  - HUD 写“向下深入”，闸门写“继续向南 · 深度 02”；
  - 箭头 target 仍是已完成的总电源，显示 **167m**；到闸门实际 **208m**，差 41m；
  - 世界层的目标优先级/高亮也仍落在总电源，而不是闸门；靠近闸门后箭头消失，只剩闸门文字。
- **期望**：断电后箭头指向闸门（`gate.centerX, exitY+60`），距离与闸门一致；HUD、箭头、闸门文字同一目标。
- **原因定位**：render 的 `RCurrent` 没有 `powerOff/descend` 分支，电力完成后仍 `list.find(kind==='power')`；而 `rules.currentObjective` 已返回 `descend`。[render.js](file:///workspace/blackout-dawn-t9ab9xd7/js/render.js#L920-L929)。
- **截图证据**：
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-13-after-power-arrow.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-13-after-power-arrow.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-13-after-power-arrow.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-13-after-power-arrow.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/desktop-1280x900-13-after-power-arrow.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/desktop-1280x900-13-after-power-arrow.png)
  - 对照：[`390x600-11-power-done-gate.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-11-power-done-gate.png)（闸门文字本身正确）
  - 逻辑记录：`/workspace/blackout-dawn-t9ab9xd7/audit/node-clarity-dev25/logic-report.json`（`powerOff` 行 HUD `descend` / arrow `power` MISMATCH）
- **验收口径**：
  1. 断电后 `arrow target id` 必须为 `descend`，坐标等于闸门出口；
  2. 箭头距离与闸门距离一致（390×600 在 y≈300 时应为 208m，而不是 167m）；
  3. 三视口及深度02 重复一致；闸门进入视野后箭头隐藏逻辑不受影响。

---

### P2-04（中）完成态不统一：接入未完成是 ✓、完成后消失；终端/C 保留 ✓ 且写“已稳压”

- **页面/场景**：四类点位完成前后。
- **复现步骤**：分别观察接入点未完成/完成；完成终端 A、C、总电源后对比图标和标签。
- **现象**：
  - 接入点未完成就显示 **✓**（深度01 琥珀、深度02 灰色）；完成后图标和标签**整块消失**，没有任何“已完成”痕迹；
  - 终端 A/B、C 完成后保留 ✓ + “· 已稳压”，总电源完成后 ✓ + “· 已关闭”；
  - 终端 A/B 是数据终端，却复用“已稳压”文案。
- **期望**：未完成不使用 ✓；四类完成后有统一、可追踪的完成态（保留 ✓/灰化/统一消失三选一并写进 UI 规范）；终端用“已破解/已上线”，C 用“已稳压”，总电源用“已断电”。
- **截图证据**：
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-02-access-130.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-02-access-130.png)（未完成 ✓）
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-04-access-done.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-04-access-done.png)（完成后消失）
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-07-terminalA-done-arrowB.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-07-terminalA-done-arrowB.png)（终端“已稳压”）
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-19-depth2-C-done.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-19-depth2-C-done.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-11-power-done-gate.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-11-power-done-gate.png)
- **验收口径**：
  1. 未完成接入点不得出现 ✓；
  2. 四类点位完成后都有稳定的完成态，且重访时能识别“已完成”；
  3. 终端/C/电源的完成文案分别是“已破解/已上线”“已稳压”“已关闭/已断电”，不得混用。

---

### P2-05（中）读条时箭头+距离压住目标标签（390×600）；桌面错序箭头压住 A 标签

- **页面/场景**：390×600 读条态；桌面深度02 未完成 A 时靠近 C。
- **复现步骤**：
  1. 390×600，站到接入点 60px 开始读条；或站到 A、总电源 60px 读条；
  2. 桌面 1280×900，深度02 未完成 A，靠近 C（顺序锁定态）。
- **现象**：
  - 390×600 读条时交互按钮把箭头上边界从底部 386 收到 299，目标落到箭头带之外，黄色箭头重新出现；`6m/8m` 直接叠在“安检接入点”“终端 A”“AI 总电源”标题上，文字不可读；
  - 桌面错序时，指向 A 的箭头和 `70m` 叠在 A 的标签上（“1/3 · 终端 A · 数据库 / 当前目标…”被压住）。
- **期望**：箭头和距离文字避开所有节点标签；交互中可隐藏箭头，或把标签/箭头做互斥布局。
- **截图证据**：
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-03-access-60-progress.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-03-access-60-progress.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-06-terminalA-progress.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-06-terminalA-progress.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-10-power-progress.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-10-power-progress.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/desktop-1280x900-16-depth2-wrong-C.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/desktop-1280x900-16-depth2-wrong-C.png)
  - 自动检测：`/workspace/blackout-dawn-t9ab9xd7/audit/node-clarity-dev25/overlaps.json`（390×600 4 处 arrow×label；桌面 1 处）
- **验收口径**：
  1. 读条态和顺序锁定态下，箭头矩形与任何节点标签矩形不得相交；
  2. 390×600、390×844、桌面三视口逐一截图复核；
  3. 交互按钮出现不得改变箭头指向目标的语义（不得因按钮出现而重新画箭头）。

---

### P3-06（低）文案不统一/错误

- **页面/场景**：终端完成、深度02 总电源读条、接入点世界标签。
- **现象**：
  - 终端 A/B 完成写“· 已稳压”（数据终端不是稳压节点）；
  - 深度02 总电源读条副提示写“噪声可能吸引守卫”，但断电不产生噪声（只有 C/顺序终端 `emitNoise`）；
  - 接入点目标卡写“站定后自动接入”，世界标签只有“安检接入点”，没有“站定/范围”提示。
- **期望**：统一动词：接入=接入、终端=破解/上线、C=稳压、电源=关闭/断电；只有会产生噪声的节点提示噪声；“站定”提示在三类可交互点位的世界标签或目标卡中一致出现。
- **证据**：
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-07-terminalA-done-arrowB.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-07-terminalA-done-arrowB.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-21-depth2-power-progress.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-21-depth2-power-progress.png)（“噪声可能吸引守卫”）
  - 代码：[app.js 352](file:///workspace/blackout-dawn-t9ab9xd7/js/app.js#L352)、[render.js 686](file:///workspace/blackout-dawn-t9ab9xd7/js/render.js#L686)
- **验收口径**：四类点位完成文案按类型区分；电源读条不再出现噪声提示；三类可交互点位都有“站定/离开重置”的一致说明。

---

### P3-07（低）首屏线索三视口不一致：600 只有箭头，844 的 42m 与图标上缘相贴

- **页面/场景**：新开深度01，出生点。
- **现象**：
  - 390×600：接入点图标/标签被底部 120px 规则整块剔除，画面只有黄色 42m 箭头；
  - 390×844：图标+✓+“安检接入点”可见，但 42m 距离文字与图标上缘相贴（图标中心 614.7px，文字基线 601px）；
  - 桌面：图标+标签+箭头分层清楚。
- **期望**：三视口首屏至少能看到目标图标或标签；箭头不得覆盖图标；底部剔除阈值不应让首屏目标完全不可见。
- **证据**：
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-01-spawn-access.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-01-spawn-access.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-01-spawn-access.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x844-01-spawn-access.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/desktop-1280x900-01-spawn-access.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/desktop-1280x900-01-spawn-access.png)
- **验收口径**：三视口首屏截图都能看到接入点图标或“安检接入点”标签；箭头/距离与图标无重叠；39x600 至少保留标签或图标之一。

---

### P3-08（低）多点同屏/缩放边缘：A/B 不能稳定同屏，390 宽箭头贴 B 标签

- **页面/场景**：终端 A/B 同屏、指向 B 的箭头。
- **现象**：
  - A/B 间距 792 世界px；基础缩放 0.518 可视世界宽 753px，**不能同屏**；只有威胁缩放 0.48 可视 813px 才能同屏，此时两个图标都贴边裁切；
  - 390×600 在 A 完成后、玩家位于 A/B 中点时，指向 B 的箭头 `40m` 紧贴右边缘的 B 标签；
  - 两个标签本身没有互相覆盖（无 label-label overlap）。
- **期望**：在可达缩放范围内，多目标图标/标签完整可读；或保持单目标引导，在 HUD 明确给出另一终端方向/距离。
- **证据**：
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-07b-both-terminals.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-07b-both-terminals.png)
  - [`/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-15-depth2-access-vs-A.png`](computer:///workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-15-depth2-access-vs-A.png)
  - 数据：`/workspace/blackout-dawn-t9ab9xd7/audit/node-clarity-dev25/logic-report.json`（`terminalGapWorld=792`，可视宽 753/813）
- **验收口径**：390 宽下 A/B 同屏时两个图标和标签都不被裁切、箭头/距离不贴字；否则 HUD 必须提供另一终端的方位提示。

---

### 观察项（不单独判缺陷）

- 触发半径 78 与可见圆环 44 不一致（1.77×）；站到图标上能触发，但“圈”不是真实交互区。建议要么把圆环画到 78，要么在目标卡/标签标注“站定范围”。
- 接入点与附近掩体同屏时，本 seed 未出现标签碰撞（`390x600-02b-access-cover.png`）；A/B 标签在 `07b`/`15` 中未互相覆盖。
- 闸门关闭/开启文案、深度编号、断电后“向下深入”目标卡均正确；跨闸门后新接入点箭头 69m 正确（`14-depth2-entry.png`）。
- 深度02 错序靠近 C 时，HUD/序列轨/toast 的锁定提示一致（`16-depth2-wrong-C.png`）。
- 三视口 0 条 console error。

---

## 7. 主要证据索引（绝对路径）

| 用途 | 截图 |
|---|---|
| 首屏 600 / 844 / 桌面 | `/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/390x600-01-spawn-access.png`；`.../390x844-01-spawn-access.png`；`.../desktop-1280x900-01-spawn-access.png` |
| 78px 边界节点消失（600/844） | `.../390x600-03b-range-edge-78.png`；`.../390x844-03b-range-edge-78.png` |
| 接入完成图标消失 | `.../390x600-04-access-done.png` |
| 终端“已稳压”+箭头 B | `.../390x600-07-terminalA-done-arrowB.png` |
| A/B 同屏 | `.../390x600-07b-both-terminals.png` |
| 断电后箭头 167m | `.../390x600-13-after-power-arrow.png` |
| 深度02 矛盾 | `.../390x600-15-depth2-access-vs-A.png`；`.../390x600-15b-depth2-A-before-access.png` |
| 错序 C 锁定 | `.../390x600-16-depth2-wrong-C.png` |
| C 读条节点消失 | `.../390x600-18-depth2-C-progress.png` |
| 总电源读条节点消失/噪声文案 | `.../390x600-21-depth2-power-progress.png` |
| 闸门关闭/开启 | `.../390x600-10b-gate-closed.png`；`.../390x600-11-power-done-gate.png`；`.../390x600-22-depth2-gate-open.png` |
| 桌面箭头压 A 标签 | `.../desktop-1280x900-16-depth2-wrong-C.png` |

> 以上路径的公共前缀为 `/workspace/blackout-dawn-t9ab9xd7/acceptance-evidence-node-clarity/`。

---

## 8. 复验建议（按优先级）

1. 先修 P1-01：`current` 加 `state.access` 门控，接入点未完成时强制为当前目标；接入点图标改为非 ✓。
2. 再修 P2-02：`drawTerminals` 的 icon 剔除不要在交互按钮出现时生效，或把节点标签/图标移到控件外侧；390×600 深度02 必须复测 C/电源/接入点。
3. 修 P2-03：`RCurrent` 增加 `state.powerOff → descend(gate.centerX, exitY+60)`。
4. 修 P2-04/P2-05：统一完成态与箭头/标签避让；390×600 读条态、桌面错序态各截一张回归图。
5. 最后处理 P3 文案与首屏/多目标边缘；每项用对应截图做前后对比。
