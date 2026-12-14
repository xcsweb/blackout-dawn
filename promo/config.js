/* Promo build config: edit timings/copy/spec here, then re-run `node promo/capture.js` + `node promo/build.js`.
   Each take is shot separately on a fresh game state; world coords come from the generated floor. */
module.exports = {
  seed: 'promo01',
  url: 'http://127.0.0.1:8123/index.html',

  viewport: { width: 520, height: 960, dpr: 2 },   // -> 1040x1920 frames
  capture: { fps: 30, quality: 92, outDir: 'promo/frames' },

  output: { width: 1080, height: 1920, fps: 30, crf: 18, preset: 'slow', audioBitrate: '192k' },

  music: {
    file: 'assets/audio/passing-action.mp3',
    trimStart: 1.2,
    gainDb: 1.0,
    fadeIn: 0.6,
    fadeOut: 2.6,
  },

  takes: [
    {
      id: 'menu',
      kind: 'menu',
      frames: 90,
    },
    {
      id: 'sneak',
      setup: {},
      scenes: [
        { id: 'hold', type: 'wait', sec: 0.6 },
        { id: 'walk-in', type: 'walk', to: [600, 470], note: '01 区走廊' },
        { id: 'sneak-left', type: 'walk', to: [380, 900], note: '贴左墙绕开 g1' },
        { id: 'hide-in', type: 'walk', to: [205, 974], arrive: 12, note: '进入 h1 掩体' },
        { id: 'hidden', type: 'stand', sec: 1.8, note: '隐蔽生效' },
        { id: 'peek-out', type: 'walk', to: [330, 1120], note: '离开掩体继续南下' },
        { id: 'outro', type: 'wait', sec: 0.8 },
      ],
    },
    {
      id: 'access',
      setup: { teleport: [205, 974] },
      scenes: [
        { id: 'hold', type: 'stand', sec: 0.4 },
        { id: 'wait-g2', type: 'when', until: "(()=>{const g=s.guards.find(x=>x.id==='g2');return g.x>555 && g.x<690 && Math.cos(g.angle)>0.8 && !g.lastSeen;})()", timeout: 12, note: '等 g2 向东走远' },
        { id: 'cross', type: 'walk', to: [382, 1132], unsafe: true, note: '从西侧越过巡逻线' },
        { id: 'dash', type: 'walk', to: [600, 1345], unsafe: true, note: '冲向安检接入点' },
        { id: 'access', type: 'stand', until: 's.access', timeout: 4.2, empNear: { guard: 'g2', radius: 215, minAlert: 5 }, note: '安检接入' },
        { id: 'gate', type: 'walk', to: [600, 1480], note: '闸门 A 开启' },
        { id: 'outro', type: 'wait', sec: 0.8 },
      ],
    },
    {
      id: 'hack-a',
      setup: { complete: ['access'], teleport: [330, 1712] },
      scenes: [
        { id: 'hold', type: 'wait', sec: 0.3 },
        { id: 'wait-g3', type: 'when', until: "(()=>{const g=s.guards.find(x=>x.id==='g3');return g.y<1740 && Math.sin(g.angle)>0.8 && !g.lastSeen;})()", timeout: 9, note: '等 g3 南下' },
        { id: 'dash', type: 'walk', to: [312, 1792], unsafe: true },
        { id: 'hack', type: 'stand', until: 's.terminals.a', timeout: 4.5, empNear: { guard: 'g3', radius: 200, minAlert: 8 }, note: '终端 A' },
        { id: 'outro', type: 'wait', sec: 0.7 },
      ],
    },
    {
      id: 'chase',
      setup: { complete: ['access', 'a'], teleport: [945, 1702] },
      scenes: [
        { id: 'hold', type: 'stand', sec: 0.5 },
        { id: 'bait', type: 'bait', guard: 'g4', ahead: 135, trigger: 16, timeout: 4, note: '踏入守卫视野' },
        { id: 'hide', type: 'walk', to: [945, 1702], arrive: 10, unsafe: true, note: '退回掩体' },
        { id: 'exposed', type: 'stand', sec: 1.2, note: '已被目击' },
        { id: 'emp', type: 'empwhennear', guard: 'g4', radius: 165, timeout: 6, note: 'EMP 瘫痪追兵' },
        { id: 'after', type: 'wait', sec: 1.2 },
      ],
    },
    {
      id: 'hack-b',
      setup: { complete: ['access', 'a'], teleport: [902, 1988] },
      scenes: [
        { id: 'hold', type: 'wait', sec: 0.3 },
        { id: 'hack', type: 'stand', until: 's.terminals.b', timeout: 4.5, empNear: { guard: 'g4', radius: 200, minAlert: 8 }, note: '终端 B' },
        { id: 'gate', type: 'walk', to: [600, 2400], note: '闸门 B 开启' },
        { id: 'outro', type: 'wait', sec: 0.8 },
      ],
    },
    {
      id: 'power',
      setup: { complete: ['access', 'a', 'b'], teleport: [600, 2430] },
      scenes: [
        { id: 'hold', type: 'wait', sec: 0.4 },
        { id: 'approach', type: 'walk', to: [600, 2698], note: '进入 AI 总电源室' },
        { id: 'power', type: 'powerhold', guard: 'g5', radius: 195, timeout: 12, note: '关闭区域电源' },
        { id: 'awaken', type: 'wait', sec: 9.5, note: '断电 · 休眠舱开启' },
      ],
    },
  ],

  // cut list: slices of the captured takes (times in take seconds). zoom = slow push-in.
  edit: [
    { take: 'menu', from: 0, to: 3.0, zoom: 1.05 },
    { take: 'sneak', from: 1.3, to: 4.3 },
    { take: 'sneak', from: 4.35, to: 7.1 },
    { take: 'access', from: 3.9, to: 6.9 },
    { take: 'access', from: 6.75, to: 9.95 },
    { take: 'hack-a', from: 0.3, to: 3.5 },
    { take: 'chase', from: 0.5, to: 2.8 },
    { take: 'chase', from: 2.7, to: 5.25 },
    { take: 'hack-b', from: 0.3, to: 2.8 },
    { take: 'power', from: 0.4, to: 6.55 },   // includes the blackout flip
    { take: 'power', from: 6.45, to: 9.4 },
    { take: 'power', from: 9.4, to: 12.4, zoom: 1.14, zoomY: 0.62 },
    { endcard: true, to: 5.0, zoom: 1.04 },
  ],

  // burn-in copy; shot index refers to the edit list above
  captions: [
    { id: 'c1', shot: 1, offset: 0.30, dur: 2.40, kicker: '潜 行', text: '红光之外，才是安全区' },
    { id: 'c2', shot: 2, offset: 0.25, dur: 2.20, kicker: '掩 体', text: '青色，等于从视野里消失' },
    { id: 'c3', shot: 4, offset: 0.45, dur: 2.50, kicker: '接 入', text: '站定即破解，闸门为你打开' },
    { id: 'c4', shot: 6, offset: 0.10, dur: 1.90, kicker: '追 捕', text: '被看见的瞬间，整层都醒了' },
    { id: 'c5', shot: 7, offset: 1.05, dur: 1.75, kicker: 'E M P', text: '瘫痪守卫，抢回三秒' },
    { id: 'c6', shot: 8, offset: 0.25, dur: 2.10, kicker: '终 端', text: '两个数据库上线，权限解除' },
    { id: 'c7', shot: 9, offset: 0.30, dur: 2.20, kicker: '断 电', text: '关掉总电源，人类开始苏醒' },
    { id: 'c8', shot: 10, offset: 1.00, dur: 2.60, kicker: '人类黎明', text: '休眠舱逐排开启，生命信号恢复' },
  ],

  endcard: { bg: 'promo/frames/power/0430.jpg' },
};
