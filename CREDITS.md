# 素材与授权记录

## 原创 / 本项目生成

- 开始页主视觉 `#menu-art`：2026-12-08 由本项目直接编写的内联 SVG 原创几何场景，源文件为 `index.html`；包含 AI 核心、设施透视、休眠舱、守卫者与灯光，不使用外部图片，不参与地图碰撞。
- 游戏内地图、墙体、角色、守卫、终端、掩体、休眠舱、粒子与图标：由 `js/render.js`、`js/level.js` 等代码实时绘制。
- R2-F10 后已移除来源/许可无法核验的 `assets/menu-keyart.jpg` 与 `assets/menu-keyart.webp`；当前运行版本不再请求或分发这两张图。
- 交互提示音、EMP/完成/断电音效、心跳与警报：由 `js/audio.js` 与 `js/app.js` 使用 Web Audio 振荡器程序合成，无外部警报采样。受击、失败、追捕和断电警报带节流与释放音；音效开关独立于音乐开关。
- 背景音乐的低通、音量和播放速率自适应由本项目 `js/audio.js` 实现：探索时较暗、较克制，怀疑/追捕时逐渐明亮并加速；暂停、失败、结算和首页停止曲目，下一层恢复。

## 外部素材

### 背景音乐：Passing Action

- **作品**：Passing Action
- **作者**：Kevin MacLeod
- **来源**：[Incompetech 曲目页](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100117&Search=Search)；下载介绍页：[FreeMusicBG](https://freemusicbg.com/passing-action/)
- **许可**：Incompetech 官方当前曲目页采用 [Creative Commons Attribution 4.0 International（CC BY 4.0）](https://creativecommons.org/licenses/by/4.0/)；第三方介绍页曾记录 CC BY 3.0。两版均允许复制、改编及并入商业/非商业游戏，本项目按官方现行 4.0 署名。
- **使用范围**：本游戏网页背景音乐；按许可要求保留作者、标题、来源/许可链接与修改说明。
- **修改**：去掉源文件内嵌封面，转为 44.1kHz 立体声 MP3；R10 后裁去首尾静音（使用约 4.05–48.72 秒区间），加入 0.18 秒淡入与 0.30 秒淡出，循环文件约 44.67 秒。2026-12-08 为改善手机端可听度重新编码为 128kbps，并进行 EBU R128 响度标准化（目标 -16 LUFS、真峰值上限 -1.5 dBTP）；成品实测约 -16.6 LUFS、-1.6 dBTP。游戏内实时调整音量、低通滤波与播放速率；未将音乐单独作为音乐曲目再发行或主张权利。
- **署名文本**：`Passing Action — Kevin MacLeod (incompetech.com), licensed under CC BY 4.0; edited for loop, loudness normalization and adaptive playback.`
- **本地文件**：`assets/audio/passing-action.mp3`（约 0.68 MB，页面实际加载）；原始下载文件已移除以减小项目体积。

### 未采用来源说明

- Mixkit 的 Stock Music Free License 明确不允许将其音乐用于 video games，因此即使可免费下载，也没有用于本游戏。来源：[Mixkit License](https://mixkit.co/license/#musicFree)。

## 字体

界面使用设备系统字体栈：`PingFang SC`、`Microsoft YaHei`、`system-ui`、`sans-serif`。字体文件未随游戏打包。

## 后续新增素材要求

任何后续引入的图片、音频、字体或代码素材，必须在此记录：作品名、作者、来源 URL、许可、修改内容和使用范围。“免费下载”不等于可商用；不得在未核实授权时移除所需署名。
