/* Dry run: simulate every take without screenshots, print beats + trace.
   Usage: node promo/dryrun.js [takeId] [--trace] */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const config = require('./config.js');
const DIRECTOR = fs.readFileSync(path.join(__dirname, 'director.js'), 'utf8');

(async () => {
  const args = process.argv.slice(2);
  const wantTrace = args.includes('--trace');
  const only = args.filter(a => !a.startsWith('--'));
  const browser = await puppeteer.launch({
    executablePath: '/opt/google/chrome/chrome', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-color-profile=srgb'],
  });
  for (const take of config.takes) {
    if (take.kind === 'menu') continue;
    if (only.length && !only.includes(take.id)) continue;
    const page = await browser.newPage();
    await page.setViewport({ width: config.viewport.width, height: config.viewport.height, deviceScaleFactor: 1 });
    page.on('pageerror', e => console.error(`[${take.id}] pageerror`, e.message));
    await page.goto(config.url, { waitUntil: 'networkidle0' });
    await page.waitForFunction('window.__gameReady === true');
    await page.evaluate(DIRECTOR);
    const out = await page.evaluate((config, take) => {
      const b = window.__blackout;
      window.requestAnimationFrame = () => 0;
      const setup = take.setup || {};
      b.loadFloorForTest(setup.floor || 1, config.seed, { fresh: true, classic: true });
      for (const id of setup.complete || []) { try { b.completeForTest(id); } catch (e) {} }
      if (setup.teleport) { try { b.teleportForTest(setup.teleport[0], setup.teleport[1]); } catch (e) { const n = window.BlackoutRules.nearestWalkable(b.state, setup.teleport[0], setup.teleport[1]); if (n) b.teleportForTest(n.x, n.y); } }
      b.stopRoundTransitionForTest();
      const dir = window.createDirector(b, take.scenes, config.capture.fps);
      let n = 0;
      while (!dir.finished && n < config.capture.fps * (take.maxSeconds || 30)) { dir.tick(); n++; }
      return { marks: dir.marks, trace: dir.trace, frames: n, status: b.state.status, hp: b.state.player.health, score: b.state.arcade.score };
    }, config, take);
    console.log(`\n=== ${take.id}: ${out.frames} frames (${(out.frames / config.capture.fps).toFixed(1)}s) status=${out.status} hp=${out.hp} score=${out.score}`);
    for (const m of out.marks) console.log(`  ${String(m.frame).padStart(4)} ${(m.frame / config.capture.fps).toFixed(2).padStart(6)}  ${m.id.padEnd(12)} ${m.type.padEnd(9)} (${m.player[0]},${m.player[1]}) alert ${m.alert} score ${m.score}`);
    if (wantTrace) for (const r of out.trace) console.log(`   ${String(r.f).padStart(4)} ${r.beat.padEnd(11)} ${String(r.x).padStart(4)},${String(r.y).padStart(4)} al ${String(r.alert).padStart(3)} hp${r.hp} ${r.hidden ? 'hid' : '   '} ${String(r.cover).padEnd(8)} sc ${String(r.score).padStart(4)} | ${r.guards}`);
    await page.close();
  }
  await browser.close();
})();
