'use strict';
// 汇总 capture.mjs / logic-probe.cjs 的原始采样，输出可直接引用的 summary.json。
const fs = require('fs');
const path = require('path');
const DIR = __dirname;
const VP = ['390x600', '390x844', 'desktop-1280x900'];

const read = f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const logic = read('logic-report.json');
const out = {meta: {seed: logic.meta.seed, version: logic.meta.version, radii: logic.meta.radii}, viewports: {}, objectiveMismatch: logic.objectives.map(o => ({sector: o.sector, rows: o.rows.filter(r => !r.match).map(r => ({step: r.step, hud: r.hud, arrow: r.arrowSource}))})), gate: logic.gate[0]};

for (const vp of VP) {
  const shots = read(`shots-${vp}.json`);
  const sweep = read(`sweep-${vp}.json`).sweep;
  const rows = shots.records.map(r => {
    const labels = r.labels.map(l => l.id);
    const drawnTexts = (r.texts || []).map(t => t.t);
    return {
      file: r._file, note: r._note,
      objective: r.objective.id, hud: r.hud.title, detail: r.hud.detail,
      near: r.near && {id: r.near.id, locked: r.near.locked, reason: r.near.reason, distance: r.near.distance},
      interact: r.interact.visible && {label: r.interact.label, key: r.interact.key, progress: r.interact.progressWidth},
      labels, symbols: (r.texts || []).filter(t => ['✓', '⌁', 'ϟ', '⏻'].includes(t.t)).map(t => t.t + ':' + t.style),
      arrow: r.arrow && {drawn: r.arrow.visible === false, x: +r.arrow.x.toFixed(0), y: +r.arrow.y.toFixed(0), distanceText: drawnTexts.filter(t => /^\d+m$/.test(t)).join(',')},
      gateTexts: drawnTexts.filter(t => /闸门|通道|向南|电源后/.test(t.replace(/\s/g, ''))),
      zoom: r.viewport.zoom, focusY: r.viewport.focusY, playBottom: r.viewport.playBottom
    };
  });
  const sweepSummary = {};
  for (const key of Object.keys(sweep)) {
    if (!Array.isArray(sweep[key])) continue;
    const rows2 = sweep[key];
    if (key.startsWith('gate')) { sweepSummary[key] = {rows: rows2}; continue; }
    const withLabel = rows2.filter(r => r.label).map(r => r.req);
    const noLabelInRange = rows2.filter(r => r.req <= 78 && !r.label).map(r => r.req);
    const interact = rows2.filter(r => r.interact).map(r => r.req);
    const arrowOn = rows2.filter(r => r.arrowDrawn).map(r => r.req);
    sweepSummary[key] = {
      labelSeenAt: withLabel.length ? Math.max(...withLabel) : null,
      noLabelInRange, interactFrom: interact.length ? Math.max(...interact) : null,
      arrowDrawnAt: arrowOn, nearLockedAt: rows2.filter(r => r.near && r.near.locked).map(r => r.req)
    };
  }
  const overlaps = [];
  for (const r of shots.records) for (let i = 0; i < r.labels.length; i++) for (let j = i + 1; j < r.labels.length; j++) {
    const a = r.labels[i], b = r.labels[j];
    if (a.right > b.left + 2 && a.left < b.right - 2 && a.bottom > b.top + 2 && a.top < b.bottom - 2) overlaps.push({file: r._file, a: a.id, b: b.id, type: 'label-label'});
  }
  out.viewports[vp] = {shots: rows, sweep: sweepSummary, overlaps, errors: shots.errors};
}
fs.writeFileSync(path.join(DIR, 'summary.json'), JSON.stringify(out, null, 2));

for (const vp of VP) {
  console.log('\n==', vp);
  for (const [k, v] of Object.entries(out.viewports[vp].sweep)) {
    if (k.startsWith('gate')) { console.log(k, v); continue; }
    console.log(k.padEnd(8), 'labelSeenAt', v.labelSeenAt, '| noLabelInRange', JSON.stringify(v.noLabelInRange), '| interactFrom', v.interactFrom, '| arrowAt', JSON.stringify(v.arrowDrawnAt));
  }
  console.log('label-label overlaps', JSON.stringify(out.viewports[vp].overlaps));
}
console.log('\nobjective mismatch', JSON.stringify(out.objectiveMismatch));
