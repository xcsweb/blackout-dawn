#!/usr/bin/env node
/*
 * 真实对局采集：无头 Chrome 载入 index.html，用 window.__blackout 逐帧驱动，
 * 每帧截图存为 PNG，并记录关键时刻（读条完成 / 断电 / 进入下一层 / 被抓 / EMP）。
 * 不修改游戏源码；只把 rAF 换成手动时钟，并按 1080x1920 目标放大画布。
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CONFIG = require('./config.json');
const CAP = CONFIG.capture;
const WORK = CAP.workDir;
const FRAME_DIR = path.join(WORK, 'frames');
const puppeteer = require(process.env.PUPPETEER_PATH || '/tmp/promo-deps/node_modules/puppeteer-core');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

function serve(port) {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const p = decodeURIComponent(req.url.split('?')[0]);
      const file = path.join(ROOT, p === '/' ? '/index.html' : p);
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(data);
      });
    });
    srv.listen(port, '127.0.0.1', () => resolve(srv));
  });
}

const PORT = 8137;
const REHEARSE = process.argv.includes('--rehearse');

async function openGame(browser) {
  const page = await browser.newPage();
  await page.setViewport({ width: CAP.cssWidth, height: CAP.cssHeight, deviceScaleFactor: CAP.dpr });
  page.on('pageerror', e => console.error('[page error]', e.message));

  // 固定世界：Math.random 与 Date.now 都换成确定值，保证每次采集同一张地图。
  await page.evaluateOnNewDocument(seed => {
    let a = seed >>> 0;
    Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    Date.now = () => 1797000000000;
    // 手动时钟：接管 rAF，逐帧驱动。
    window.__vt = 0; window.__rafQueue = [];
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => { if (window.__manual) { window.__rafQueue.push(cb); return 1; } return orig(cb); };
    window.__manual = true;
  }, CAP.seed);

  await page.goto(CAP.url, { waitUntil: 'load' });
  await page.waitForFunction('window.__gameReady === true', { timeout: 30000 });

  // 把舞台/画布放大到 1080x1920 的 1:1 像素，HUD 同步高 DPI。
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
    const ctl = window.__ctl = {
      frame() { window.__vt += 1000 / 30; const q = window.__rafQueue; window.__rafQueue = []; for (const cb of q) cb(window.__vt); },
      advance(n) { for (let i = 0; i < n; i++) this.frame(); },
      mode: 'hold', tx: 0, ty: 0, path: null, repath: 0,
      setMode(mode, tx, ty) { this.mode = mode; this.tx = tx; this.ty = ty; this.path = null; this.repath = 0; },
      tick() {
        const s = B.state;
        if (!s || s.status !== 'playing') { this.frame(); return; }
        if (this.mode === 'goto') {
          if (Math.hypot(s.player.x - this.tx, s.player.y - this.ty) < 20) this.mode = 'hold';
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
      },
      place(x, y) {
        const offs = [[0, 0], [0, -20], [0, -34], [0, 20], [0, 34], [-24, 0], [24, 0], [0, -48], [0, 48], [-40, 0], [40, 0]];
        for (const [dx, dy] of offs) { try { B.teleportForTest(x + dx, y + dy); return { x: x + dx, y: y + dy }; } catch (e) { } }
        throw new Error('no walkable near ' + x + ',' + y);
      },
      placeNear(node) {
        return this.place(node.x, node.y);
      },
      node(t) {
        const s = B.state, L = s.level;
        if (t === 'access') return L.terminals.find(n => n.kind === 'access');
        if (t === 'power') return L.terminals.find(n => n.kind === 'power');
        if (t === 'c') return (L.stabilizers || [])[0];
        if (t === 'gate') return { x: L.gate.centerX, y: L.gate.exitY + 60 };
        return L.terminals.find(n => n.id === t);
      }
    };
  }, CAP.cssWidth, CAP.cssHeight, CAP.dpr);

  return page;
}

const shotFile = (i) => path.join(FRAME_DIR, String(i).padStart(5, '0') + '.png');

async function main() {
  fs.rmSync(FRAME_DIR, { recursive: true, force: true });
  fs.mkdirSync(FRAME_DIR, { recursive: true });

  const srv = await serve(PORT);
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/opt/google/chrome/chrome',
    headless: 'shell',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--font-render-hinting=none', '--mute-audio'],
    defaultViewport: { width: CAP.cssWidth, height: CAP.cssHeight, deviceScaleFactor: CAP.dpr }
  });

  const page = await openGame(browser);
  await page.click('#btn-start');

  const manifest = { fps: CONFIG.spec.fps, width: CONFIG.spec.width, height: CONFIG.spec.height, segments: [], markers: {}, frames: 0 };
  let frameNo = 0;
  let currentSegment = null;

  const state = () => page.evaluate(() => {
    const s = window.__blackout.state;
    return { access: s.access, a: s.terminals.a, b: s.terminals.b, c: s.stabilizers.c, powerOff: s.powerOff, sector: s.sector, depth: s.depth, hp: s.player.health, alert: Math.round(s.alert), status: s.status, x: Math.round(s.player.x), y: Math.round(s.player.y), g1: (()=>{const g=s.guards.find(x=>x.id==='g1');return g?[Math.round(g.x),Math.round(g.y),+g.angle.toFixed(2),g.mode]:null;})(), emp: [s.emp.charges, +(s.emp.cooldown||0).toFixed(1)], gs: s.guards.map(g => [g.id, Math.round(g.x), Math.round(g.y), g.mode, +(g.stun||0).toFixed(1)]), ip: +s.interaction.progress.toFixed(2), iid: s.interaction.id, held: s.interaction.held, lock: s.lockReason, sp: +Math.hypot(s.player.vx, s.player.vy).toFixed(1) };
  });

  // 帧级监测：自动记录关键时刻
  const watch = async () => {
    const s = await state();
    if (s.hp < 3 && manifest.markers.grab === undefined) manifest.markers.grab = frameNo;
    if (s.access && manifest.markers.access0 === undefined) manifest.markers.access0 = frameNo;
    if (s.a && !s.c && manifest.markers.a0 === undefined) manifest.markers.a0 = frameNo;
    if (s.b && !s.c && manifest.markers.b0 === undefined) manifest.markers.b0 = frameNo;
    if (s.c && manifest.markers.c1 === undefined && s.sector === 1) manifest.markers.c1 = frameNo;
    if (s.a && s.sector === 1 && manifest.markers.a1 === undefined) manifest.markers.a1 = frameNo;
    if (s.b && s.sector === 1 && manifest.markers.b1 === undefined) manifest.markers.b1 = frameNo;
    if (s.access && s.sector === 1 && manifest.markers.access1 === undefined) manifest.markers.access1 = frameNo;
    if (s.powerOff && s.sector === 0 && manifest.markers.power0 === undefined) manifest.markers.power0 = frameNo;
    if (s.powerOff && s.sector === 1 && manifest.markers.power1 === undefined) manifest.markers.power1 = frameNo;
    if (s.sector === 1 && manifest.markers.sector1 === undefined) manifest.markers.sector1 = frameNo;
    if (s.sector === 2 && manifest.markers.sector2 === undefined) manifest.markers.sector2 = frameNo;
    if (s.status !== 'playing') manifest.markers.failed = frameNo;
    return s;
  };

  const record = async (name, frames, opts) => {
    opts = opts || {};
    const segStart = frameNo;
    manifest.segments.push({ name, start: segStart, count: frames });
    currentSegment = name;
    for (let i = 0; i < frames; i++) {
      await page.evaluate(() => window.__ctl.tick());
      if (!REHEARSE) await page.screenshot({ path: shotFile(frameNo), type: 'png', optimizeForSpeed: true });
      frameNo++;
      const s = await watch();
      if (s.status !== 'playing') throw new Error(`在第 ${frameNo} 帧阵亡（segment ${name}），采集作废`);
      if (i % 30 === 0) console.log(`  [${name}] f${i} hp${s.hp} alert${s.alert} y${s.y} acc${s.access?1:0}a${s.a?1:0}b${s.b?1:0}c${s.c?1:0} power${s.powerOff ? 1 : 0} sector${s.sector} emp=${JSON.stringify(s.emp)} gs=${JSON.stringify(s.gs)}`);
    }
    return frameNo - segStart;
  };

  const recordUntil = async (name, max, cond, post) => {
    const segStart = frameNo;
    let fired = false, extra = 0;
    for (let i = 0; i < max; i++) {
      await page.evaluate(() => window.__ctl.tick());
      if (!REHEARSE) await page.screenshot({ path: shotFile(frameNo), type: 'png', optimizeForSpeed: true });
      frameNo++;
      const s = await watch();
      if (s.status !== 'playing') throw new Error(`在第 ${frameNo} 帧阵亡（segment ${name}），采集作废`);
      if (i % 30 === 0) console.log(`  [${name}] f${i} hp${s.hp} alert${s.alert} y${s.y} emp=${JSON.stringify(s.emp)} gs=${JSON.stringify(s.gs)}`);
      if (!fired) { if (cond(s)) fired = true; }
      else { extra++; if (extra >= post) break; }
    }
    manifest.segments.push({ name, start: segStart, count: frameNo - segStart });
  };

  const settle = async (max) => {
    for (let i = 0; i < max; i++) {
      const s = await state();
      if (s.alert <= 12 && s.status === 'playing') return i;
      await page.evaluate(() => window.__ctl.tick());
      frameNo++;
    }
    return max;
  };

  const fast = async n => { await page.evaluate(n => window.__ctl.advance(n), n); };
  const holdFast = async n => { await page.evaluate(n => { window.__ctl.setMode('hold'); window.__ctl.advance(n); }, n); };
  const gotoFast = async (x, y, max) => { await page.evaluate(([x, y, max]) => { window.__ctl.setMode('goto', x, y); for (let i = 0; i < max; i++) { window.__ctl.tick(); const s = window.__blackout.state; if (Math.hypot(s.player.x - x, s.player.y - y) < 20) break; } window.__ctl.setMode('hold'); }, [x, y, max]); };
  const place = async (x, y) => page.evaluate(([x, y]) => window.__ctl.place(x, y), [x, y]);
  const placeNode = async t => page.evaluate(t => window.__ctl.placeNear(window.__ctl.node(t)), t);
  const setMode = async (mode, x, y) => page.evaluate(([m, x, y]) => window.__ctl.setMode(m, x, y), [mode, x, y]);
  const waitFor = async (expr, max) => page.evaluate(([expr, max]) => {
    const S = window.__blackout.state;
    const fn = new Function('S', 'g', 'return (' + expr + ')');
    for (let i = 0; i < max; i++) {
      if (S.status !== 'playing') throw new Error('等待期间阵亡');
      if (fn(S, id => S.guards.find(x => x.id === id))) return i;
      window.__ctl.tick();
    }
    return -1;
  }, [expr, max]);

  // ── 0. 让出生点教学提示自然过期（真实计时器），再开始表演 ──
  await holdFast(CAP.settleTutorialFrames);
  await new Promise(r => setTimeout(r, 6200));

  // ── 1. 开场：从出生点走下走廊 → 站上安检接入点读完条（同一张画布，镜头跟随） ──
  await page.evaluate(() => { const n = window.__ctl.node('access'); window.__ctl.setMode('goto', n.x, n.y); });
  await record('open', 200);
  console.log('   after open:', JSON.stringify(await state()));

  // ── 2. 掩体 / 墙体切断视野锥：等守卫走到路线端点，再把玩家藏在掩体后 ──
  await waitFor("g('g1').x < 500 && Math.abs(g('g1').angle) > 2.9", 800);
  await place(810, 694);
  await holdFast(2);
  await record('cover', 170);

  // ── 3. 终端 A / 终端 B 读条 ──
  await placeNode('a');
  await settle(60);
  await record('a0', 100);
  console.log('   after a0:', JSON.stringify(await state()));
  await placeNode('b');
  await settle(60);
  await record('b0', 100);
  console.log('   after b0:', JSON.stringify(await state()));

  // ── 4. 被发现：先撤到安全处等守卫折返，再站到巡逻线上被抓伤 ──
  await place(600, 220);
  await waitFor("g('g1').x < 505 && Math.abs(g('g1').angle) > 2.9", 900);
  await place(1000, 775);
  await recordUntil('spotted', 260, s => s.hp < 3, 24);
  await page.screenshot({ path: path.join(WORK, 'still-spotted.png') });

  // ── 6. EMP：紧接追捕，释放后向下撤离 ──
  await page.evaluate(() => window.__blackout.emp());
  manifest.markers.emp = frameNo;
  await setMode('goto', 780, 1240);
  await record('emp', 136);

  // ── 7. 总电源断电 + 闸门开启：等 EMP 冷却并在安全相位瞬移进电源室清场读条 ──
  await place(920, 1490);
  const phaseWait = await waitFor("(() => { const G = id => S.guards.find(x => x.id === id); const g3 = G('g3'), g4 = G('g4'), g5 = G('g5'); if (!g3 || !g4 || !g5) return false; const near = g => Math.hypot(g.x - 600, g.y - 1970) < 202; return S.emp.charges > 0 && S.emp.cooldown <= 0 && near(g3) && near(g4) && Math.hypot(g5.x - 600, g5.y - 1970) < 202; })()", 2400);
  console.log('   power phase wait:', phaseWait);
  if (phaseWait < 0) throw new Error('电源室相位窗口未等到');
  await placeNode('power');
  await holdFast(3);
  await page.evaluate(() => window.__blackout.emp());
  await record('power0', 200);

  // ── 8. 穿过闸门下潜到深度 02（断电后守卫离线，闸门开启） ──
  await place(600, 1950);
  await holdFast(2);
  await setMode('goto', 600, 2950);
  await record('descend', 150);

  // ── 8. 深度 02 顺序链：接入 → 1/3 A → 2/3 稳压 C → 3/3 B ──
  await placeNode('access');
  await settle(90);
  await record('access1', 110);
  await placeNode('a');
  await settle(60);
  await record('a1', 100);
  await placeNode('c');
  await settle(60);
  await record('c1', 110);
  await placeNode('b');
  await settle(60);
  await record('b1', 100);

  // ── 9. 深度 02 断电、闸门 、继续下潜到深度 03 ──
  await placeNode('power');
  await holdFast(8);
  await record('power1', 200);
  await place(600, 4540);
  await holdFast(6);
  await setMode('goto', 600, 5040);
  await record('descend2', 150);

  manifest.frames = frameNo;
  const finalState = await page.evaluate(() => {
    const s = window.__blackout.state;
    return { sector: s.sector, depth: s.depth, hp: s.player.health, status: s.status, time: Math.round(s.time), runSeed: s.runSeed };
  });
  manifest.final = finalState;
  fs.writeFileSync(path.join(WORK, 'manifest.json'), JSON.stringify(manifest, null, 1));

  // ── 10. 结尾卡：用同一个 Chrome 渲染 HTML 版式 ──
  const cardPage = await browser.newPage();
  await cardPage.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
  await cardPage.goto('file://' + path.join(__dirname, 'endcard.html'), { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 700));
  await cardPage.screenshot({ path: path.join(WORK, 'endcard.png') });

  console.log(JSON.stringify({ frames: frameNo, markers: manifest.markers, final: finalState, segments: manifest.segments.map(s => [s.name, s.start, s.count]) }, null, 1));

  await browser.close(); srv.close();
}

main().catch(e => { console.error(e); process.exit(1); });
