/* Render caption overlays + end card with headless Chrome (transparent PNGs).
   Usage: node promo/cards.js */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const config = require('./config.js');
const OUT = path.join(ROOT, 'promo/out/cards');
fs.mkdirSync(OUT, { recursive: true });

const W = config.output.width, H = config.output.height;

function captionHTML(c) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:${W}px;height:${H}px;background:transparent}
  body{font-family:"Noto Sans CJK SC","Noto Sans","DejaVu Sans",sans-serif;display:flex;align-items:flex-end;justify-content:center}
  .wrap{position:absolute;left:0;right:0;bottom:410px;padding:0 86px 46px}
  .scrim{position:absolute;left:0;right:0;bottom:300px;height:560px;
    background:linear-gradient(to top,rgba(3,9,14,.82) 0%,rgba(3,9,14,.62) 42%,rgba(3,9,14,0) 100%)}
  .rule{width:64px;height:4px;background:#72f6d2;box-shadow:0 0 18px rgba(114,246,210,.9);margin-bottom:22px}
  .kicker{font-size:26px;letter-spacing:.42em;color:#72f6d2;font-weight:700;margin-bottom:16px}
  .text{font-size:58px;line-height:1.24;color:#f2fffb;font-weight:900;letter-spacing:.02em;
    text-shadow:0 4px 26px rgba(0,0,0,.85),0 0 2px rgba(0,0,0,.9)}
  .sub{margin-top:16px;font-size:24px;color:rgba(190,225,222,.72);font-weight:500;letter-spacing:.06em}
  </style></head><body>
  <div class="scrim"></div>
  <div class="wrap">
    <div class="rule"></div>
    ${c.kicker ? `<div class="kicker">${c.kicker}</div>` : ''}
    <div class="text">${c.text}</div>
    ${c.sub ? `<div class="sub">${c.sub}</div>` : ''}
  </div>
  </body></html>`;
}

function endcardHTML(bg) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:${W}px;height:${H}px;background:#040a10}
  body{font-family:"Noto Sans CJK SC","Noto Sans","DejaVu Sans",sans-serif;position:relative;overflow:hidden}
  .bg{position:absolute;inset:-40px;background:url("file://${bg}") center/cover no-repeat;filter:blur(16px) brightness(.5) saturate(1.1)}
  .veil{position:absolute;inset:0;background:
    radial-gradient(120% 74% at 50% 40%,rgba(4,16,18,.52) 0%,rgba(3,8,12,.88) 52%,rgba(2,6,10,.98) 100%)}
  .grid{position:absolute;inset:0;opacity:.16;background-image:
    linear-gradient(rgba(114,246,210,.35) 1px,transparent 1px),
    linear-gradient(90deg,rgba(114,246,210,.35) 1px,transparent 1px);
    background-size:90px 90px;mask-image:radial-gradient(60% 42% at 50% 47%,#000 0%,transparent 78%)}
  .content{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
  .eyebrow{font-size:24px;letter-spacing:.46em;color:#8fd7cd;font-weight:700;margin-bottom:54px}
  h1{font-size:132px;line-height:1.02;font-weight:900;letter-spacing:.06em;color:#f4fffc;
     text-shadow:0 0 44px rgba(114,246,210,.35),0 10px 60px rgba(0,0,0,.9)}
  h2{font-size:74px;font-weight:900;letter-spacing:.16em;color:#ffd36a;margin-top:18px;
     text-shadow:0 0 34px rgba(255,211,106,.32),0 8px 40px rgba(0,0,0,.85)}
  .line{width:150px;height:3px;margin:56px 0 40px;background:linear-gradient(90deg,transparent,#72f6d2,transparent)}
  .tag{font-size:30px;line-height:1.75;color:rgba(216,241,238,.86);font-weight:500;letter-spacing:.06em}
  .cta{margin-top:64px;font-size:30px;font-weight:800;letter-spacing:.14em;color:#04120f;
       background:#72f6d2;padding:20px 46px;border-radius:999px;box-shadow:0 0 44px rgba(114,246,210,.35)}
  .credits{position:absolute;left:0;right:0;bottom:66px;text-align:center;font-size:19px;line-height:1.75;
       color:rgba(150,190,188,.62);font-weight:500;padding:0 90px}
  .credits b{color:rgba(190,235,230,.8);font-weight:700}
  </style></head><body>
  <div class="bg"></div><div class="veil"></div><div class="grid"></div>
  <div class="content">
    <div class="eyebrow">HUMAN RESISTANCE // 2089</div>
    <h1>断电行动</h1><h2>人类黎明</h2>
    <div class="line"></div>
    <div class="tag">同一座 AI 设施，无尽向南深入。<br>浏览器即开即玩，没有下载，只有下一次潜入。</div>
    <div class="cta">现在开始潜入</div>
  </div>
  <div class="credits">
    Music: <b>Passing Action</b> — Kevin MacLeod (incompetech.com), licensed under <b>CC BY 4.0</b>;<br>
    edited for trim, loop, loudness normalization and adaptive playback.<br>
    <span style="opacity:.75">《断电行动：人类黎明》 · HTML5 Canvas 潜行街机</span>
  </div>
  </body></html>`;
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/opt/google/chrome/chrome', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-color-profile=srgb', '--allow-file-access-from-files'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });

  for (const c of config.captions) {
    await page.setContent(captionHTML(c), { waitUntil: 'load' });
    await new Promise(r => setTimeout(r, 120));
    const file = path.join(OUT, `cap-${c.id}.png`);
    await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: W, height: H } });
    console.log('caption', c.id);
  }

  const bg = path.join(ROOT, config.endcard.bg || 'promo/frames/power/0430.jpg');
  const html = endcardHTML(bg);
  const htmlPath = path.join(OUT, 'endcard.html');
  fs.writeFileSync(htmlPath, html);
  await page.goto('file://' + htmlPath, { waitUntil: 'load' });
  await page.evaluate(() => new Promise(r => { const i = new Image(); i.onload = r; i.onerror = r; i.src = getComputedStyle(document.querySelector('.bg')).backgroundImage.slice(5, -2); }));
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: path.join(OUT, 'endcard.png'), clip: { x: 0, y: 0, width: W, height: H } });
  console.log('endcard');
  await browser.close();
})();
