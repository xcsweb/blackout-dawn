#!/usr/bin/env node
/*
 * 按 config.json + manifest.json 组片：
 *  1) 用采集帧切片，按节拍决定每段长度
 *  2) Chrome 渲染中文字幕 PNG（透明底）
 *  3) compose.py 合成带字幕/结尾卡的 PNG 序列
 *  4) ffmpeg 编码 H.264 + AAC + faststart
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const puppeteer = require(process.env.PUPPETEER_PATH || '/tmp/promo-deps/node_modules/puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const CONFIG = require('./config.json');
const WORK = CONFIG.capture.workDir;
const FRAMES = path.join(WORK, 'frames');
const SEQ = path.join(WORK, 'seq');
const AUDIO = path.join(ROOT, CONFIG.music.file);
const OUT = path.join(ROOT, 'promo', 'out', 'blackout-dawn-dev29-promo-1080x1920.mp4');

const manifest = JSON.parse(fs.readFileSync(path.join(WORK, 'manifest.json'), 'utf8'));
const framePath = n => path.join(FRAMES, String(n).padStart(5, '0') + '.png');
const segByName = name => {
  const seg = manifest.segments.find(s => s.name === name);
  if (!seg) throw new Error('missing segment: ' + name);
  return seg;
};

// —— 1. 解析切片 ——
const cuts = [];
for (const cut of CONFIG.cuts) {
  if (cut.endcard) { cuts.push({ ...cut, start: null, frames: cut.frames }); continue; }
  const seg = segByName(cut.segment);
  let start;
  if (cut.anchor) {
    const marker = manifest.markers[cut.anchor];
    if (marker === undefined) throw new Error('missing marker: ' + cut.anchor);
    start = marker - (cut.frames - (cut.post || 0));
  } else {
    start = seg.start + (cut.offset || 0);
  }
  const segEnd = seg.start + seg.count;
  if (start < seg.start) throw new Error(`${cut.id} 起点越界: ${start} < ${seg.start}`);
  if (start + cut.frames > segEnd) throw new Error(`${cut.id} 终点越界: ${start + cut.frames} > ${segEnd}`);
  cuts.push({ ...cut, start });
}

const total = cuts.reduce((a, c) => a + c.frames, 0);
if (total !== CONFIG.spec.totalFrames) throw new Error(`总帧数 ${total} != ${CONFIG.spec.totalFrames}`);

// —— 2. 字幕 PNG + 结尾卡 ——
async function renderOverlays() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/opt/google/chrome/chrome',
    headless: 'shell',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--font-render-hinting=none'],
    defaultViewport: { width: 1080, height: 1920, deviceScaleFactor: 1 }
  });
  const files = [];
  for (let i = 0; i < CONFIG.captions.length; i++) {
    const page = await browser.newPage();
    const url = 'file://' + path.join(__dirname, 'caption.html') + '?t=' + encodeURIComponent(CONFIG.captions[i].text);
    await page.goto(url, { waitUntil: 'load' });
    await new Promise(r => setTimeout(r, 120));
    const file = path.join(WORK, `cap-${i}.png`);
    await page.screenshot({ path: file, omitBackground: true });
    files.push(file);
    await page.close();
  }
  const card = await browser.newPage();
  await card.goto('file://' + path.join(__dirname, 'endcard.html'), { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 500));
  await card.screenshot({ path: path.join(WORK, 'endcard.png') });
  await card.close();
  await browser.close();
  return files;
}

// —— 3. 合成计划 ——
function buildPlan(capFiles) {
  const frames = [];
  const endcard = path.join(WORK, 'endcard.png');
  for (const cut of cuts) {
    for (let i = 0; i < cut.frames; i++) {
      if (cut.endcard) { frames.push({ src: endcard, caps: [] }); continue; }
      frames.push({ src: framePath(cut.start + i), caps: [] });
    }
  }
  const capWindows = CONFIG.captions.map((c, i) => ({ file: capFiles[i], start: c.start, end: c.start + c.frames }));
  for (const w of capWindows) {
    for (let f = Math.max(0, w.start); f < Math.min(frames.length, w.end); f++) {
      const local = f - w.start;
      const len = w.end - w.start;
      const fin = Math.min(1, local / 8);
      const fout = Math.min(1, (len - local) / 8);
      const alpha = Math.max(0, Math.min(fin, fout));
      const dy = Math.round((1 - Math.min(1, fin)) * 18);
      frames[f].caps.push({ file: w.file, alpha, dy });
    }
  }
  return { outDir: SEQ, frames };
}

// —— 4. 编码 ——
function encode() {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const dur = CONFIG.spec.durationSeconds;
  const args = [
    '-y', '-framerate', String(CONFIG.spec.fps), '-i', path.join(SEQ, '%05d.png'),
    '-i', AUDIO,
    '-filter_complex', `[0:v]scale=${CONFIG.spec.width}:${CONFIG.spec.height},format=yuv420p[v];[1:a]apad=whole_dur=${dur},atrim=0:${dur}[a]`,
    '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-profile:v', 'high', '-level', '4.1', '-g', '60',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '44100',
    '-r', String(CONFIG.spec.fps), '-t', String(dur),
    '-movflags', '+faststart', OUT
  ];
  execFileSync('ffmpeg', args, { stdio: ['ignore', 'inherit', 'inherit'] });
}

(async () => {
  console.log('cuts:', cuts.map(c => `${c.id}[${c.start},+${c.frames}]`).join(' '));
  const capFiles = await renderOverlays();
  const plan = buildPlan(capFiles);
  fs.writeFileSync(path.join(WORK, 'plan.json'), JSON.stringify({ outDir: plan.outDir, frames: plan.frames }));
  execFileSync('/tmp/venv/bin/python', [path.join(__dirname, 'compose.py'), path.join(WORK, 'plan.json')], { stdio: 'inherit' });
  encode();
  const size = fs.statSync(OUT).size;
  console.log(JSON.stringify({ out: OUT, bytes: size, mb: (size / 1048576).toFixed(1), frames: total }), null, 1);
})();
