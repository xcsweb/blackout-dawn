'use strict';
// 点位提示一致性诊断：复用 rules/generator 的 Node 双环境导出。
// 只读检查，不修改游戏代码，不写存档。
const fs = require('fs');
const path = require('path');
const C = require('../../js/config.js');
const L = require('../../js/level.js');
const R = require('../../js/rules.js');
const G = require('../../js/generator.js');

const OUT = path.join(__dirname, 'logic-report.json');
const report = {meta: {version: C.storage, seed: 'run-loyw3v28-f4bipx4', date: new Date().toISOString()}, sectors: [], radius: [], objectives: [], gate: [], labels: []};

const SEED = 'run-loyw3v28-f4bipx4';
const world = G.createWorld({seed: SEED});
const allNodes = level => [...level.terminals, ...(level.stabilizers || [])];
const byId = (level, id) => allNodes(level).find(n => n.id === id);
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// —— 1. 各深度点位数据与相对位置 ——
for (let s = 0; s < 4; s++) {
  const level = world.sectorLevel(s);
  const st = R.start({level, world, sector: s});
  const nodes = allNodes(level).map(n => ({
    id: n.id, kind: n.kind, label: n.label, x: Math.round(n.x), y: Math.round(n.y), r: n.r, duration: n.duration,
    walkable: R.walkableAt(st, n.x, n.y)
  }));
  const hides = level.hides.map(h => ({x: Math.round(h.x + h.w / 2), y: Math.round(h.y + h.h / 2)}));
  const nearestHide = {};
  for (const n of nodes) nearestHide[n.id] = Math.round(Math.min(...hides.map(h => Math.hypot(h.x - n.x, h.y - n.y))));
  report.sectors.push({
    sector: s, depth: s + 1, order: level.mechanics ? level.mechanics.order : null,
    nodes, nearestHide,
    distances: {
      access_terminalA: nodes[0] && nodes[1] ? Math.round(d(nodes[0], nodes[1])) : null,
      terminalA_terminalB: nodes[1] && nodes[2] ? Math.round(d(nodes[1], nodes[2])) : null,
      terminal_power: Math.round(d(nodes.find(n => n.kind === 'power'), nodes.find(n => n.kind === 'terminal'))),
      power_gate: Math.round(level.gate.y - nodes.find(n => n.kind === 'power').y)
    },
    gate: {y: level.gate.y, exitY: level.gate.exitY, centerX: level.gate.centerX, door: level.gate.door}
  });
}

// —— 2. 交互半径：四类点位用同一 range? 用 77.5 / 78.5 两个距离实测 ——
function makeState(s) {
  const level = world.sectorLevel(s);
  return {level, state: R.start({level, world, sector: s})};
}
function prep(state, kind) {
  if (kind !== 'access') state.access = true;
  if (kind === 'stabilizer') { state.terminals.a = true; }
  if (kind === 'power') { state.terminals.a = true; state.stabilizers.c = !!(state.sequence); state.terminals.b = true; }
  R.syncSequenceIndex(state);
}
const radiusCases = [
  {kind: 'access', id: 'access', sector: 0},
  {kind: 'terminal', id: 'a', sector: 0},
  {kind: 'stabilizer', id: 'c', sector: 1},
  {kind: 'power', id: 'power', sector: 0}
];
for (const cse of radiusCases) {
  const {level, state} = makeState(cse.sector);
  prep(state, cse.kind);
  const node = byId(level, cse.id);
  const row = {id: cse.id, kind: cse.kind, node: {x: node.x, y: node.y, r: node.r, duration: node.duration}};
  for (const offset of [0, 60, 77.5, 78.5, 120]) {
    state.player.x = node.x; state.player.y = node.y + offset;
    const near = R.nearbyInteraction(state);
    row['d' + offset] = near ? {hit: true, locked: near.locked, reason: near.reason || ''} : {hit: false};
  }
  report.radius.push(row);
}

// —— 3. 目标解析：currentObjective 与 render 内 RCurrent 的一致性 ——
function renderCurrentObjective(state) { // 与 render.js RCurrent 完全同构
  const list = [...(state.level || L).terminals, ...(state.sequence ? (state.level.stabilizers || []) : [])];
  if (!state.access) return list[0];
  if (state.sequence && state.sequence.index < 3) {
    const id = state.sequence.order[state.sequence.index];
    return list.find(t => t.id === id) || list[1];
  }
  if (!state.sequence && !state.terminals.a) return list[1];
  if (!state.sequence && !state.terminals.b) return list[2];
  return list.find(t => t.kind === 'power') || list[3];
}
function objectiveSnap(state) {
  const o = R.currentObjective(state);
  const rc = renderCurrentObjective(state);
  return {
    hud: {id: o.id, title: o.title, detail: o.detail, x: Math.round(o.x), y: Math.round(o.y)},
    arrowSource: {id: rc.id, x: Math.round(rc.x), y: Math.round(rc.y)},
    match: o.id === rc.id
  };
}
for (const s of [0, 1]) {
  const {level, state} = makeState(s);
  const order = state.sequence ? state.sequence.order : ['a', 'b'];
  const rows = [];
  rows.push({step: 'start', ...objectiveSnap(state)});
  R.completeInteraction(state, byId(level, 'access'));
  rows.push({step: 'access', ...objectiveSnap(state)});
  for (const id of order) {
    const node = byId(level, id);
    R.completeInteraction(state, node);
    rows.push({step: 'node:' + id, ...objectiveSnap(state)});
  }
  const power = level.terminals.find(t => t.kind === 'power');
  R.completeInteraction(state, power);
  rows.push({step: 'powerOff', ...objectiveSnap(state)});
  // 断电后与闸门的实际距离
  rows[rows.length - 1].gate = {x: level.gate.centerX, y: level.gate.exitY + 60};
  rows[rows.length - 1].power = {x: power.x, y: power.y};
  report.objectives.push({sector: s, order: state.sequence ? state.sequence.order : null, rows});
}

// —— 4. 闸门/向下引导：目标坐标与可见文本 ——
{
  const {level, state} = makeState(0);
  const gate = level.gate;
  const power = level.terminals.find(t => t.kind === 'power');
  state.access = true; state.terminals.a = true; state.terminals.b = true;
  R.completeInteraction(state, power);
  report.gate.push({
    sector: 0,
    state: {powerOff: state.powerOff, objective: R.currentObjective(state).title},
    positions: {power: {x: power.x, y: power.y}, gateDoor: gate.door, exitY: gate.exitY},
    // 箭头在 render 内实际取的是 list.find(kind==='power')，不是 gate
    arrowTarget: {id: 'power', x: power.x, y: power.y},
    expectedTarget: {id: 'descend', x: gate.centerX, y: gate.exitY + 60},
    deltas: {x: (gate.centerX - power.x), y: (gate.exitY + 60 - power.y)}
  });
}

// —— 5. 标签/图标文案矩阵（与 render.js drawTerminals 同构） ——
function labelMatrix(s, completed) {
  const {level, state} = makeState(s);
  state.access = completed.includes('access');
  state.terminals.a = completed.includes('a');
  state.terminals.b = completed.includes('b');
  if (state.sequence) state.stabilizers.c = completed.includes('c');
  R.syncSequenceIndex(state);
  const list = [...level.terminals, ...(state.sequence ? level.stabilizers || [] : [])];
  const rows = [];
  for (const t of list) {
    const done = t.kind === 'access' ? state.access : t.kind === 'terminal' ? state.terminals[t.id] : t.kind === 'stabilizer' ? state.stabilizers.c : state.powerOff;
    const seqIndex = state.sequence ? state.sequence.order.indexOf(t.id) : -1;
    const current = !state.sequence || seqIndex === state.sequence.index;
    const color = done ? '#72f6d2' : t.kind === 'power' ? '#ff6570' : current ? '#ffd36a' : '#78909a';
    const symbol = t.kind === 'power' && !done ? '⏻' : t.kind === 'access' ? '✓' : done ? '✓' : t.kind === 'stabilizer' ? 'ϟ' : '⌁';
    const baseTitle = t.kind === 'power' && done ? 'AI 总电源 · 已关闭' : state.sequence && seqIndex >= 0 ? `${seqIndex + 1}/3 · ${t.label}` : t.label;
    const title = done && t.kind !== 'power' ? `✓ ${baseTitle} · 已稳压` : baseTitle;
    const allNodes = state.sequence ? state.sequence.index >= 3 : state.terminals.a && state.terminals.b;
    const subtitle = done && t.kind !== 'power' ? '节点已完成 · 进度已保存'
      : t.kind === 'power' ? (done ? '安全模式已启用' : allNodes ? '权限已解除' : '需要完成稳压顺序')
      : state.sequence && seqIndex >= 0 ? (current ? '当前目标 · 稳压会发出噪声' : '顺序锁定 · 先完成高亮节点') : '';
    rows.push({id: t.id, kind: t.kind, done, current, color, symbol, title, subtitle, rendered: !(done && t.kind === 'access')});
  }
  return rows;
}
report.labels.push({sector: 0, completed: [], rows: labelMatrix(0, [])});
report.labels.push({sector: 0, completed: ['access'], rows: labelMatrix(0, ['access'])});
report.labels.push({sector: 1, completed: [], rows: labelMatrix(1, [])});
report.labels.push({sector: 1, completed: ['access'], rows: labelMatrix(1, ['access'])});

// —— 6. 常量：交互触发半径 vs 绘制圆环 vs 节点自身半径 ——
report.meta.radii = {
  interactionRange: C.interaction.range,
  drawnRing: 44,
  nodeR: {access: 30, terminal: 29, stabilizer: 32, power: 38},
  ratioTriggerToRing: +(C.interaction.range / 44).toFixed(2)
};
report.meta.summary = {
  sector0Nodes: report.sectors[0].nodes.map(n => n.id + '@' + n.x + ',' + n.y),
  terminalGapWorld: report.sectors[0].distances.terminalA_terminalB,
  visibleWorldWidth: {
    phoneBase518: Math.round(390 / (390 / (C.guard.vision * (C.guard.chaseVision || 1) + C.camera.visionPadding) / 2)),
    phoneThreat480: Math.round(390 / 0.48),
    desktopStageBase691: 753
  },
  arrowsAfterPowerDeltaY: report.gate[0].deltas.y,
  afterPowerArrowMetersAtY300: Math.round((report.gate[0].arrowTarget.y - 300) / 10),
  afterPowerGateMetersAtY300: Math.round((report.gate[0].expectedTarget.y - 300) / 10)
};

fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log('wrote', OUT);
for (const row of report.radius) console.log('radius', row.kind, 'd77.5=', JSON.stringify(row['d77.5']), 'd78.5=', JSON.stringify(row['d78.5']));
for (const o of report.objectives) {
  console.log('objective sector', o.sector, 'order', o.order);
  for (const r of o.rows) console.log(' ', r.step.padEnd(10), r.hud.id.padEnd(8), r.hud.title, '| arrow:', r.arrowSource.id, r.match ? 'MATCH' : 'MISMATCH');
}
for (const l of report.labels) {
  console.log('labels sector', l.sector, 'completed', l.completed.join(',') || '-');
  for (const r of l.rows) console.log(' ', r.id, r.rendered ? 'draw' : 'SKIP', r.color, r.symbol, '|', r.title, '|', r.subtitle);
}
