# 《断电行动》参赛文章 dev29 改动说明

- 修订对象：<https://forum.trae.cn/t/topic/610884>
- 修订稿：[断电行动-文章-dev29修订稿.md](file:///workspace/blackout-dawn-lko2rbod/投稿/断电行动-文章-dev29修订稿.md)
- 修订日期：2026-12-16
- 状态：未发布；截图已补，等录屏、抖音开发者工具用法/截图、TRAE 开发截图补齐后再提交
- 对照版本：仓库 `infinite-canvas-dev29`（[js/app.js](file:///workspace/blackout-dawn-lko2rbod/js/app.js#L486)）、线上 <https://xcsweb.github.io/blackout-dawn/>
- 处理原则：保留原标题、章节顺序、第一人称叙述和原有语气；只改过时、错误、冗余的部分；截图、录屏、插件记录用占位，不代写未确认的事实。

---

## 一、必须删除或改写的五处

### 1. “第 1 层 / 第 2 层”

| 原文 | 修订后 | 依据 |
|---|---|---|
| “第 1 层是固定教学设施；第 2 层起，安检、终端、部分掩体、守卫和巡逻路线会按种子变化。” | “深度 01 是固定教学，前 20 秒只有 3 名守卫上场；深度 02 起按 `runSeed:sector` 生成……” | 现为整局一张无限画布，深度代替层（[docs/infinite-canvas.md](file:///workspace/blackout-dawn-lko2rbod/docs/infinite-canvas.md#L5-L9)） |
| “每层先完成安检接入……” | “每个深度的目标统一成一条链……” | 同上 |
| “继续下一层”“本层人类已获救” | 删除，改为“穿过闸门继续往更深处走” | 胜利/通关页已移除，死亡才结束整局（[docs/infinite-canvas.md](file:///workspace/blackout-dawn-lko2rbod/docs/infinite-canvas.md#L97)） |
| “菜单 / 进行 / 暂停 / 失败 / 胜利状态” | “菜单 / 进行 / 暂停 / 失败复盘几个状态” | 同上 |

> 全文已不再使用“第 N 层”“本层”“换层”“继续下一层”。技术描述里保留“深度段”一词，指的是无限画布内部 2400 像素的生成单位，不是玩家可感知的关卡。

### 2. “失败后从最近检查点继续”

| 原文 | 修订后 | 依据 |
|---|---|---|
| “失败后从最近检查点继续，已完成的终端不会重置；进度会保存在本地，刷新后可以继续当前楼层。” | 拆成两条：①生命归零 → 现场复盘 + 同种子重开（从深度 01 重走同一张图）；②暂停/刷新 → 恢复同一张无限图当前位置。旧分段存档会重置本局、保留纪录。 | 失败不再从检查点复活（[js/app.js](file:///workspace/blackout-dawn-lko2rbod/js/app.js#L139-L143)）；失败页与按钮见 [index.html](file:///workspace/blackout-dawn-lko2rbod/index.html#L133-L149)；存档兼容见 [docs/infinite-canvas.md](file:///workspace/blackout-dawn-lko2rbod/docs/infinite-canvas.md#L86-L87) |

### 3. “终端 A、B 任意顺序”

| 原文 | 修订后 | 依据 |
|---|---|---|
| “每层先完成安检接入，再以任意顺序启动终端 A、B，最后进入核心关闭 AI 总电源。” | “深度 01 可以任意顺序启动 A、B；深度 02 起按 HUD 显示的 1→2→3 顺序完成 A/B/C，错序会锁住，不会累计进度。” | 深度 02 固定 A→C→B，深度 03 起 A/B/C 顺序由种子打乱（[js/generator.js](file:///workspace/blackout-dawn-lko2rbod/js/generator.js#L436-L437)）；错序锁定见 [js/rules.js](file:///workspace/blackout-dawn-lko2rbod/js/rules.js#L583-L592) |

### 4. “电源中央 / 左侧 / 右侧轮换”

| 原文 | 修订后 | 依据 |
|---|---|---|
| “电源会按楼层在中央、左侧、右侧三个位置轮换，核心光圈和照明跟随电源实际位置。” | 删除“三位置轮换”。改为“所有核心视觉和镜头都读当前节点的实际坐标，稳压节点也随中段房间语法变化，不再固定左右互换。” | 稳压节点位置随中段语法变化（[docs/infinite-canvas.md](file:///workspace/blackout-dawn-lko2rbod/docs/infinite-canvas.md#L33)）；占领点视觉统一口径见同文档 #L106-L112 |

### 5. “每层结算胜利 / 继续下一层”

| 原文 | 修订后 | 依据 |
|---|---|---|
| “每层……最后进入核心关闭 AI 总电源”“继续下一层”“FLOOR 01 CLEARED / 本层人类已获救” | 改成“断电 → 南侧闸门开启 → 向南 → 深度 +1”，并补“不换画布、不读条、不黑屏”；同时保留“断电后按用时和无痕给一次结算奖励” | 断电后穿过闸门直接推进深度（[js/rules.js](file:///workspace/blackout-dawn-lko2rbod/js/rules.js#L1058-L1064)）；每段有结算奖励但无胜利页（[docs/infinite-canvas.md](file:///workspace/blackout-dawn-lko2rbod/docs/infinite-canvas.md#L97)） |

---

## 二、补进去的 dev29 内容

| 新增点 | 写在文章哪里 | 事实依据 |
|---|---|---|
| 整局一张无限画布、不换图/切段/传送 | 玩法第 7 条、TRAE 第 3 条 | [docs/infinite-canvas.md](file:///workspace/blackout-dawn-lko2rbod/docs/infinite-canvas.md#L5-L15) |
| 镜头锁定玩家，只有威胁取景时缩放 | 玩法第 7 条 | [docs/infinite-canvas.md](file:///workspace/blackout-dawn-lko2rbod/docs/infinite-canvas.md#L14) |
| 接入点 → 终端 A/B → 稳压 C → 总电源 → 闸门 | 玩法第 4 条 | [js/rules.js](file:///workspace/blackout-dawn-lko2rbod/js/rules.js#L537-L552) |
| 软警戒扣血（1 点 / 第二次 2 点 / 生命归零才失败） | 玩法第 3 条 | [index.html](file:///workspace/blackout-dawn-lko2rbod/index.html#L159)、[js/rules.js](file:///workspace/blackout-dawn-lko2rbod/js/rules.js#L612-L645) |
| 失败复盘（发现者、方位、分数、到达深度、连击、芯片、用时） | 玩法第 11 条、TRAE 第 2 条 | [js/app.js](file:///workspace/blackout-dawn-lko2rbod/js/app.js#L212-L226)、[index.html](file:///workspace/blackout-dawn-lko2rbod/index.html#L133-L149) |
| 同种子重开（从深度 01 重走同一张图） | 玩法第 11 条 | [js/app.js](file:///workspace/blackout-dawn-lko2rbod/js/app.js#L139-L143) |
| 深度推进（断电 → 开闸 → 向南 → 深度 +1） | 玩法第 7 条、TRAE 第 3 条 | [js/rules.js](file:///workspace/blackout-dawn-lko2rbod/js/rules.js#L1058-L1064) |
| 芯片、连击、时间/无痕结算 | 玩法第 9 条 | [index.html](file:///workspace/blackout-dawn-lko2rbod/index.html#L166) |
| 难度曲线（守卫 5–8 名、绕墙追捕、猎手抢芯片） | 玩法第 10 条 | [docs/infinite-canvas.md](file:///workspace/blackout-dawn-lko2rbod/docs/infinite-canvas.md#L89-L97) |
| 存档 v6 与旧档处理 | 玩法第 12 条、反馈第 1 条 | [docs/infinite-canvas.md](file:///workspace/blackout-dawn-lko2rbod/docs/infinite-canvas.md#L84-L87) |

同时新增了三个占位块：

1. 试玩段下方：真实游戏录屏。
2. “我用 TRAE 做了什么”末尾：插件使用记录。
3. “验证与当前边界”之后：两张 TRAE 开发截图。

---

## 三、测试数字的处理

原文这句已整段删除：

> “最近一轮规则测试 13/13、关卡测试 7/7、随机楼层浏览器检查 8/8、额外浏览器检查 22/22 通过；50 个正式生成种子和 200 个补充种子也通过了完整任务链模拟。”

替换为机制描述，不再给通过率。这里有一个必须说明的发现：

- `validate()` 与 `simulateMission()` 确实存在过：`validate()` 在 `ec24f70`「endless floors, procedural generator and licensed music」里已有，`simulateMission()` 在 `67b261b`「电源按楼层轮换并以完整任务链校验随机布局」加入；两者在 `70884c4`「改为整局一张无限画布并流式生成地形」里被删除。
- dev29 的 [js/generator.js](file:///workspace/blackout-dawn-lko2rbod/js/generator.js) 里已经搜不到这两个函数；能直接看到的是 `routeWalkable`、`walkablePoint`、段签名、节点/掩体/芯片落点约束，以及 `restoreProgress` 的存档校验。
- 因此文中没有把它们写成“现在仓库里正在跑”，而是写成“在改成无限画布之前”的两道检查，再接现在的替代机制。这样既保留了你要求的机制描述，也不会让评审在仓库里搜不到函数。

修订稿里现在是这样写的：

> “……在改成无限画布之前，生成器里有两道检查：validate() 负责段数据，simulateMission() 负责完整任务链；现在换成了生成期约束（段签名、守卫路线可走性、节点/掩体/芯片落点检查），再配合浏览器里的下行回归，恢复存档时还会校验版本、段号/深度、签名、玩家位置、闸门前后、顺序完成集合和分数上限。”

保留了原文的两句边界说明：

- 部分完整路线测试会把守卫设为离线，不等于全程潜行或无伤通关。
- 性能采样来自无头 Chromium，不代表真机帧率。

并补了 dev29 的已知边界：单向深入、1.2× 内部渲染上限、iOS Safari 未实测、A* 窗口外先夹到边缘。

> ⚠️ 如果开发确认这两个函数在未入库的测试脚本里仍然存在，请给我脚本路径和运行方式；我可以把“旧的分层版本”改成现在时，并补一句“怎么跑”。否则建议维持现在的历史表述。

---

## 四、截图：已替换与来源

- 来源：`origin/feat/submission-readiness` @ `df6525a` 的 `docs/screenshots/`，共 20 张（390×844 与 1280×900 各 10 张，`01-menu` 到 `10-fail-review`）。
- 已复制到工作区 `docs/screenshots/`，正文用相对路径引用，方便本地预览；发帖时按论坛上传流程换成上传后的图片地址。
- 正文与封面共用了 7 张：

| 正文位置 | 文件 | 内容 |
|---|---|---|
| 封面 | `390x844-01-menu.png` | 竖屏主菜单，底部显示“固定种子 trae-submission”；比 1280×900 桌面图更清晰，桌面图两侧有黑边 |
| 02 | `390x844-02-access-point.png` | 安检接入点、当前目标、接入读条 |
| 03 | `390x844-03-terminal-a.png` | 终端 A 站定自动破解 |
| 04 | `390x844-09-depth02-sequence-lock.png` | 深度 02 顺序锁定：先完成稳压 C |
| 05 | `390x844-05-power-core.png` | 关闭区域电源；南侧安全闸门在断电后开启 |
| 06 | `390x844-07-gate-open.png` | 断电后安全通道开启，“继续向南 · 深度 02” |
| 07 | `390x844-10-fail-review.png` | 失败复盘、到达深度、同种子重开 |

- 未进正文、可随时替换的图：`04-terminal-b`（终端 B）、`06-segment-settlement`（断电结算）、`08-depth02-stabilizer-c`（稳压 C），以及 1280×900 的 01–10。桌面图两侧有黑边，正文暂未用；封面用了 390×844 竖屏菜单，1280×900 菜单可作横版备选。
- 修正一处审计口径：新 HUD 仍然显示“生命 3/3”，它不是旧 UI 标记；旧 UI 的标志是“第 1 层 · 区域 01”和 `FLOOR 01 CLEARED / 本层人类已获救 / 继续下一层`。之前机位清单里把“生命 3/3”列为“不要出现”是错的，已从清单删除。

---

## 五、固定种子 demo 与待补

- 固定种子参数：`?seed=trae-submission&demo=1`。分支代码里 `demo=1` 会关掉 localStorage 写入，评审反复重开不会污染本地纪录。
- 正文里的试玩链接**暂时保持** `https://xcsweb.github.io/blackout-dawn/`；等 `feat/submission-readiness` 合并、线上部署后，替换为 `https://xcsweb.github.io/blackout-dawn/?seed=trae-submission&demo=1`。
- 封面截图用的是 `?seed=trae-submission`（没带 `demo=1`），所以底部显示“固定种子 trae-submission · 新开一局与刷新后都是同一张地图”；最终链接加上 `demo=1` 后会变成“演示模式，不写入本地纪录”，种子不变。
- 插件已确认是**抖音开发者工具**；正文占位保留，等具体用法和截图。
- 其他待补：真实游戏录屏、两张 TRAE 开发截图、仓库 LICENSE（文章暂未写许可）。

| 位置 | 占位内容 | 状态 |
|---|---|---|
| 试玩段下方 | 真实游戏录屏 30–60 秒 | 待补 |
| “我用 TRAE 做了什么”末尾 | 抖音开发者工具用法 + 1–2 张截图 | 插件已确认，内容待补 |
| “验证与当前边界”之后 | TRAE 开发截图 2 张 | 待补 |
| 素材说明 | 代码 LICENSE | 仓库没有，文章暂不写 |

> 另：仓库当前没有 `README.md`、`LICENSE`。这些不在文章正文里硬写，但会影响评审点进仓库后的第一印象，建议同步补。

---

## 六、保留未动的部分

- 标题原文：`【TRAE × 抖音小游戏创作小赛】断电行动：我让 AI 做了款“关掉 AI”的潜行游戏，点开即玩`
- 章节顺序：立即试玩 → 玩法 → 实机截图 → 我用 TRAE 做了什么 → 玩家反馈修改 → 验证与边界 → 开发截图 → 素材说明。
- 第一人称叙述和口语化表达（“想下班”“好像有问题”“我觉得”）。
- 固定 30Hz、键盘/摇杆、程序合成音效、BGM 授权与 -16.6 LUFS 标准化、手机端适配这些仍然成立的内容。
- 玩家反馈里的“长按触发系统手势”“门 ID 不匹配”“BGM 太轻”三个故事，只调整了时态和当前状态，没有改写故事本身。

---

## 七、发布前检查

1. 截图 02–07、封面已换；图注/alt 不再出现“层/救援/继续下一层”。
2. 分支合并、线上部署后，把正文试玩链接换成 `?seed=trae-submission&demo=1`。
3. 录屏、抖音开发者工具用法/截图、两张 TRAE 开发截图补齐。
4. `validate()` / `simulateMission()` 的历史表述是否保留，或开发能否给出未入库脚本的路径、改成现在时。
5. 是否还在文中出现“检查点复活”“任意顺序 A、B”“电源三位置轮换”“胜利/通关”。
6. 标题前缀与「抖音小游戏小赛」标签是否仍在。
