# 潜行玩家体验调研：玩家真正在意什么，「模糊关卡 / 无限地图」值不值得

**对象**：《断电行动：人类黎明》｜**日期**：2026-12-14
**方法**：阅读 `js/config.js`、`level.js`、`generator.js`、`rules.js`、`app.js`，并用 Node 调用生成器实测 30 层；外部证据来自 Steam、媒体评测、NeoGAF / ResetEra / Escapist 讨论与开发者访谈。未做玩家问卷，玩家感受均附来源；英文引文为转译，链接见文末。

## 结论

1. 玩家要的是**可信的信息、可恢复的失败、可复述的决策**，不是地图大小。无限地图不会自动降低重复感，只会延长玩家暴露在重复决策里的时间。
2. 我们缺的不是"无限"，而是**词汇量与巡逻变化**：实测 30 层中 95.2% 的墙体与第 1 层相同，只有 14 种守卫路线组合，第 11 层后生存难度封顶。
3. 建议顺序：**先修生成公平性与信息可读 → 再扩威胁/房间词汇 → 最后才考虑无限下潜。**
4. 直接回答：**"模糊关卡"（连续下潜、去掉过关割裂）可以做；"无限地图"不必做**——它不会带来更高的决策自由度，只会把同一套决策重复得更久。

## 1. 玩家真正在意的四件事

1. **"我确定自己会不会被发现"——可信信息带来掌控感。** Tom Francis 总结 Invisible, Inc.：你只能看到部分区域，但永远能确认"走到那里会不会被看见"；"能依赖这种情报，游戏才是策略，而不是猜测和风险管理"（[原文](https://www.pentadact.com/2014-12-29-what-works-and-why-invisible-inc/)）。Klei 设计师 Jason Dreger 称 Mark of the Ninja 的"看见/没看见、听见/没听见"是**二元确定信息**，玩家不是猜，而是知道后选择避开或利用（[RPS 采访](https://www.rockpapershotgun.com/2016/06/17/the-secret-behind-invisible-inc-is-giving-you-loads-of-information/)）。ResetEra 玩家也把"视锥标出哪些格子能安全通过"列为设计亮点（[帖](https://www.resetera.com/threads/rttp-lets-take-a-moment-to-appreciate-how-well-designed-invisible-inc-is.15394/)）。同一篇 RPS 还提到，Klei 让"探头/观察"消耗行动点——玩家不介意**为信息付费**，免费反而让观察变得无聊。
   → 掌控感来自**可预测**，不是简单。难度应来自"知道了仍然很难做对"。

2. **紧张感来自"差一点"，不是"被抓"。** Thief 设计师 Randy Smith 指出潜行的被发现阈值很窄，设计目标是**扩大部分失败的缓冲**：守卫更慢、视野有限、很快放弃、巡逻短而隔离（[Radiator 转述](https://www.blog.radiator.debacle.us/2015/07/the-systemic-failure-of-stealth-games.html)）。玩家原话："就是快要被发现时的紧张，然后成功混过去"、"潜行在我看来就是耐心"（[Escapist](https://forums.escapistmagazine.com/threads/your-favorite-aspect-of-a-stealth-game.232445/)）。
   → 随机生成如果制造**看不见的风险**，得到的不是紧张，是恼怒。

3. **被发现之后有没有得打。** Invisible Inc. 把"被发现"改成警报与增援，任务继续；Radiator 称它让"失败不再是一个状态，而是一个缓慢的过程"（同上）。Tom Francis 的"失败光谱"从"被注意但没被直接看见"一直到"全员失败"，每一档都还在玩，而不是回菜单（同上 Tom Francis）。玩家并不排斥失败，排斥无意义重复："我讨厌每次搞砸就重打整关"（Escapist，同上）。
   → 我们有警觉→追捕、3 点生命、EMP、掩体；但**生命耗尽即本局结束、不能中途重试**（`rules.js` 的 `fail` 置 `gameOver`，`app.js` 的 `retry` 直接拒绝），一次不公平的发现代价过高。

4. **重玩的理由是同一目标的新解法，不是新地图。** Hitman 的 Sapienza 第一遍通常失败，之后每轮都在学守卫路线、日程与伪装，"到第五次你像专家一样规划"（[Flockbay](https://flockbay.com/blog/hitman-and-the-art-of-repetition/)）；PC Gamer 称其关卡是"有无数种有趣解法的谜盒"（[PC Gamer](https://www.pcgamer.com/the-new-hitman-is-a-brilliant-return-to-form/)）。Mark of the Ninja 评测者称"每关第二遍都能用完全不同的方式完成"（[New Game Network](https://www.newgamenetwork.com/article/721/mark-of-the-ninja-review/)）。玩家总结："潜行好玩，是因为方法足够多样"（Escapist，同上）。
   → 自由度不是"能往哪走"，而是**同一个目标有几种可行解**；成长感来自对同一场景的理解变深（路线、时机、评分），不是数值变强。

## 2. 手工 vs 程序化 / 无限：实际效果

| 做法 | 代表 | 真实反馈 | 结论 |
|---|---|---|---|
| 纯手工 | Mark of the Ninja、Hitman | 可读、可记忆、可反复研究；Steam 96% 好评（6,991 条，[Steam](https://store.steampowered.com/app/214560/Mark_of_the_Ninja/)） | 记忆点与教学节奏来自手工 |
| 手工房间 + 程序化拼装 | Invisible, Inc.、Hades、Dead Cells、Spelunky | 新鲜且读得懂；但 Invisible, Inc. 被批 samey / unmemorable，"几轮后就看完了" | **当前最优解**，词汇量决定寿命 |
| 纯程序化大世界 / 无限 | No Man's Sky、MGSV 前哨 | 无限但功能相同，同一前哨重复到出戏 | 面积不解决重复 |
| 程序化 + 高惩罚 + 随机不可解 | The Swindle、Abermore | "几乎不可能完成的情况"；地图"没有连贯感" | 随机一旦影响公平，差评集中 |

Hades 的做法是"手工房间 + 随机排列"（[Game Wisdom](https://game-wisdom.com/analysis/hades)），Dead Cells 是"手工区块 + 程序化拼接"（[Gamasutra](https://www.gamasutra.com/production/art-design-deep-dive-giving-back-colors-to-cryptic-worlds-in-i-dead-cells-i-)）；两者都不是从零生成几何。

**做成的。** Klei 说 Invisible, Inc. 的目标是"每个关卡和房间都像手工做的，但每次玩都有新体验"，因为"信息就是力量"（[Klei 原文](https://consolebang.com/threads/invisible-inc-console-edition-out-today-on-ps4.11445/)）；PC Gamer 认为程序化"防止了背板——背板一直是这个品类的天敌"（[评测](https://www.pcgamer.com/invisible-inc-review/)）。但玩家仍指出天花板："没有一关特别难忘"、"几轮后觉得已经看完了"、"希望多于两套 tileset"（[NeoGAF](https://www.neogaf.com/threads/invisible-inc-klei-tbs-turn-based-stealth-is-12-40-off-new-patch.1091655/page-2)）。**关键不是随机与否，而是手工词汇量。**

**翻车的。** The Swindle 在生成不友好时"像赔率不公平的赌博"，终端刷在门口则"快得离谱、毫无回报"（[Cane and Rinse](https://caneandrinse.com/the-swindle/)、[GameSpew](https://www.gamespew.com/2015/08/the-swindle-review/)）；Abermore 的关卡是"没有连贯感的小型封闭地图"（[TechRaptor](https://techraptor.net/gaming/reviews/abermore-review)）；No Man's Sky 无限星球上的前哨"在每个星球上都一样"（[PC Gamer](https://www.pcgamer.com/no-mans-sky-review/)）；MGSV 200 多个任务却只有那些前哨，"第五、第六次潜进同一个地方，重复感非常明显"（[Words About Games](https://wordsaboutgames.net/metal-gear-solid-v-the-phantom-pain-review/)）。

**为什么"无限"不解决问题。** 老式无限地图的"新"来自每屏的新组合与新规则；如果组合池不变，无限只是把同一屏重复下去。无限只增加"到达下一个内容"的时间，不增加内容类型。反之，Hitman 只有几张图却能玩几百小时，因为同一张图里有换装、路线、时机、道具的组合；Spelunky 用"手工房间模板 + 保证可通行的之字形路径"生成，玩家仍能学习房间语法（[PC Gamer](https://www.pcgamer.com/spelunky-and-the-city-of-gold/)）。

**三个变量要分开看：** 重复感 ← 决策的可预测性；可读性 ← 词汇与地标的稳定性；自由度 ← 同一目标的可行解数量。三者都不随地图面积线性增长，**地图变大通常只降低单位面积的作者密度**。

**最接近我们的参照是 Downwell**：垂直下潜 + 程序化 + 短局，Steam 96% 好评（5,270 条，[Steam](https://store.steampowered.com/app/360740/Downwell/)）。它靠短局快重开、像素风本身作为可读性系统、武器/风格改变玩法（[Flockbay](https://flockbay.com/blog/downwells-dual-purpose-design/)）；但聚合评论仍把"随机关卡带来的混乱与挫败"列为摩擦点（[VaporLens](https://vaporlens.app/app/360740/downwell)）。**垂直下潜 + 程序化可行，风险在可读与公平，不在"不够无限"。**

## 3. 对照《断电行动：人类黎明》

### 3.1 当前的可变性预算（实测）

每层是同一张 1200×3100 蓝图：3 区域、2 道门、4 个目标点（接入 + 两终端 + 电源，第 2 层起加稳压器）、5 名基础守卫（`level.js`）。生成器只改：

| 变量 | 范围 | 备注 |
|---|---|---|
| 额外掩体 | 12 槽取 3–5 面 | 每面附带躲藏区 |
| 接入 / 终端 A / B | 各 5 槽 | 在固定房间内平移 |
| 电源 | 3 槽，**按层循环** | 第 4 层回到第 1 层位置 |
| 稳压器 + 顺序 | 7 槽；6 种排列 | 第 2 层固定 `a→c→b` |
| 芯片 | 10 槽取 2 | 分数 / EMP / 加速 |
| 守卫 | 5→8 名；巡逻速度 +3.5%/层 | 基础 5 条路线**每层相同**；额外 0–3 条来自 7 条候选 |

固定 `runSeed=research2` 实测 30 层：**95.2% 墙体与第 1 层相同**（每层 37–39 面墙只有 3–5 面是生成的）；**仅 14 种守卫路线组合**；电源位按 `600,2700 → 535,2745 → 665,2745` 三层一循环；**第 11 层难度封顶**（巡逻速度 +35% 到顶，守卫第 7 层已满 8 名），此后生存难度不再变化，只有 par 每层 +4 秒在提高分数门槛。追捕速度恒为 158（叠加 1.18 倍冲刺也只有 186），始终慢于玩家 205——压力来自"被发现的密度"，不来自追击速度。

### 3.2 所以"第 3 层就认路"不是错觉

第 3 层时，玩家已见过同一套外墙/门/核心区、同样的 5 条基础巡逻、以及全部 3 个电源位（第 4 层就回到第 1 层的位置）。**重复感来自决策序列可预测**（先去哪、在哪等、怎么绕），不是贴图重复。再加层数只是把这个序列重复更多次。

### 3.3 模糊关卡 / 无限下潜能解决什么

当前的"连续"只是把每段 3090 高的房间首尾相接（`config.continuous`），拓扑仍是同一间房。**能**：消除"过关—读条—下一关"的割裂，支撑"一口气下潜"的幻想；深度天然成为分数轴；为"带分数撤离 vs 继续下潜"提供结构。**不能**：解决认路、决策重复、缺少记忆点。当前每层必须完成才能下一层，也没有撤离选项，所以深度只是"更长的梯子"，不是"更难的抉择"。

### 3.4 风险

| 维度 | 现状 | 无限/模糊后 | 具体风险 |
|---|---|---|---|
| 守卫 AI | 5 条固定巡逻 + 7 条候选；追捕 A* 从第 3 层启用 | 需按生成房间自动布巡逻并验证 | 路线合法性、密度、CPU；空旷层没紧张感，密集层不可解；`validate` 只查"可走"，不查视野公平 |
| 可读性 | 固定门/核心/光区/区域名/目标箭头 | 地标消失，靠箭头导航 | 箭头替代观察；Klei 说把信息做可读花了大量开发时间；程序化会放大问题 |
| 难度曲线 | 数值线性，第 11 层封顶 | 没有新变量 | 要么跑图无聊，要么堆守卫密度导致不可解；需要摄像头、EMP 抗性、断电区等**定性**修正 |
| 计分可比性 | par = 115 + 4×(层−1)；ghost 整层一刀切；本地最高分 | 布局随机决定时间与 ghost | 坏布局毁掉 ghost，玩家归因于运气；无种子校验的榜单不可比。Spelunky 用每日同种子解决（[说明](https://dailygamestoplay.com/games/spelunky-2)） |
| 存档 | localStorage；缓存上限 6 段 + 64 条账本；签名校验 | 无限深度 | 生成器一改签名，旧账本被丢弃、旧进度可能对不上新布局；回程依赖重生成 |

**我们的资产与缺口**：`validate` + `simulateMission` 能在**关闭守卫**时证明任务链可通关，这比多数随机潜行严谨，应保留。但它不验证"潜行公平性"：出生点是否被初始视野覆盖、ghost 是否可达、目标是否被常驻视野锁死。这三项不做，随机就会变成运气。

## 4. 必须做到的 5 条体验（按重要性）

| # | 必须做到 | 依据 | 现状 | 建议动作 |
|---|---|---|---|---|
| 1 | **信息可信**：行动前能确定会不会被看见/听见 | Tom Francis 的 hard intel；Klei 的二元信息 | 良好：视锥 raycast、警觉条三色、掩体 safe/exposed | 补噪声传播预览；生成校验加入出生视野与 ghost 可达性 |
| 2 | **失败是斜坡**：每档都有反制 | Randy Smith；失败光谱；Escapist | 待改：生命耗尽即终局、不能中途重试；ghost 一次被看见永久丢失 | 增加脱身工具；ghost 改为按区域结算 |
| 3 | **每层一个可复述的决策** | Invisible, Inc. 的 samey 批评；Hitman 的重复游玩 | 缺失：95.2% 墙体不变、5 条巡逻固定 | 每区域 2–3 个手工事件/房间模板，按约束拼装 |
| 4 | **自由 = 同一目标多条可行解** | Hitman、Mark of the Ninja、Escapist | 缺失：顺序变化≠解法；EMP 是唯一主动工具 | 增加守卫类型、可断电区、可关摄像头；每目标至少 2 条风格不同的路线 |
| 5 | **重玩有公平、可比的目标** | Spelunky 每日同种子；Downwell；Hitman 榜单 | 待改：随机布局与固定 par/ghost 冲突 | 加每日/固定种子榜单；par 按布局动态算或改为路线效率 |

**落地优先级**：**P0** 生成公平性校验（出生视野、ghost 可达、目标不被常驻视野锁死）+ 噪声预览 + 每日种子；**P1** 扩威胁词汇（守卫类型、巡逻相位、摄像头/断电区）+ 手工模板 + ghost 分区；**P2** 动态 par、撤离决策、无限下潜。P0/P1 没做完之前加地图面积，只会把问题放大。

## 5. 交给测试与视觉的验证清单

**测试**：① 让新玩家依次玩第 1/3/5 层，先画"打算怎么走"，统计与第 1 层路线的重合度和决策时间；② 每次被发现时记录"此前是否有机会看到该守卫/视野"，若 >20% 属不可预见，先修生成；③ 被看见后 10 秒脱身率；④ 丢 ghost 后问"失误还是运气"；⑤ 连续 10 层，记录从第几层开始"不看视野只按箭头跑"。

**视觉交互**：① 暗背景下视锥边缘与遮挡阴影的对比度、警觉条与音效同步；② 目标箭头做有/无 A/B，看是否减少观察行为；③ 断电过渡是否提供新地标，还是只是同一房间变暗；④ 移动端缩放后视锥与掩体是否仍读得清。

## 6. 主要来源

1. Tom Francis, *What Works And Why: Invisible Inc* — https://www.pentadact.com/2014-12-29-what-works-and-why-invisible-inc/
2. Radiator, *When failure sneaks into stealth games*（含 Randy Smith GDC 2006 转述）— https://www.blog.radiator.debacle.us/2015/07/the-systemic-failure-of-stealth-games.html
3. RPS, *The Secret Behind Invisible, Inc. Is Giving You Loads Of Information* — https://www.rockpapershotgun.com/2016/06/17/the-secret-behind-invisible-inc-is-giving-you-loads-of-information/
4. PC Gamer, *Invisible Inc. review* — https://www.pcgamer.com/invisible-inc-review/
5. NeoGAF, *Invisible Inc* 讨论第 2 页 — https://www.neogaf.com/threads/invisible-inc-klei-tbs-turn-based-stealth-is-12-40-off-new-patch.1091655/page-2
6. ResetEra, *Invisible Inc 设计讨论* — https://www.resetera.com/threads/rttp-lets-take-a-moment-to-appreciate-how-well-designed-invisible-inc-is.15394/
7. Klei 原文（Console Bang 转载）— https://consolebang.com/threads/invisible-inc-console-edition-out-today-on-ps4.11445/
8. Cane and Rinse, *The Swindle* — https://caneandrinse.com/the-swindle/
9. GameSpew, *The Swindle Review* — https://www.gamespew.com/2015/08/the-swindle-review/
10. TechRaptor, *Abermore Review* — https://techraptor.net/gaming/reviews/abermore-review
11. PC Gamer, *No Man's Sky review* — https://www.pcgamer.com/no-mans-sky-review/
12. Words About Games, *MGSV: The Phantom Pain review* — https://wordsaboutgames.net/metal-gear-solid-v-the-phantom-pain-review/
13. PC Gamer, *The new Hitman is a brilliant return to form* — https://www.pcgamer.com/the-new-hitman-is-a-brilliant-return-to-form/
14. Flockbay, *Hitman's Sapienza expects the first run to fail* — https://flockbay.com/blog/hitman-and-the-art-of-repetition/
15. New Game Network, *Mark of the Ninja Review* — https://www.newgamenetwork.com/article/721/mark-of-the-ninja-review/
16. Steam, *Mark of the Ninja* — https://store.steampowered.com/app/214560/Mark_of_the_Ninja/
17. Steam, *Downwell* — https://store.steampowered.com/app/360740/Downwell/
18. VaporLens, *Downwell 评论聚合* — https://vaporlens.app/app/360740/downwell
19. Flockbay, *Downwell gives every part two jobs* — https://flockbay.com/blog/downwells-dual-purpose-design/
20. PC Gamer, *Spelunky and the City of Gold* — https://www.pcgamer.com/spelunky-and-the-city-of-gold/
21. Escapist, *Your favorite aspect of a stealth game* — https://forums.escapistmagazine.com/threads/your-favorite-aspect-of-a-stealth-game.232445/
22. Spelunky 2 每日挑战同种子说明 — https://dailygamestoplay.com/games/spelunky-2
