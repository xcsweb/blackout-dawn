/* Capture: shoot every take with headless Chrome, frame by frame, from the real game.
   Usage: node promo/capture.js [takeId ...] */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const config = require('./config.js');
const DIRECTOR = fs.readFileSync(path.join(__dirname, 'director.js'), 'utf8');
const CHROME = '/opt/google/chrome/chrome';

const outRoot = path.join(ROOT, config.capture.outDir);

async function shootTake(browser, take) {
  const page = await browser.newPage();
  await page.setViewport({ width: config.viewport.width, height: config.viewport.height, deviceScaleFactor: config.viewport.dpr });
  page.on('pageerror', e => console.error(`[${take.id}] pageerror`, e.message));
  await page.goto(config.url, { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__gameReady === true', { timeout: 20000 });

  const maxFrames = Math.round((take.maxSeconds || 30) * config.capture.fps);
  if (take.kind === 'menu') {
    const frames = take.frames || 60;
    const dir = path.join(outRoot, take.id);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    for (let i = 0; i < frames; i++) {
      await page.screenshot({ path: path.join(dir, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: config.capture.quality });
    }
    await page.close();
    return { id: take.id, frames, marks: [], trace: [] };
  }

  await page.evaluate(DIRECTOR);
  const info = await page.evaluate((config, take) => {
    const b = window.__blackout;
    window.requestAnimationFrame = () => 0;
    const setup = take.setup || {};
    b.loadFloorForTest(setup.floor || 1, config.seed, { fresh: true, classic: true });
    for (const id of setup.complete || []) { try { b.completeForTest(id); } catch (e) { console.error('complete ' + id + ': ' + e.message); } }
    if (setup.teleport) { try { b.teleportForTest(setup.teleport[0], setup.teleport[1]); } catch (e) { const n = window.BlackoutRules.nearestWalkable(b.state, setup.teleport[0], setup.teleport[1]); if (n) b.teleportForTest(n.x, n.y); } }
    b.stopRoundTransitionForTest();
    b.renderer.camera.zoom = 1;
    b.renderer.draw(b.state, 0, 1);
    window.__dir = window.createDirector(b, take.scenes, config.capture.fps);
    window.__capTick = () => { window.__dir.tick(); return window.__dir.finished; };
    return { ok: true, status: b.state.status };
  }, config, take);

  const dir = path.join(outRoot, take.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  let i = 0;
  for (; i < maxFrames; i++) {
    const done = await page.evaluate(() => window.__capTick());
    await page.screenshot({ path: path.join(dir, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: config.capture.quality });
    if (i % 60 === 0) process.stdout.write(`\r  ${take.id}: frame ${i}`);
    if (done) { i++; break; }
  }
  const report = await page.evaluate(() => ({
    marks: window.__dir.marks, trace: window.__dir.trace,
    status: window.__blackout.state.status, score: window.__blackout.state.arcade.score,
    access: window.__blackout.state.access,
    ta: window.__blackout.state.terminals.a, tb: window.__blackout.state.terminals.b,
    off: window.__blackout.state.powerOff, hp: window.__blackout.state.player.health,
  }));
  fs.writeFileSync(path.join(dir, 'marks.json'), JSON.stringify(report, null, 1));
  await page.close();
  console.log(`\r  ${take.id}: ${i} frames, status=${report.status}, hp=${report.hp}, score=${report.score}, access=${report.access} a=${report.ta} b=${report.tb} off=${report.off}`);
  return { id: take.id, frames: i, ...report };
}

(async () => {
  const only = process.argv.slice(2);
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-color-profile=srgb', '--hide-scrollbars'],
  });
  const summary = [];
  for (const take of config.takes) {
    if (only.length && !only.includes(take.id)) continue;
    summary.push(await shootTake(browser, take));
  }
  fs.writeFileSync(path.join(ROOT, config.capture.outDir, 'summary.json'), JSON.stringify(summary, null, 1));
  await browser.close();
  console.log('\n--- marks ---');
  for (const s of summary) {
    console.log(`${s.id} (${s.frames} frames)`);
    for (const m of s.marks) console.log(`   ${String(m.frame).padStart(4)}  ${m.id.padEnd(12)} ${m.type.padEnd(9)} (${m.player[0]},${m.player[1]}) alert ${m.alert} score ${m.score}`);
  }
})();
