#!/usr/bin/env node
/*
 * 比赛用真实玩法录屏：从菜单开局，一路连续录制，不切片、不加字幕、不加特效。
 * 仍然用无头 Chrome + window.__blackout 逐帧驱动，画面全部来自真实对局。
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CFG = require('./raw-config.json');
const WORK = CFG.workDir;
const FRAMES = path.join(WORK, 'frames');
const OUT = path.join(ROOT, 'promo', 'out', CFG.output);
const puppeteer = require(process.env.PUPPETEER_PATH || '/tmp/promo-deps/node_modules/puppeteer-core');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png' };
const REHEARSE = process.argv.includes('--rehearse');

function serve(port) {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const p = decodeURIComponent(req.url.split('?')[0]);
      const file = path.join(ROOT, p === '/' ? '/index.html' : p);
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('nf'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(data);
      });
    });
    srv.listen(port, '127.0.0.1', () => resolve(srv));
  });
}

const PORT = 8138;

async function openGame(browser) {
  const page = await browser.newPage();
  await page.setViewport({ width: CFG.cssWidth, height: CFG.cssHeight, deviceScaleFactor: CFG.dpr });
  page.on('pageerror', e => console.error('[page error]', e.message));
  await page.evaluateOnNewDocument(seed => {
    let a = seed >>> 0;
    Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    Date.now = () => 1797000000000;
    window.__vt = 0; window.__rafQueue = [];
    // performance.now 也接到虚拟时钟：否则 startNewRun 里的 last=performance.now()
    // 会拿到真实耗时，与手动时间轴错位，逐帧推进就会被抵消。
    try { performance.now = () => window.__vt; } catch (e) { }
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => { if (window.__manual) { window.__rafQueue.push(cb); return 1; } return orig(cb); };
    window.__manual = true;
  }, CFG.seed);
  await page.goto(CFG.url, { waitUntil: 'load' });
  await page.waitForFunction('window.__gameReady === true', { timeout: 30000 });
  await page.evaluate((W, H, DSF) => {
    const r = window.__blackout.renderer, stage = document.getElementById('stage');
    stage.style.width = W + 'px'; stage.style.height = H + 'px';
    r.W = W; r.H = H; r.dpr = DSF;
    r.canvas.width = Math.round(W * DSF); r.canvas.height = Math.round(H * DSF);
    r.canvas.style.width = W + 'px'; r.canvas.style.height = H + 'px';
    r.ctx.setTransform(DSF, 0, 0, DSF, 0, 0);
    r.baseZoom = r.fitZoom(); r.camera.zoom = r.baseZoom;
    r.measureControls(); r.clampCamera();

    const B = window.__blackout;
    window.__ctl = {
      frame() { window.__vt += 1000 / 30; const q = window.__rafQueue; window.__rafQueue = []; for (const cb of q) cb(window.__vt); },
      mode: 'hold', tx: 0, ty: 0, path: null, repath: 0,
      setMode(mode, tx, ty) { this.mode = mode; this.tx = tx; this.ty = ty; this.path = null; this.repath = 0; },
      tick() {
        const s = B.state;
        if (!s || s.status !== 'playing') { this.frame(); return; }
        if (this.mode === 'goto') {
          if (Math.hypot(s.player.x - this.tx, s.player.y - this.ty) < 22) this.mode = 'hold';
          if (!this.path || !this.path.length || this.repath <= 0) { this.path = B.findPath(this.tx, this.ty); this.repath = 0.45; }
          while (this.path && this.path.length && Math.hypot(this.path[0].x - s.player.x, this.path[0].y - s.player.y) < 20) this.path.shift();
          const wp = this.path && this.path.length ? this.path[0] : null;
          let vx = 0, vy = 1;
          if (wp) { const dx = wp.x - s.player.x, dy = wp.y - s.player.y, L = Math.max(1, Math.hypot(dx, dy)); vx = dx / L; vy = dy / L; }
          B.setTestInput({ x: vx, y: vy });
          this.repath -= 1 / 30;
        } else {
          B.setTestInput({ x: 0, y: 0 });
        }
        this.frame();
      }
    };
  }, CFG.cssWidth, CFG.cssHeight, CFG.dpr);
  return page;
}

(async () => {
  fs.rmSync(FRAMES, { recursive: true, force: true });
  fs.mkdirSync(FRAMES, { recursive: true });
  const srv = await serve(PORT);
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/opt/google/chrome/chrome',
    headless: 'shell',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--font-render-hinting=none', '--mute-audio'],
    defaultViewport: { width: CFG.cssWidth, height: CFG.cssHeight, deviceScaleFactor: CFG.dpr }
  });
  const page = await openGame(browser);

  let frameNo = 0;
  const marks = [];
  const mark = name => marks.push({ name, frame: frameNo, t: +(frameNo / 30).toFixed(2) });

  const state = () => page.evaluate(() => {
    const s = window.__blackout.state;
    if (!s) return { st: 'menu', hp: 3, al: 0, x: 0, y: 0, acc: false, a: false, b: false, c: false, pw: false, sec: 0, emp: [2, 0], ip: 0, g: {} };
    const g = {};
    for (const q of s.guards) g[q.id] = [Math.round(q.x), Math.round(q.y), +q.angle.toFixed(2), q.mode, Math.round(Math.hypot(q.x - s.player.x, q.y - s.player.y))];
    return {
      st: s.status, hp: s.player.health, al: Math.round(s.alert), x: Math.round(s.player.x), y: Math.round(s.player.y),
      acc: s.access, a: s.terminals.a, b: s.terminals.b, c: !!((s.stabilizers || {}).c), pw: s.powerOff, sec: s.sector,
      emp: [s.emp.charges, +(s.emp.cooldown || 0).toFixed(1)], ip: +s.interaction.progress.toFixed(2), g
    };
  });

  let lastHp = 3;
  const track = s => {
    if (s.hp < lastHp) {
      console.log('  !! 掉血 @' + frameNo + ' ' + (frameNo / 30).toFixed(1) + 's -> hp' + s.hp + ' al' + s.al + ' pos(' + s.x + ',' + s.y + ') ' + JSON.stringify(s.g));
      lastHp = s.hp;
    }
    if (frameNo % 150 === 0) console.log('  f' + frameNo + ' ' + (frameNo / 30).toFixed(1) + 's ' + JSON.stringify(s));
  };
  const shot = async () => {
    if (!REHEARSE) await page.screenshot({ path: path.join(FRAMES, String(frameNo).padStart(5, '0') + '.png'), type: 'png', optimizeForSpeed: true });
    frameNo++;
  };
  const tick = async () => { await page.evaluate(() => window.__ctl.tick()); await shot(); };
  const hold = async n => {
    await page.evaluate(() => window.__ctl.setMode('hold'));
    for (let i = 0; i < n; i++) { await tick(); const s = await state(); if (s.st === 'playing') track(s); if (s.st !== 'playing' && s.st !== 'menu') throw new Error('阵亡 @' + frameNo); }
  };
  const go = async (x, y, maxFrames) => {
    await page.evaluate(([x, y]) => window.__ctl.setMode('goto', x, y), [x, y]);
    let used = 0;
    for (let i = 0; i < (maxFrames || 600); i++) {
      used = i;
      await tick();
      const s = await state();
      track(s);
      if (s.st !== 'playing') throw new Error('阵亡 @' + frameNo + ' 目标 ' + x + ',' + y);
      if (Math.hypot(s.x - x, s.y - y) < 24) break;
    }
    await page.evaluate(() => window.__ctl.setMode('hold'));
    if (used > 45) console.log('  leg(' + x + ',' + y + ') ' + used + 'f');
  };
  const until = async (cond, maxFrames, label) => {
    for (let i = 0; i < (maxFrames || 300); i++) {
      await tick();
      const s = await state();
      track(s);
      if (s.st !== 'playing') throw new Error('阵亡 @' + frameNo + ' 等待 ' + (label || ''));
      if (cond(s)) return true;
    }
    throw new Error('超时未满足条件 ' + (label || '') + ' @' + frameNo);
  };

  // ── 0. 菜单 ──
  await hold(CFG.menuFrames);
  mark('menu');
  await page.click('#btn-start');
  await hold(15);
  mark('start');

  // ── 1. 出生舱 → 安检接入点（绕开出生舱上方的 U 形墙） ──
  await go(600, 100); await go(380, 105); await go(380, 520); await go(600, 540);
  mark('accessSpot');
  await until(s => s.acc, 160, 'access1');
  mark('access1');

  // ── 2. 掩体挡视野：守卫走到右端朝右时进掩体，蹲住看它带锥走过 ──
  await until(s => s.g.g1[0] > 690 && Math.abs(s.g.g1[2]) < 0.35, 420, 'g1-right');
  await go(700, 620); await go(900, 632);
  mark('coverIn');
  await hold(CFG.coverHold);
  mark('coverHold');

  // ── 3. 深度 01 目标链：终端 B（右）→ 终端 A（左） ──
  await go(1100, 650); await go(1100, 1000); await go(1020, 1060);
  await until(s => s.b, 220, 'termB1');
  mark('termB1');
  await go(1100, 1310); await go(340, 1310); await go(315, 1160); await go(270, 1100);
  await until(s => s.a, 240, 'termA1');
  mark('termA1');

  // ── 4. EMP 反制：借右侧掩体等巡逻线空档，进电源室后等守卫贴近再 EMP 清场断电 ──
  await go(315, 1160); await go(340, 1310); await go(1100, 1310); await go(1100, 1635);
  await go(950, 1635);
  await until(s => s.g.g5[0] < 650 && Math.cos(s.g.g5[2]) < -0.5, 900, 'g5-left');
  await go(1080, 1660); await go(1080, 1830); await go(700, 1830); await go(600, 2035);
  // 站在总电源交互范围内、两名守卫巡逻区正中，EMP 半径 205 必然同时覆盖 g3 与 g4
  const empResult = await page.evaluate(() => window.__blackout.emp());
  console.log('  EMP fired: ' + JSON.stringify(empResult) + ' ' + JSON.stringify(await state()));
  mark('emp');
  await until(s => s.pw, 240, 'power1');
  mark('power1');
  await hold(CFG.gateHold);

  // ── 5. 断电开门：穿过闸门进入深度 02（同一画布继续向下） ──
  await go(600, 2280); await go(600, 2450);
  await until(s => s.sec === 1, 200, 'sector1');
  mark('depth2');
  await go(600, 2750); await go(660, 2900); await go(740, 2980);

  // ── 6. 深度 02 顺序链：接入点 → 1/3 终端 A → 2/3 稳压 C → 3/3 终端 B ──
  await until(s => s.acc, 200, 'access2');
  mark('access2');
  await go(110, 3040); await go(110, 3400); await go(230, 3400);
  await until(s => s.a, 240, 'termA2');
  mark('termA2');
  await go(110, 3560); await go(360, 3600); await go(360, 3880);
  await until(s => s.c, 280, 'stab2');
  mark('stab2');
  await go(820, 3880); await go(840, 3460); await go(1020, 3460);
  await until(s => s.b, 280, 'termB2');
  mark('termB2');

  // ── 7. 深度 02 总电源：等 y4000 巡逻线让开，穿过后钻进掩体甩掉追击，再贴机器侧进电源间 ──
  await until(s => s.g.g2[0] < 640 && s.g.g5[0] < 640, 420, 'line-clear');
  await go(800, 3460); await go(840, 3900); await go(950, 4150);
  await until(s => s.al < 20, 220, 'calm');
  await go(700, 4150); await go(660, 4370);
  await until(s => s.pw, 320, 'power2');
  mark('power2');
  await hold(CFG.tailFrames);

  const final = await state();
  const info = { frames: frameNo, seconds: +(frameNo / 30).toFixed(2), marks, final };
  fs.writeFileSync(path.join(WORK, 'raw-manifest.json'), JSON.stringify(info, null, 1));
  console.log(JSON.stringify({ seconds: info.seconds, marks: marks.map(m => m.name + '@' + m.t), final }, null, 1));

  if (!REHEARSE) {
    const dur = frameNo / 30;
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    execFileSync('ffmpeg', [
      '-y', '-framerate', '30', '-i', path.join(FRAMES, '%05d.png'),
      '-i', path.join(ROOT, CFG.music.file),
      '-filter_complex', `[0:v]format=yuv420p[v];[1:a]apad=whole_dur=${dur},atrim=0:${dur},volume=-1dB[a]`,
      '-map', '[v]', '-map', '[a]',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1', '-g', '60',
      '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-t', String(dur),
      '-movflags', '+faststart', OUT
    ], { stdio: ['ignore', 'inherit', 'inherit'] });
    console.log('encoded', OUT, (fs.statSync(OUT).size / 1048576).toFixed(2) + 'MB');
  }
  await browser.close();
  srv.close();
})().catch(async e => { console.error(e.message); process.exit(1); });
