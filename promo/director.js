/* Page-side director: drives __blackout with scripted beats, logs beat marks + trace.
   Injected into the game page via page.evaluate(fs.readFileSync(...)).

   Beat types:
     walk       {to:[x,y], arrive?, timeout?, unsafe?}  A* path follow, pauses while a guard cone covers the path
     stand      {sec? | until:"expr", timeout?}         hold still (lets auto-interaction run)
     wait       {sec}                                   hold still for a fixed time
     bait       {guard, trigger, timeout}               walk at a guard until it spots you
     empwhennear{guard, radius, timeout}                hold still, EMP once the guard is close
     powerhold  {guard, trigger, radius, timeout}       hold on the power node, EMP if the guard closes in
     emp        {}                                      fire EMP now
*/
(function () {
  window.createDirector = function (b, scenes, fps) {
    const dt = 1 / fps;
    const R = window.BlackoutRules, C = window.BlackoutConfig;
    let beat = -1, clock = 0, beatClock = 0, path = null, repath = 0, finished = false, failedAt = -1;
    let zoomTarget = 1;
    const marks = [], trace = [];
    let powerSeen = false;

    const S = () => b.state;
    const guardOf = id => S().guards.find(g => g.id === id) || null;

    // is world point (x,y) inside some guard's current vision cone?
    function dangerAt(x, y) {
      const s = S();
      for (const g of s.guards) {
        if (g.mode === 'offline' || g.stun > 0) continue;
        const d = Math.hypot(g.x - x, g.y - y);
        if (d > C.guard.vision * (g.mode === 'chase' ? 1.2 : 1)) continue;
        const ang = Math.atan2(y - g.y, x - g.x);
        let diff = Math.abs(((ang - g.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        const half = Math.PI / 4 + (d < 120 ? 0.55 : 0.12);
        if (diff > half) continue;
        if (R.lineBlocked(s, g.x, g.y, x, y, 2)) continue;
        return g;
      }
      return null;
    }

    function enter(i) {
      beat = i; beatClock = 0; path = null; repath = 0; zoomTarget = 1;
      stuckT = 0; nudge = 0; moveTo.lastX = undefined; moveTo.lastY = undefined;
      const sc = scenes[i];
      if (!sc) { finished = true; b.setTestInput(null); return; }
      if (sc.zoom) zoomTarget = sc.zoom;
      marks.push({
        id: sc.id, frame: clock, type: sc.type || 'walk', note: sc.note || '',
        player: [Math.round(S().player.x), Math.round(S().player.y)],
        alert: Math.round(S().alert), score: S().arcade ? S().arcade.score : 0,
        status: S().status,
      });
    }

    function steer(wp) {
      const p = S().player;
      const d = Math.hypot(wp.x - p.x, wp.y - p.y) || 1;
      b.setTestInput({ x: (wp.x - p.x) / d, y: (wp.y - p.y) / d });
    }

    // returns true when arrived
    let stuckT = 0, nudge = 0, nudgeDir = null;
    function moveTo(x, y, arrive, safe) {
      const p = S().player;
      if (dist(x, y) <= (arrive || 26)) { b.setTestInput(null); return true; }
      if (!path || repath <= 0) { path = b.findPath(x, y) || [{ x, y }]; repath = 0.45; }
      repath -= dt;
      while (path.length > 1 && Math.hypot(path[0].x - p.x, path[0].y - p.y) < 26) path.shift();

      // look ahead to the farthest waypoint we can actually walk to in a straight line
      let look = path[0] || { x, y };
      for (let k = path.length - 1; k >= 0; k--) {
        const q = path[k], dq = Math.hypot(q.x - p.x, q.y - p.y);
        if (dq > 30 && dq < 190 && !R.lineBlocked(S(), p.x, p.y, q.x, q.y, 12)) { look = q; break; }
      }

      if (safe) {
        const d = Math.hypot(look.x - p.x, look.y - p.y) || 1;
        const probe = { x: p.x + (look.x - p.x) / d * 46, y: p.y + (look.y - p.y) / d * 46 };
        if (dangerAt(p.x, p.y) || dangerAt(look.x, look.y) || dangerAt(probe.x, probe.y)) {
          b.setTestInput(null);
          return false;
        }
      }

      // anti-stuck: if we barely moved, slide sideways along the wall for a moment
      const moved = Math.hypot(p.x - (moveTo.lastX ?? p.x), p.y - (moveTo.lastY ?? p.y));
      stuckT = moved < 0.9 ? stuckT + dt : 0;
      moveTo.lastX = p.x; moveTo.lastY = p.y;
      if (stuckT > 0.3 && !nudge) {
        const d = Math.hypot(look.x - p.x, look.y - p.y) || 1;
        const ux = (look.x - p.x) / d, uy = (look.y - p.y) / d;
        const a = { x: -uy, y: ux }, cand = [a, { x: uy, y: -ux }];
        const pick = cand.find(v => R.walkableAt(S(), p.x + v.x * 46, p.y + v.y * 46)) || a;
        nudgeDir = pick; nudge = 0.4; stuckT = 0; path = null; repath = 0;
      }
      if (nudge > 0) { nudge -= dt; b.setTestInput(nudgeDir); return false; }
      steer(look);
      return false;
    }

    function cond(sc) {
      if (!sc.until) return false;
      try { return !!new Function('s', 'b', 'return (' + sc.until + ')')(S(), b); } catch (e) { return false; }
    }
    function dist(x, y) { const p = S().player; return Math.hypot(x - p.x, y - p.y); }

    function tick() {
      const s = S();
      if (s && s.status === 'failed' && failedAt < 0) {
        failedAt = clock;
        marks.push({ id: 'FAILED', frame: clock, type: 'fail', alert: Math.round(s.alert), player: [Math.round(s.player.x), Math.round(s.player.y)] });
        finished = true;
      }
      if (!finished && s) {
        const sc = scenes[beat];
        switch (sc && (sc.type || 'walk')) {
          case 'walk':
            if (moveTo(sc.to[0], sc.to[1], sc.arrive, !sc.unsafe) || (sc.timeout && beatClock >= sc.timeout)) enter(beat + 1);
            break;
          case 'stand':
            b.setTestInput(null);
            if (sc.empNear && !sc.empUsed) {
              const g = guardOf(sc.empNear.guard);
              if (g && Math.hypot(g.x - s.player.x, g.y - s.player.y) <= (sc.empNear.radius || 210) &&
                  s.alert >= (sc.empNear.minAlert || 0)) { b.emp(); sc.empUsed = true; }
            }
            if (cond(sc) || (sc.sec != null && beatClock >= sc.sec) || (sc.timeout && beatClock >= sc.timeout)) enter(beat + 1);
            break;
          case 'wait':
            b.setTestInput(null);
            if (beatClock >= (sc.sec || 1)) enter(beat + 1);
            break;
          case 'when':
            // hold still until a timing window opens (expression over `s`/`b`)
            b.setTestInput(null);
            if (cond(sc) || (sc.timeout && beatClock >= sc.timeout)) enter(beat + 1);
            break;
          case 'bait': {
            const g = guardOf(sc.guard);
            if (!g) { enter(beat + 1); break; }
            const p = s.player;
            // step into the guard's cone: target a point ahead of it
            const tx = sc.ahead ? g.x + Math.cos(g.angle) * sc.ahead : g.x;
            const ty = sc.ahead ? g.y + Math.sin(g.angle) * sc.ahead : g.y;
            const d = Math.hypot(tx - p.x, ty - p.y) || 1;
            b.setTestInput({ x: (tx - p.x) / d, y: (ty - p.y) / d });
            if (s.alert >= (sc.trigger || 30) || s.player.visible || (sc.timeout && beatClock >= sc.timeout)) enter(beat + 1);
            break;
          }
          case 'empwhennear': {
            b.setTestInput(null);
            const g = guardOf(sc.guard);
            if (g && Math.hypot(g.x - s.player.x, g.y - s.player.y) <= (sc.radius || 195)) { b.emp(); enter(beat + 1); }
            else if (sc.timeout && beatClock >= sc.timeout) enter(beat + 1);
            break;
          }
          case 'powerhold': {
            b.setTestInput(null);
            const g = guardOf(sc.guard);
            if (g && !sc.empUsed && Math.hypot(g.x - s.player.x, g.y - s.player.y) <= (sc.radius || 190) &&
                (sc.minAlert == null || s.alert >= sc.minAlert)) { b.emp(); sc.empUsed = true; }
            if (s.powerOff || (sc.timeout && beatClock >= sc.timeout)) enter(beat + 1);
            break;
          }
          case 'emp':
            b.emp(); enter(beat + 1); break;
          default:
            b.setTestInput(null);
            if (sc.timeout && beatClock >= sc.timeout) enter(beat + 1);
        }
        if (s.powerOff && !powerSeen) { powerSeen = true; try { b.stopRoundTransitionForTest(); } catch (e) {} }
      }

      b.step(dt);
      const st = S();
      const rz = b.renderer.camera.zoom;
      b.renderer.camera.zoom = rz + (zoomTarget - rz) * 0.08;
      b.renderer.draw(st, dt, 1);

      if (clock % 15 === 0) {
        trace.push({
          f: clock, t: +(clock / fps).toFixed(2), beat: finished ? 'end' : scenes[beat].id,
          x: Math.round(st.player.x), y: Math.round(st.player.y),
          alert: Math.round(st.alert), hp: st.player.health, hidden: !!st.player.hidden,
          cover: st.player.coverState || '-', score: st.arcade.score, status: st.status,
          access: st.access, ta: st.terminals.a, tb: st.terminals.b, off: st.powerOff,
          guards: st.guards.map(g => `${g.id}:${g.mode}:${Math.round(g.x)},${Math.round(g.y)}`).join(' '),
        });
      }
      clock++; beatClock += dt;
    }

    enter(0);
    return {
      tick, marks, trace,
      get finished() { return finished; },
      get frame() { return clock; },
      get beat() { return finished ? 'end' : scenes[beat].id; },
    };
  };
})();
