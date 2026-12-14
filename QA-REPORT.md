# 《断电行动：人类黎明》体验与问题排查报告

- 版本：`dev16`，仓库提交 `1b1fb3d`
- 测试日期：2026-12-14
- 测试环境：Chrome 157 无头浏览器 + CDP；Node 22；静态服务器 `python3 -m http.server 8123`
- 视口：390×844（竖屏手机）、1280×720（Poki/桌面 16:9）、844×390（横屏手机）
- 方法：24 个种子 × 第 1–15 段做数值/规则复算；浏览器内实际走位、自动读条、失败、刷新、后台切换、触控；深度段使用游戏自带的 `window.__blackout` 测试入口快速构造状态。未修改任何游戏代码。

## 结论摘要

核心规则链路是通的：掩体三色、终端/电源自动读条、稳压错序锁定、连续下潜、后台自动暂停、刷新恢复、移动端摇杆与 EMP 都能工作。

但品类调研列出的产品级风险基本全部复现，且比描述更严重：

1. **失败即整局归零**，`retry` 在真实流程中永远返回 false，刷新后也没有“继续”。
2. **新开局的段间结算完全不可见**：时间/无痕奖励只在内存里加了一次分，没有任何 UI 展示；`round-clear` 只在 classic/旧存档路径可达，`win-screen` 在任何路径都从未显示。
3. **内容在第 5 段后停滞**：第 5 段是最后一个新机制，第 7 段守卫数量到顶，第 11 段速度到顶，第 11–15 段数值完全一样。
4. **视野明显超出屏幕**：390 宽手机上，守卫可以在屏幕外 85 px 处发现玩家；1280×720 下也在屏幕外 20 px；横屏时纵向可超出约 138 px。
5. **par 形同虚设**：复测最优通关约 37.5–50.2 秒/段，par 为 115–171 秒，且没有 par 展示、没有超时惩罚，时间奖励几乎必拿。
6. **单段静止读条 12.4 秒**，且稳压噪声会把守卫引到读条点；第 2 段节点 C 的实测中，读条被追捕打断。
7. **首层 5 个守卫压主路**：按住 S 直走，Node 模拟 4.3 秒、浏览器实测 7.0 秒即失败，连安检点都没到。
8. **竖屏布局与 16:9 不兼容**：1280×720 下游戏只有 520 px 宽（左右各 380 px 黑边）；844×390 横屏下菜单“操作与任务说明”按钮被裁掉 11 px，可用游戏带只剩约 125 px。
9. 另有新发现：**警戒满会在 3–4 秒内直接结束整局，生命值形同虚设**；失败结算文案与隐藏按钮不一致；锁定原因在目标卡里重复显示；菜单“轮”与 HUD“深度”语义混用。

## 调研结论逐条核对

| 调研结论 | 本次结果 | 说明 |
|---|---|---|
| 单段最优 45.3–46.8 秒 | **基本成立** | 复测 37.5–50.2 秒；第 1 段固定图更快，深度段约 45 秒。 |
| par = 115 秒 + 每段 4 秒 | **成立** | `115 + 4×(floor-1)`，第 15 段 171 秒。 |
| 守卫 5 增至 6–8 | **成立但有波动** | 第 2 段仍为 5；第 7 段上限到 8，平均 7.08；第 15 段仍有 1/24 种子只有 5 个。 |
| 巡逻速度第 11 段封顶 124.2 | **部分不准确** | 封顶的是 1.35 倍率；绝对速度 116.1–140.4，124.2 只对应基础 92 的守卫。 |
| 追击速度全程 158 | **成立** | 追击速度不随段数增长。 |
| 第 5 段后基本没有新机制 | **成立** | 第 5 段猎手争夺芯片是最后一个新机制；第 7 段数量、第 11 段速度到顶。 |
| P0 失败即归零，retry 永远 false | **成立** | 实际流程无可用的 retry；刷新后 run=null。 |
| P0 结算不可见，round-clear 是死代码 | **基本成立，需修正** | 新开局 continuous 下不可见；classic/旧存档仍能显示 round-clear；`win-screen` 才是全路径死代码。 |
| P0 内容停在第 5 段 | **成立** | 第 6–15 段只有数量/速度，11–15 段数值完全一致。 |
| P1 视野超出屏幕 | **成立且更严重** | 390 宽屏外 85 px、1280×720 屏外 20 px、横屏纵向约 138 px。 |
| P1 par 无效 | **成立** | 最优时间仅为 par 的 32–44%，无 par 展示、无超时惩罚。 |
| P1 单段静止读条 12.4 秒 | **成立** | 精确为 1.4+2.2+2.2+2.6+4.0=12.4 秒；第 1 段 9.8 秒。 |
| P1 缺少跨局目标 | **成立** | 只展示最高分/最多轮/最高连击；ghostRounds/fastest/deepest 未展示。 |
| P2 首层 5 守卫压主路，直走 8 秒被追捕 | **成立且更早** | Node 4.3 秒、浏览器 7.0 秒失败，未到达安检点。 |
| P2 竖屏不兼容 Poki 16:9 | **成立** | 1280×720 下舞台仅 520×720；横屏菜单裁切、可用带 125 px。 |
| P2 文案与隐藏按钮不一致 | **成立** | 隐藏“从检查点继续”、不可达的 round-clear/win 文案、轮/深度混用。 |

---

## 问题清单（按严重程度）

| ID | 级别 | 问题 | 场景 | 类型 |
|---|---|---|---|---|
| P0-1 | P0 | 失败即整局归零，“从检查点继续”是死按钮 | 任意段死亡/警戒满/超时 | 产品风险 + 死代码 |
| P0-2 | P0 | 新开局段间结算完全不可见，时间/无痕奖励静默入账 | 每次断电进入下一段 | 产品缺陷 + 死代码 |
| P0-3 | P0 | 第 5 段后无新机制；胜利/救援结算不可达 | 第 5 段以后 | 内容风险 + 死代码 |
| P1-4 | P1 | 守卫视野超出屏幕，玩家会被屏幕外守卫发现 | 全场景，移动端最严重 | 玩法缺陷 |
| P1-5 | P1 | par 无效：par 远高于最优时间，无展示、无惩罚 | 每段结算 | 数值/目标缺陷 |
| P1-6 | P1 | 单段静止读条 12.4 秒，噪声把守卫引到读条点 | 第 2 段起 | 玩法风险 |
| P1-7 | P1 | 缺少跨局目标，跨局记录只展示 3 项 | 首页/结算 | 留存风险 |
| P1-8 | P1 | 警戒满 3–4 秒直接结束整局，生命值被绕过 | 被守卫看见后 | 玩法风险 |
| P2-9 | P2 | 首层 5 个守卫压主路，直走 4–7 秒失败 | 第 1 段开局 | 新手引导缺陷 |
| P2-10 | P2 | 竖屏不兼容 16:9；横屏菜单裁切、可用区过小 | 1280×720 / 844×390 | 平台适配缺陷 |
| P2-11 | P2 | 文案、隐藏按钮、轮/深度术语不一致 | 失败页/菜单/HUD | UI 一致性 |
| P3-12 | P3 | 段间生成同步阻塞约 90–123 ms（桌面），移动端有卡顿风险 | 走进南侧通道时 | 性能风险 |
| P3-13 | P3 | 首层固定布局重复，随机只覆盖掩体和芯片 | 每次新开局 | 内容多样性 |

---

## P0-1 失败即整局归零，“从检查点继续”是死按钮

**页面/场景**：任意段死亡、警戒满或超时 → “行动失败”页 → 刷新/返回首页。

**复现步骤**
1. 第 1 段按住 `S` 直走，约 7 秒后警戒满。
2. 失败页出现，观察按钮；刷新页面。
3. 控制台执行 `__blackout.retry()`；或直接调用 `BlackoutRules.retry`。

**现象**
- 失败页只有“再来一局 / 返回首页”，`#btn-retry` 始终带 `hidden`，文案“从检查点继续”永远不会出现。
- `app.js` 的 `retry()` 无条件 `return false`（[app.js:325](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L325)）。
- `rules.js` 的 `fail()` 一律把 `arcade.gameOver` 设为 true（[rules.js:538-545](file:///workspace/blackout-dawn-a1t0kgxq/js/rules.js#L538-L545)），所以即使直接调 `R.retry()`，也会因 `gameOver` 返回 false（[rules.js:319-323](file:///workspace/blackout-dawn-a1t0kgxq/js/rules.js#L319-L323)）。
- 失败时 `saveProgress()` 先写一次带 `gameOver` 的存档，随后 `settings.run=null`（[app.js:353-361](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L353-L361)）；刷新后菜单没有“继续行动”。
- 实测失败后 localStorage：`"run":null`；刷新后 `btn-continue` 仍为 `hidden`，`__blackout.retry()` 返回 `false`。
- 代价量级：按无障碍最优模拟，1–7 段累计 313.6 秒（约 5.2 分钟），实际潜行/等待只会更长；第 8 段死亡约丢 6 分钟整局进度。

**期望结果**：失败后允许从本段检查点重试，或至少明确保留本局分数/用时并给出“整局结束”的强提示；不应存在一个永远不会出现的“从检查点继续”按钮。

**验收方式**：失败后刷新，菜单应出现可用的继续入口；`R.retry()` 应能在非 gameOver 的失败态恢复；隐藏按钮要么启用要么从 DOM 移除。

**证据**
- 失败页截图：`qa-evidence/straightwalk-fail.png`
- 浏览器数据：`failUI.runSaved` 中 `run:null`，`appRetry:false`，刷新后 `continueHidden:true`
- 代码：`app.js:325`、`rules.js:319-323`、`rules.js:538-545`、`index.html:147`

---

## P0-2 新开局段间结算完全不可见，时间/无痕奖励静默入账

**页面/场景**：第 1 段关闭区域电源 → 走进南侧通道 → 第 2 段。

**复现步骤**
1. 新开局（`startNewRun` 强制 `continuous:true`）。
2. 完成安检、终端 A/B、关闭电源。
3. 观察 HUD、`#round-clear`、`state.arcade.summary`、localStorage。
4. 走进南侧通道，观察跨段后的 `summary` 和总分。

**现象**
- 断电瞬间 `settleRound()` 计算并加上了时间奖励和无痕奖励（[rules.js:227-238](file:///workspace/blackout-dawn-a1t0kgxq/js/rules.js#L227-L238)），HUD 总分从 725 直接跳到 4986，但屏幕上只出现一个 `+1200`（断电动作分），**没有任何时间/无痕奖励提示**。
- `round-clear` 只在非 continuous 的断电分支显示（[app.js:396-406](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L396-L406)）；新开局是 continuous（[app.js:132](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L132)），所以 `#round-clear` 始终隐藏（[app.js:389-395](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L389-L395)）。
- `runData()` 保存时把 `summary` 写成 `null`（[app.js:52](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L52)）；跨段时 `state.arcade.summary=null`（[app.js:309](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L309)）。刷新也看不到结算。
- 实测断电后：`summary={timeBonus:2061,ghostBonus:1000}`，但 `#round-clear` 为 `hidden`、HUD 仍显示；localStorage 中 `run.arcade.summary:null`；跨到第 2 段后内存 `summary:null`。
- classic/旧存档路径下 `round-clear` 能显示“时间 +2288 · 无痕 +1000”（截图 `qa-evidence/classic-round-clear.png`），说明 UI 存在，但新玩家永远走不到。

**期望结果**：断电时先展示本段时间、无痕奖励、倍率和总分变化，再允许进入下一段；至少在 HUD 上给出奖励明细和短暂停留。

**验收方式**：continuous 新开局断电后 `#round-clear` 应可见并显示两项奖励；`summary` 在展示前不得被清空；刷新后应能看到本段结算或至少保留结算记录。

**证据**
- 断电后无结算截图：`qa-evidence/poweroff-no-settlement.png`
- classic 结算对照：`qa-evidence/classic-round-clear.png`
- 浏览器数据：`afterPower.summary.timeBonus=2061`、`ghostBonus=1000`、`roundClearHidden=true`、`savedRun.arcade.summary=null`

---

## P0-3 第 5 段后无新机制；胜利/救援结算不可达

**页面/场景**：第 5 段以后；以及任何一次“关闭区域电源”的胜利节点。

**复现步骤**
1. 逐段生成第 1–15 段（24 个种子），统计守卫数量、速度、机制。
2. 检查代码中所有 `floor>=` 分支和 `mechanics` 生成逻辑。
3. 在 classic 模式完成断电，检查 `win-screen` 是否显示；在 continuous 模式完成断电，检查是否有胜利演出。

**现象**
- 机制只在第 2、3、5 段增加：第 2 段序列（[generator.js:125-147](file:///workspace/blackout-dawn-a1t0kgxq/js/generator.js#L125-L147)）、第 3 段绕墙寻路（[config.js:17](file:///workspace/blackout-dawn-a1t0kgxq/js/config.js#L17)、[rules.js:691](file:///workspace/blackout-dawn-a1t0kgxq/js/rules.js#L691)）、第 5 段猎手争夺芯片（[config.js:17](file:///workspace/blackout-dawn-a1t0kgxq/js/config.js#L17)、[rules.js:864](file:///workspace/blackout-dawn-a1t0kgxq/js/rules.js#L864)）。第 5 段后没有新规则。
- 守卫数量第 7 段到顶（平均 7.08，最多 8），巡逻速度第 11 段到顶（倍率 1.35），第 11–15 段的数值/机制完全一致，只剩目标点和序列顺序的随机。
- `#win-screen`（“本层人类已获救”、18 个休眠舱、结算统计）在 `app.js` 中**没有任何 `show('win-screen')` 调用**；classic 断电实测只显示 `round-clear`，`winScreen:false`。`state.won=!state.continuous`（[rules.js:581](file:///workspace/blackout-dawn-a1t0kgxq/js/rules.js#L581)），新开局 continuous 永远是 `won:false`，连胜利演出也不会触发。
- 结果是：新玩家可以无限向下，但没有终点、Boss、结局、段位或胜利结算；唯一的“人类获救”画面只存在于死代码。

**期望结果**：第 5 段后继续加入新机制/强化组合，或设置明确的终点/结局；至少让“关闭电源 → 人类获救”的胜利结算在 continuous 路径可达。

**验收方式**：第 6–15 段应能列出新增机制或难度参数；完成一次完整下潜应出现胜利/救援结算，而不是只有 HUD 提示。

**证据**
- 数值表见下方“附录 A”。
- 代码：`rules.js:581`、`app.js` 无 `show('win-screen')`、`index.html:153-165`
- classic 实测：`roundClear:true`、`winScreen:false`

---

## P1-4 守卫视野超出屏幕，玩家会被屏幕外守卫发现

**页面/场景**：所有玩法场景，尤其是 390×844 竖屏和 844×390 横屏。

**复现步骤**
1. 390×844 开局，将玩家放在守卫 g1 正东 280 px 处（守卫朝东）。
2. 冻结状态，调用 `BlackoutRules.canSee`，同时计算守卫的屏幕坐标。
3. 1280×720 重复；横屏观察纵向可视范围。

**现象**
- 守卫视距 285 px，追击时 336 px（[config.js:19](file:///workspace/blackout-dawn-a1t0kgxq/js/config.js#L19)）；渲染宽度 `W=min(innerWidth,520)`（[render.js:20-23](file:///workspace/blackout-dawn-a1t0kgxq/js/render.js#L20-L23)），zoom 恒为 1（[render.js:14](file:///workspace/blackout-dawn-a1t0kgxq/js/render.js#L14)）。
- 390 宽：半屏 195 px，视距 285 px；实测守卫屏幕 x=-85，距离 280，`canSee:true`——守卫本体在屏幕外 85 px 仍能发现玩家。视野锥会从屏幕边缘切入，但看不到守卫本体（截图 04）。
- 1280×720：游戏实际宽 520 px，半屏 260 px；实测守卫 x=-20、距离 280、`canSee:true`；追击视距 336 时屏幕外可达 76 px。
- 844×390 横屏：`focusY≈243`，玩家下方只有约 147 px，视距 285 时纵向可超出约 138 px；横屏实测顶部 HUD 占 123 px，摇杆从 258 px 开始，中间只剩 125 px 的游戏带。
- 渲染对守卫使用 360 px 的可见 padding（[render.js:428](file:///workspace/blackout-dawn-a1t0kgxq/js/render.js#L428)），所以屏幕外守卫的红色视野会部分画出来，但玩家看不到“谁在看我”，反馈不完整。

**期望结果**：任何能看见玩家的守卫，其本体和视野都应在屏幕内可见；或者视距不超过当前可视半宽/半高，并在屏幕边缘给出方向提示。

**验收方式**：在 390×844 和 844×390 下，`canSee` 为 true 的守卫屏幕坐标必须落在可视区域内（允许边缘余量 ≤ 守卫半径）；否则应有明确的屏外威胁指示。

**证据**
- `qa-evidence/offscreen-vision-390.png`（守卫在屏幕外 85 px，红色视野从左侧切入）
- `qa-evidence/offscreen-vision-1280x720.png`（520 px 宽舞台，守卫 x=-20）
- 数据：390 视图 `guardScreen.x=-85, seen=true`；1280 视图 `guardScreen.x=-20, seen=true`

---

## P1-5 par 无效：par 远高于最优时间，无展示、无惩罚

**页面/场景**：每段断电结算。

**复现步骤**
1. 24 个种子 × 第 1–15 段，用 `generator.simulateMission` 跑无障碍最优路径（含两枚芯片、所有终端、稳压、电源）。
2. 对比 `par=115+4×(floor-1)`。
3. 检查 UI 是否展示 par；超过 par 是否有惩罚。

**现象**
- par 为 115–171 秒（[config.js:13](file:///workspace/blackout-dawn-a1t0kgxq/js/config.js#L13)）；复测最优通关 37.5–50.2 秒/段，只有 par 的 32–44%。
- 时间奖励 `max(0, par-roundTime)×10×multiplier`（[rules.js:229-231](file:///workspace/blackout-dawn-a1t0kgxq/js/rules.js#L229-L231)），超过 par 只是不加分，没有失败、降级或评级。
- 页面没有任何 par/剩余时间显示；`par` 只出现在隐藏的 `round-clear` 结算数据和代码里（`index.html` 只有“时间奖励/无痕奖励”占位，没有 par）。
- 45 秒完成时，单段时间奖励：第 1 段 700、第 5 段 860、第 8 段 980、第 15 段 1260（未乘倍率）；无痕奖励 500/900/1200/1900。动作基础分合计约 1800（未乘倍率）。时间+无痕奖励在深度段已经超过动作分。
- 实测第 1 段 11.97 秒断电：`timeBonus=2061`、`ghostBonus=1000`，动作分约 1925，奖励占总分 61%；屏幕上只显示 `+1200`。

**期望结果**：par 应对应“熟练但非极限”的通关时间（例如 60–75 秒），超过 par 应有明确惩罚或评级下降；HUD/结算应显示 par、剩余时间和时间奖励。

**验收方式**：随机 24 种子下，最优时间与 par 的比值应落在合理区间（例如 0.7–1.1），而不是 0.32–0.44；超过 par 时结算应体现惩罚。

**证据**
- 数值表见“附录 A”“附录 B”。
- 代码：`config.js:13`、`rules.js:229-231`；`grep par` 在 HTML 中只命中隐藏的 `round-clear`。

---

## P1-6 单段静止读条 12.4 秒，噪声把守卫引到读条点

**页面/场景**：第 2 段起的每段任务链，尤其是稳压节点 C。

**复现步骤**
1. 统计本段所有必须站定的交互时长。
2. 观察稳压读条期间的噪声脉冲、守卫调查和追捕。
3. 第 2 段实测：完成 A 后前往 C，站定读条，不主动用 EMP。

**现象**
- 时长：安检 1.4 + 终端 A 2.2 + 终端 B 2.2 + 稳压 C 2.6 + 电源 4.0 = **12.4 秒**（[level.js:48-51](file:///workspace/blackout-dawn-a1t0kgxq/js/level.js#L48-L51)、[level.js:96](file:///workspace/blackout-dawn-a1t0kgxq/js/level.js#L96)）；第 1 段无稳压，合计 9.8 秒。
- 读条要求“无输入且实际速度 ≤8”且 `alert<=72`（[rules.js:937-949](file:///workspace/blackout-dawn-a1t0kgxq/js/rules.js#L937-L949)）；移动、离开、受击或警戒过高都会清零。
- 稳压读条每 1.15 秒发一次噪声，半径 255，吸引 5.5 秒调查（[config.js:11](file:///workspace/blackout-dawn-a1t0kgxq/js/config.js#L11)）；完成节点还会发一次强噪声。
- Node 隔离测试：把守卫放在节点 A 附近 142 px、未看见玩家，`emitNoise` 后守卫从 `patrol` 变为 `search`，调查点正是节点坐标，路径长度 4。
- 浏览器第 2 段实测：节点 A 完成后前往 C，读条期间守卫 g4 进入 `chase`，`alert` 升到 61 后继续升到 100，最终“守卫抓住了你”，C 未完成。这不是不可能完成，但说明“站定读条 + 噪声拉守卫”叠加后容错很低；玩家必须依赖 EMP 或提前引开。

**期望结果**：缩短单段总静止读条，或允许“移动中/掩体后”完成部分读条；噪声应提供可预判的博弈，而不是把守卫直接引到必须站定的脚下。

**验收方式**：在正常巡逻下，不消耗 EMP 也能在 1–2 次尝试内完成 C；读条总时长应显著低于 12.4 秒，或读条点不应同时是噪声源。

**证据**
- 第 2 段 C 失败数据：`c=false, alert=100, status=failed, reason=守卫抓住了你`
- 噪声测试：`mode:search, investigate:{x:260,y:1810}, pathLen:4`

---

## P1-7 缺少跨局目标，跨局记录只展示 3 项

**页面/场景**：首页“最高分/最多第 N 轮/最高 N 连击”。

**复现步骤**
1. 完成数局，观察首页记录。
2. 检查 localStorage 中保存的字段和 UI 实际展示。

**现象**
- 首页只展示 `bestScore / bestRound / bestCombo`（[app.js:94](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L94)）。
- `ghostRounds`、`fastest`、`deepest` 等跨局数据会被保存，但没有任何 UI 使用；`fastest/best` 只在 non-continuous 断电分支更新（[app.js:399-400](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L399-L400)），新开局走不到。
- 没有解锁、成就、每日挑战、结局、角色/关卡选择或排行榜；唯一可能的“终点”是死掉的 win-screen。
- 结果是“无尽轮次 + 三个数字”，缺少让玩家再开一局的外部目标；深度越高，分数膨胀越依赖时间和无痕奖励，记录更像数值堆叠。

**期望结果**：至少提供一种跨局目标（通关深度里程碑、无痕段数、EMP 限制、成就/结局），并展示对应的记录。

**验收方式**：首页应能看到并区分至少 4 类跨局成绩；完成特定条件应触发可见的解锁/结局。

**证据**
- 首页记录：`最高分 000000 · 最多第 1 轮 · 最高 0 连击`
- 代码：`app.js:94`、`app.js:399-400`；`ghostRounds` 仅保存未展示。

---

## P1-8 警戒满 3–4 秒直接结束整局，生命值被绕过

**页面/场景**：被守卫看见后，在开阔地站立或逃跑。

**复现步骤**
1. 将玩家放在守卫正前方 280 px，保持站立。
2. 重复一次，持续向远离守卫方向移动。
3. 记录首次看见、失败时间、生命值、失败原因。

**现象**
- Node 确定性测试：站立时 0.03 秒被看见，**2.97 秒**失败，生命 1，原因“警戒已满”；持续逃跑时 **4.03 秒**失败，生命 2，原因仍是“警戒已满”。
- 浏览器直走实测：7.03 秒失败，生命 3/3，原因“警戒已满，设施封锁了出口”。
- 警戒增长 34/秒，衰减 23/秒（隐藏时 57.5/秒）（[rules.js:922-924](file:///workspace/blackout-dawn-a1t0kgxq/js/rules.js#L922-L924)）；`alert>=100` 立即 `fail`（[rules.js:924](file:///workspace/blackout-dawn-a1t0kgxq/js/rules.js#L924)），与生命值独立。
- 追击时守卫视野为 360°，玩家 205 的速度虽然快于 158 的追击速度，但只要仍在视线内，警戒就不会衰减；开阔地主路没有掩体，逃跑也救不了。
- 这使“生命 3/3”在多数失败中毫无意义：玩家还没被抓住，整局已经结束。

**期望结果**：警戒满应先触发强制追捕/扣血/封锁惩罚，而不是直接结束整局；或提高警戒上限、降低增长速度，让生命值成为主要失败条件。

**验收方式**：在开阔地被看见后，玩家至少有一次通过逃跑/躲掩体/EMP 脱身的机会；失败原因应优先是生命归零，而不是 3 秒警戒满。

**证据**
- Node：`alertStand={firstSee:0.03,failAt:2.97,health:1}`；`alertRunAway={failAt:4.03,health:2}`
- 浏览器：直走失败 `health:3, alert:100`
- 代码：`rules.js:922-924`

---

## P2-9 首层 5 个守卫压主路，直走 4–7 秒失败

**页面/场景**：第 1 段开局，从出生点沿主路向下。

**复现步骤**
1. 新开局，按住 `S` 不转向、不躲掩体。
2. 记录首次被发现、失败时间、坐标。
3. 重复 Node 确定性模拟 6 个种子。

**现象**
- 首层固定 5 个守卫（[level.js:59-65](file:///workspace/blackout-dawn-a1t0kgxq/js/level.js#L59-L65)），g1 在 y=570、g2 在 y=1120 横向巡逻，主路 x=600 正好穿过两者的视野/路线。
- Node 6 个种子结果完全一致：1.37 秒被看见、4.30 秒失败，y≈1117，health=1，alert=100。
- 浏览器实测：7.03 秒失败，health=3/3，y≈1345（被关闭的安检门挡住），alert=100；始终没有完成安检接入。
- 首层地图固定，只有最多 3–5 个额外掩体和 2 枚芯片随机；每次新开局的终端/电源/守卫路线完全一样，开局体验高度重复。
- 开场提示只说“避开红色视野”，没有教玩家“先躲哪个掩体、如何等巡逻转身”；直走是最自然的操作，却直接失败。

**期望结果**：首层主路留出安全教学通道，或把首个守卫的巡逻/视野调整为“看见但不立即封路”，让新玩家能在 15–20 秒内完成第一次安检接入。

**验收方式**：不转向、不躲掩体的直走至少能到达安检点范围；或首次被发现后仍有明确的脱身路径。

**证据**
- `qa-evidence/start-390x844.png`（开局守卫与视野）
- `qa-evidence/straightwalk-fail.png`（直走失败页）
- Node：`{firstSeen:1.37,failAt:4.30,health:1,alert:100}`（6 个种子一致）

---

## P2-10 竖屏不兼容 16:9；横屏菜单裁切、可用区过小

**页面/场景**：1280×720（Poki/桌面 16:9）、844×390（横屏手机）。

**复现步骤**
1. 1280×720 打开首页/开局，测量 `#stage`、canvas、黑边。
2. 844×390 打开首页，测量“操作与任务说明”按钮位置。
3. 844×390 开局，测量 HUD、摇杆、可用游戏带。

**现象**
- `renderer.resize()` 把宽度限制为 `min(innerWidth,520)`，高度取满（[render.js:20-23](file:///workspace/blackout-dawn-a1t0kgxq/js/render.js#L20-L23)）；1280×720 下舞台只有 520×720，左右各 380 px 黑边，画面比例 0.72，不是 16:9。
- 844×390 横屏：舞台 520×390，左右各 162 px 黑边；首页 `menu-content` 的 `scrollHeight=401`，视口 390，“操作与任务说明”按钮 bottom=401，被裁掉 11 px（`overflow:hidden`，[style.css:66](file:///workspace/blackout-dawn-a1t0kgxq/style.css#L66)）。
- 横屏开局：顶部 HUD 占 10–133 px，摇杆占 258–370 px，中间可用游戏带只有 125 px；toast 166–221 px，进一步遮挡。相机 `focusY` 按 HUD 底部 +110 计算（[render.js:52-57](file:///workspace/blackout-dawn-a1t0kgxq/js/render.js#L52-L57)），玩家下方只剩约 147 px，视距 285 的守卫很容易在屏幕外。
- 竖屏 390×844 本身布局完整（菜单、HUD、摇杆、EMP 都可见），但平台要求 16:9 时无法直接适配。

**期望结果**：提供 16:9 横屏布局（世界缩放/相机跟随/HUD 重排），首页和游戏中不出现裁切或大面积黑边；横屏下保持可玩的视野范围。

**验收方式**：1280×720 下舞台覆盖 16:9（或至少无左右大黑边）；844×390 下所有按钮可见、可用游戏带高度 ≥ 200 px。

**证据**
- `qa-evidence/menu-1280x720.png`（520×720 居中，左右黑边）
- `qa-evidence/landscape-menu-844x390.png`（说明按钮 bottom=401，裁切 11 px）
- `qa-evidence/landscape-game-844x390.png`（HUD/摇杆占据大部分高度）

---

## P2-11 文案、隐藏按钮、轮/深度术语不一致

**页面/场景**：失败页、菜单、HUD、错序目标卡。

**复现步骤**
1. 失败页检查 `#btn-retry`、`#checkpoint-note`、帮助手册文案。
2. 第 2 段错序前往 B，观察目标卡。
3. 进入第 3 段后返回首页，对比“继续深入 · 深度 3”和“最多第 2 轮”。

**现象**
- 失败页 DOM 中存在 `#btn-retry`“从检查点继续”，但始终隐藏；帮助手册明确写“不能从检查点继续”，失败页又写“刷新页面不会恢复已结束的行动”。按钮、帮助、规则三者不一致（[index.html:147](file:///workspace/blackout-dawn-a1t0kgxq/index.html#L147)、[index.html:176](file:///workspace/blackout-dawn-a1t0kgxq/index.html#L176)、[index.html:146](file:///workspace/blackout-dawn-a1t0kgxq/index.html#L146)）。
- 新开局永远看不到 `round-clear`；`win-screen` 从未显示。但页面保留了“潜入下一轮”“继续下一轮”“本层人类已获救”等文案和按钮，属于不可达 UI。
- 错序时 `objective-text` 和 `objective-detail` 被同时赋值为同一句锁定原因（[app.js:422-423](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L422-L423)），目标卡出现两遍“顺序锁定：请先前往节点 A（1/3）”（截图 16）。
- HUD 用“DEPTH 02”，失败页用“第 2 轮”，菜单用“最多第 2 轮”，继续按钮用“深度 3”；第 3 段刷新后菜单显示“最多第 2 轮”，但继续按钮是“深度 3”。`bestRound` 只在结算/跨段/失败时更新（[app.js:244](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L244)），`deepest` 才在进入楼层时更新（[app.js:43](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L43)），但菜单展示的是前者。

**期望结果**：移除死按钮/死结算文案，或让它们真正可用；统一“轮/深度/DEPTH”的语义；锁定原因只显示一次，标题保留当前目标。

**验收方式**：失败页不存在永远隐藏的“从检查点继续”；菜单记录与当前深度语义一致；错序目标卡不重复同一句文案。

**证据**
- `qa-evidence/sequence-wrong-node.png`（目标卡标题和副标题重复）
- 浏览器：失败页 `retryHidden:true`；第 3 段 `continueText:"继续深入 · 深度 3"`，`menu-record:"最高分 006268 · 最多第 2 轮 · 最高 5 连击"`

---

## P3-12 段间生成同步阻塞约 90–123 ms（桌面），移动端有卡顿风险

**页面/场景**：走进南侧通道，触发 `crossSegment('next')`。

**复现步骤**
1. Node 对第 1–15 段各 30 个种子计时 `generateFloor`。
2. 记录每段平均/最大耗时和尝试次数。

**现象**
- 第 2 段平均 36.4 ms、第 5 段 78.3 ms、第 7–15 段约 90–93 ms；最坏 123.1 ms（第 12 段）。
- `generateFloor` 每次都要跑 `validate` + `simulateMission`（[generator.js:378-388](file:///workspace/blackout-dawn-a1t0kgxq/js/generator.js#L378-L388)），`crossSegment` 在主线程同步调用它（[app.js:280](file:///workspace/blackout-dawn-a1t0kgxq/js/app.js#L280)）；移动端 CPU 更慢，可能出现数百毫秒的冻结，而且没有 loading 提示。
- 这不是致命问题，但发生在玩家走进通道的瞬间，容易感觉“卡了一下”。

**期望结果**：预生成下一段、Web Worker 生成，或在过渡时显示轻量 loading/黑屏，避免主线程同步阻塞。

**验收方式**：段间切换时主线程单次阻塞 < 50 ms，或过渡期有明确 loading 且无掉帧。

**证据**
- 数据：第 2 段 avg 36.4 / max 83.3 ms；第 7 段 avg 90.9 / max 120 ms；第 12 段 max 123.1 ms。

---

## P3-13 首层固定布局重复，随机只覆盖掩体和芯片

**页面/场景**：每次“开始行动”。

**复现步骤**
1. 连续开 5 局，记录终端/电源/守卫路线。
2. 对比 `generator.generateFloor` 的 floor 1 分支。

**现象**
- 第 1 段直接克隆固定关卡，只随机额外掩体和 2 枚芯片（[generator.js:362-366](file:///workspace/blackout-dawn-a1t0kgxq/js/generator.js#L362-L366)）；终端坐标、电源、5 个守卫路线完全固定。
- 首层是玩家看到的第一印象，重复度最高，但变化最少；与后续楼层的随机目标/守卫组合形成反差。

**期望结果**：首层至少提供 2–3 套固定布局轮换，或在保持教学可读性的前提下随机主目标位置。

**验收方式**：连续 5 局首层的终端/电源/守卫路线不完全相同，同时仍能稳定通关。

**证据**
- 代码：`generator.js:362-366`；实测 24 个种子首层守卫均为 5、终端坐标固定。

---

## 已通过的路径（验收覆盖）

- **潜行/视野判定**：守卫能看见/失去目标，警戒条、追击、搜索、掩体遮挡均生效。
- **掩体三色**：Node 状态机验证 `safe`（安全进入）、`search`（守卫搜索中进入）、`exposed`（被目视进入，`sawEnterHide=true`）三种状态都能触发；浏览器真实按键从南侧走进 h1 后 `hidden:true, coverState:"safe"`，HUD 显示“隐蔽生效”，提示“青色状态表示掩体正在保护你”。
- **终端/电源**：真实自动读条完成安检 1.4 s、终端 A/B 2.2 s、电源 4.0 s；移动/离开/受击会清零；`#btn-interact` 进度和 `aria-valuenow` 正常。
- **稳压错序**：第 2 段 `order=a,c,b`；错序前往 B/C 时 `nearbyInteraction.locked=true`，提示“顺序锁定：请先前往节点 A/C”，进度保持 0；按顺序在守卫离线状态下 A→C→B 可完成并解锁电源。
- **噪声**：稳压噪声能把 142 px 外的巡逻守卫转为 `search`，调查点正确，路径可用。
- **连续下潜**：1→2→3 段可连续进入；分数、连击、用时、已通关段账本正确携带；返回上一段时已断电段守卫保持 `offline`。
- **刷新恢复**：第 2/3 段刷新后菜单出现“继续深入 · 深度 N”，恢复分数、用时、检查点和位置；失败后刷新不恢复（符合“本局已结束”的设计）。
- **后台自动暂停**：`visibilitychange` 触发 `paused`，暂停界面出现；`resume` 恢复。
- **移动端操作**：390×844 触控摇杆可移动（被北门碰撞挡住，y 从 250 到 220.9），EMP 触摸可用（2→1，冷却 7 s），音效/音乐开关生效并持久化。
- **EMP**：范围内 1 台守卫进入 `stunned 4.0s`，冷却 6.9 s，HUD 提示正确。
- **存档校验**：篡改 `score=999999` 的存档被 `restoreProgress` 拒绝；正常第 2 段存档可恢复。
- **音频**：背景音乐 `assets/audio/passing-action.mp3` 加载成功，AudioContext `running`，音乐播放；无控制台报错（仅 favicon 404）。

---

## 附录 A：24 种子 × 第 1–15 段数值复测

| 段 | par(s) | 最优通关(s) min–max / avg | 守卫数 min–max（avg） | 巡逻速度 min–max | 新机制 |
|---:|---:|---|---|---|---|
| 1 | 115 | 37.47–42.93 / 39.35 | 5–5（5.00） | 86.0–104.0 | 无 |
| 2 | 119 | 39.53–50.07 / 45.65 | 5–5（5.00） | 89.0–107.6 | 稳压序列 |
| 3 | 123 | 39.87–50.20 / 45.10 | 5–6（5.92） | 92.0–111.3 | 守卫绕墙寻路 |
| 4 | 127 | 39.23–49.97 / 45.01 | 5–6（5.96） | 95.0–114.9 | — |
| 5 | 131 | 39.37–50.10 / 45.15 | 5–7（6.71） | 98.0–118.6 | 猎手争夺芯片 |
| 6 | 135 | 39.87–50.20 / 45.10 | 5–7（6.71） | 101.1–122.2 | — |
| 7 | 139 | 39.23–49.97 / 45.01 | 5–8（7.08） | 104.1–125.8 | — |
| 8 | 143 | 39.37–50.10 / 45.15 | 5–8（7.08） | 107.1–129.5 | — |
| 9 | 147 | 39.87–50.20 / 45.10 | 5–8（7.08） | 110.1–133.1 | — |
| 10 | 151 | 39.23–49.97 / 45.01 | 5–8（7.08） | 113.1–136.8 | — |
| 11 | 155 | 39.37–50.10 / 45.15 | 5–8（7.08） | 116.1–140.4（封顶） | — |
| 12 | 159 | 39.87–50.20 / 45.10 | 5–8（7.08） | 116.1–140.4 | — |
| 13 | 163 | 39.23–49.97 / 45.01 | 5–8（7.08） | 116.1–140.4 | — |
| 14 | 167 | 39.37–50.10 / 45.15 | 5–8（7.08） | 116.1–140.4 | — |
| 15 | 171 | 39.87–50.20 / 45.10 | 5–8（7.08） | 116.1–140.4 | — |

说明：
- 最优通关用 `generator.simulateMission`，守卫被隔离，包含两枚芯片和全部交互，是“机制上最快”的参考，不是实战成绩。
- 研究中的“巡逻速度 124.2 封顶”只对应基础速度 92 的守卫；实际封顶倍率 1.35，绝对速度范围 116.1–140.4，追击速度全程固定 158。
- 第 11–15 段守卫数量、速度、机制完全一致，只有目标点/序列顺序随机。

## 附录 B：奖励数值示例

| 段 | par | 45 秒完成的时间奖励（×1） | 无痕奖励（×1） | 动作分合计（×1） |
|---:|---:|---:|---:|---:|
| 1 | 115 | 700 | 500 | 1800 |
| 2 | 119 | 740 | 600 | 1800 |
| 5 | 131 | 860 | 900 | 1800 |
| 8 | 143 | 980 | 1200 | 1800 |
| 15 | 171 | 1260 | 1900 | 1800 |

实测第 1 段 11.97 秒断电：时间奖励 2061、无痕 1000，动作分约 1925；奖励占总分 61%，但屏幕只显示断电动作的 `+1200`。

## 附录 C：证据截图

- 竖屏菜单：`qa-evidence/menu-390x844.png`
- 首层开局：`qa-evidence/start-390x844.png`
- 直走失败：`qa-evidence/straightwalk-fail.png`
- 真实走进掩体（safe）：`qa-evidence/cover-safe-real.png`
- 屏幕外视野（390）：`qa-evidence/offscreen-vision-390.png`
- 屏幕外视野（1280×720）：`qa-evidence/offscreen-vision-1280x720.png`
- 断电无结算：`qa-evidence/poweroff-no-settlement.png`
- classic 结算（对照）：`qa-evidence/classic-round-clear.png`
- 横屏菜单：`qa-evidence/landscape-menu-844x390.png`
- 横屏游戏：`qa-evidence/landscape-game-844x390.png`
- 1280×720 菜单：`qa-evidence/menu-1280x720.png`
- 错序目标卡重复文案：`qa-evidence/sequence-wrong-node.png`

## 附录 D：复现入口

- 静态服务器：`python3 -m http.server 8123`，访问 `http://127.0.0.1:8123/index.html`
- 浏览器测试钩子（游戏自带）：
  - `__blackout.start()` / `pause()` / `resume()` / `retry()`
  - `__blackout.teleportForTest(x,y)`
  - `__blackout.completeForTest(id)`
  - `__blackout.step(seconds)`
  - `__blackout.generate(floor,seed)` / `loadFloorForTest(floor,seed,options)`
  - `__blackout.state` / `renderer` / `settings`
- 数值复算：Node 直接 `require` `js/config.js`、`js/level.js`、`js/rules.js`、`js/generator.js`；`G.generateFloor({floor,seed})` + `G.simulateMission(level)`，24 个种子 × 15 段。
- 存档键：`blackout-protocol-v1`。

---

**总评**：机制骨架完整、可玩，但“失败归零 + 结算不可见 + 第 5 段后无新内容 + 视野/par/16:9 适配”四个问题叠加，会直接削弱留存和平台可用性。建议优先修 P0-1/P0-2/P0-3，再处理视野和首层引导；P1-6/P1-8 需要策划确认是否属于预期难度。
