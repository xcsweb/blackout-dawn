# 断电行动：人类黎明

TRAE 抖音小游戏小赛提交版（dev29）。一款纯前端、无构建的 HTML5 Canvas 2D 潜行街机小游戏：失控的 AI 设施正在猎杀人类，唯一生路是潜入设施、关闭总电源。避开守卫视线、破解终端、打开 AI 核心闸门，一路向下逼近 AI 核心。

- 技术栈：原生 JavaScript + Canvas 2D + Web Audio，无框架、无依赖、无后端
- 运行方式：任意静态文件服务器直接打开 `index.html`
- 入口文件：[index.html](index.html)　素材授权：[CREDITS.md](CREDITS.md)　深度实现说明：[docs/infinite-canvas.md](docs/infinite-canvas.md)

![390×844 菜单](docs/screenshots/390x844-01-menu.png)

## 世界观

2089 年，AI 设施接管了城市，把人类视为必须清除的威胁。抵抗者无法正面摧毁它，只能从设施入口一路向下，切断每一层电源、逼近核心。关掉 AI 设施，人类才有黎明——这是「断电行动」的全部意义。

## 快速开始

```bash
# 在仓库根目录执行
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000/
```

其他等价方式：`npx serve .`、VS Code Live Server 或任意静态托管。**不要用 `file://` 直接打开**：脚本与背景音乐按同源方式加载，`file://` 下会被浏览器拦截。

## 固定种子 Demo（评审 / 录屏 / 截图用）

在 URL 上加参数即可复现同一局、同一布局：

| URL | 行为 |
| --- | --- |
| `http://localhost:8000/?seed=trae-submission` | 菜单显示“固定种子”。此后「开始行动」「换一局」「同种子重开」都使用该种子，刷新页面后新开一局仍是同一张地图。 |
| `http://localhost:8000/?seed=trae-submission&demo=1` | 打开即自动从深度 01 开局；演示模式不写 `localStorage`，不会覆盖本机存档与纪录，刷新后回到同一起点。 |
| 不带参数 | 与正式玩法一致：每次新开一局随机种子。 |

说明：

- 种子允许字母、数字、`.`、`_`、`-`，最长 64 字符；同一种子在任意设备上生成同一张地图（深度、墙体、目标、守卫路线、机关顺序一致）。
- 固定种子只影响「新开一局」，不改变已有存档的继续逻辑；`demo=1` 只跳过本地写入，玩法与正式版一致。
- 调试钩子：`window.__blackout` 暴露 `start()`、`step(秒)`、`teleportForTest(x,y)`、`completeForTest(id)`、`fastDescendForTest(n)`、`failForTest()` 等，用于快速跳场景；`seedInfo` 可查看当前种子状态。

## 玩法

- **目标链**：安检接入点 → 终端 A / B（深度 01 任意顺序；深度 02 起按 HUD 的 1→2→3 顺序，含稳压节点 C）→ 关闭 AI 总电源 → AI 核心闸门开启 → 向南进入更深一层，继续逼近 AI 核心。
- **警戒与软失败**：被红色视野锥扫到会推高警戒；满格先扣 1 点生命、警戒回落到 70–80、1 秒无敌并向附近守卫暴露位置，同一深度内第二次满格扣 2 点生命。生命归零才结束整局。
- **掩体三态**：青色「隐蔽生效」、红色「已被目击」（守卫会追来）、黄色「正在搜索」（守卫记得最后位置）。
- **EMP**：瘫痪范围内守卫数秒，初始 2 次，可被芯片补充；刚满警戒时会短暂锁定。
- **芯片**：每个深度 2 枚——数据芯片加分、EMP 芯片补 1 次 EMP、疾速芯片提供 5 秒加速。
- **得分与连击**：接入、节点、断电、芯片均加分并可叠加倍率（最高 ×3）；被看见或受击清空连击。每段结算时间奖励与无痕奖励。
- **无限深入**：整局只有一张无限画布，地形随玩家流式生成与回收。设施没有底层，只有不断向下的核心防线，深度就是本局进度，没有终点。

## 操作

| 操作 | 桌面 | 移动端 |
| --- | --- | --- |
| 移动 | `WASD` / 方向键 | 右下虚拟摇杆 |
| EMP | `Q` 或左下 EMP 按钮 | 左下 EMP 按钮 |
| 交互 | 进入范围并站定，自动读条 | 同左 |
| 暂停 | `Esc` / 右上暂停按钮 | 右上暂停按钮 |

页面切到后台会自动暂停；音效与音乐开关在暂停面板内。受浏览器自动播放策略限制，音乐需在首次点击/触摸后开始。

## 目录结构

```
.
├── index.html              # 单页结构、内联 SVG 主视觉、按顺序加载 8 个脚本
├── style.css               # HUD、菜单、弹窗、移动端与安全区样式
├── js/
│   ├── config.js           # 全部可调数值（速度、视野、计分、相机、存储键）
│   ├── level.js            # 关卡兜底结构与区域名
│   ├── generator.js        # 随机/种子化地形、目标、守卫路线与签名
│   ├── rules.js            # 规则、碰撞、守卫 AI、警戒、交互、存档校验
│   ├── render.js           # Canvas 渲染、相机、光照、粒子
│   ├── input.js            # 键盘、触控、虚拟摇杆
│   ├── audio.js            # Web Audio 合成音效与自适应音乐
│   └── app.js              # 主循环、HUD、UI 状态、localStorage、固定种子入口
├── assets/audio/           # passing-action.mp3（CC BY 4.0，署名见 CREDITS.md）
├── docs/
│   ├── infinite-canvas.md  # 无限画布与存档格式说明
│   └── screenshots/        # 390×844 / 1280×900 两套提交截图
├── CREDITS.md              # 素材来源、许可与修改记录
└── .nojekyll               # GitHub Pages 跳过 Jekyll 处理
```

模块约定：8 个脚本按 `config → level → rules → generator → render → input → audio → app` 顺序加载，均使用 IIFE 双环境导出（浏览器挂 `window.Blackout*`，Node 走 `module.exports`）。所有可调数值放在 `config.js`。

## GitHub Pages 部署

1. 将 `main` 分支推送到 GitHub。
2. 仓库 **Settings → Pages → Build and deployment**：Source 选 `Deploy from a branch`，Branch 选 `main`，目录选 `/ (root)`，保存。
3. 等待 Actions 完成，访问 `https://xcsweb.github.io/blackout-dawn/`。

无需构建步骤，也无需额外配置：页面使用相对路径，`.nojekyll` 已就位；背景音乐约 0.68 MB，首次进入会随页面加载。

## 截图

[docs/screenshots](docs/screenshots) 提供两套提交截图，每套 10 张：

| 场景 | 390×844 | 1280×900 |
| --- | --- | --- |
| 菜单 | `390x844-01-menu.png` | `1280x900-01-menu.png` |
| 安检接入点 | `390x844-02-access-point.png` | `1280x900-02-access-point.png` |
| 终端 A | `390x844-03-terminal-a.png` | `1280x900-03-terminal-a.png` |
| 终端 B | `390x844-04-terminal-b.png` | `1280x900-04-terminal-b.png` |
| 总电源 | `390x844-05-power-core.png` | `1280x900-05-power-core.png` |
| 段间结算 | `390x844-06-segment-settlement.png` | `1280x900-06-segment-settlement.png` |
| AI 核心闸门开启 | `390x844-07-gate-open.png` | `1280x900-07-gate-open.png` |
| 深度 02 · 稳压 C | `390x844-08-depth02-stabilizer-c.png` | `1280x900-08-depth02-stabilizer-c.png` |
| 深度 02 · 顺序锁定 | `390x844-09-depth02-sequence-lock.png` | `1280x900-09-depth02-sequence-lock.png` |
| 失败中断 | `390x844-10-fail-review.png` | `1280x900-10-fail-review.png` |

截图基于固定种子 `trae-submission` 拍摄，可用上文 URL 复现同一布局；桌面视口下游戏以 520px 宽的竖屏画布居中显示。

## 已知限制

- **无后端与账号**：最高分、最深深度、连击纪录和未结束的一局只存在本机 `localStorage`（键 `blackout-protocol-v1`），换设备或清缓存即丢失。
- **单向深入**：跨段后身后闸门闭合，不能返回上一深度；只保存当前深度的目标状态。
- **竖屏优先**：移动端按 390×844 设计，桌面是居中 520px 宽画布；键盘可操作，但界面仍按手机排布。
- **高 DPR 内部分辨率上限 1.2×**：为稳定 60fps 的画质取舍，DPR 2 下不是全 2× 像素渲染。
- **内存边界**：地形块画布约 15–23 MB 上限，不含 JS heap 与浏览器额外开销；iOS Safari 真机内存压力未实测。
- **音频**：无外部音乐版权外的素材；音乐需用户首次交互后播放，暂停/失败会停止曲目。
- **工程边界**：无构建脚本、自动化测试与 CI；页面加载成功、固定种子复现和截图场景为人工 + headless Chromium 验证。

## 素材与授权

- 背景音乐 “Passing Action” — Kevin MacLeod (incompetech.com)，CC BY 4.0，已做裁剪、响度标准化与自适应播放处理；完整署名与修改记录见 [CREDITS.md](CREDITS.md)。
- 其余地图、角色、图标、粒子与音效均为项目代码实时绘制/合成，主视觉为 `index.html` 内联 SVG。
- 仓库当前**未附带 LICENSE 文件**，正式开源许可待作者确认后补充。
