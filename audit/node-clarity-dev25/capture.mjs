'use strict';
// 点位提示一致性：三视口 CDP 实测采集。
// 通过 window.__blackout 测试接口布点、暂停主循环后手动 step/draw，确保快照可复现。
// 只读诊断：不修改游戏代码；仅改测试页 localStorage 与运行时 state（团队测试环境允许）。
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const EVIDENCE = path.join(ROOT, 'acceptance-evidence-node-clarity');
const RAW = __dirname;
fs.mkdirSync(EVIDENCE, {recursive: true});

const PORT = 8157;
const CHROME = process.env.CHROME_BIN || '/opt/google/chrome/chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

let server = null;
let chrome = null;
let cdpPort = 9333;
const errors = [];

async function startServer() {
  server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {cwd: ROOT, stdio: 'ignore'});
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/index.html`); if (r.ok) return; } catch (e) {}
    await sleep(100);
  }
  throw new Error('static server not ready');
}

async function startChrome() {
  const profile = fs.mkdtempSync('/tmp/node-clarity-chrome-');
  chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--mute-audio',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--force-device-scale-factor=1', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`, 'about:blank'
  ], {stdio: 'ignore'});
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(`http://127.0.0.1:${cdpPort}/json/version`); if (r.ok) return; } catch (e) {}
    await sleep(100);
  }
  throw new Error('chrome devtools not ready');
}

class CDP {
  constructor(wsUrl, tag) {
    this.tag = tag; this.seq = 0; this.pending = new Map(); this.handlers = new Map();
    this.ws = new WebSocket(wsUrl);
    this.opened = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', e => rej(new Error('ws error' + e.message)));
    });
    this.ws.addEventListener('message', ev => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.id != null && this.pending.has(msg.id)) {
        const {resolve, reject} = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.method} ${JSON.stringify(msg.error)}`));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.handlers.get(msg.method) || []) fn(msg.params);
      }
    });
  }
  on(method, fn) { if (!this.handlers.has(method)) this.handlers.set(method, []); this.handlers.get(method).push(fn); }
  async send(method, params = {}) {
    await this.opened;
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {resolve, reject});
      this.ws.send(JSON.stringify({id, method, params}));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`timeout ${method}`)); } }, 30000);
    });
  }
  close() { try { this.ws.close(); } catch (e) {} }
}

async function newPage(width, height, tag) {
  const res = await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, {method: 'PUT'});
  const info = await res.json();
  const cdp = new CDP(info.webSocketDebuggerUrl, tag);
  await cdp.opened;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  cdp.on('Runtime.exceptionThrown', p => errors.push({tag, kind: 'exception', text: p.exceptionDetails && (p.exceptionDetails.text + ' ' + (p.exceptionDetails.exception && p.exceptionDetails.exception.description || ''))}));
  cdp.on('Runtime.consoleAPICalled', p => { if (p.type === 'error') errors.push({tag, kind: 'console', text: (p.args || []).map(a => a.value || a.description || '').join(' ')}); });
  cdp.on('Log.entryAdded', p => { if (p.entry && p.entry.level === 'error') errors.push({tag, kind: 'log', text: p.entry.text + ' ' + (p.entry.url || '')}); });
  // 冻结 rAF：页面加载后不自动推进，测试里手动 step/draw，保证截图时刻可控。
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {source: `(()=>{window.__diagRaf=[];window.requestAnimationFrame=cb=>{window.__diagRaf.push(cb);return window.__diagRaf.length;};})();`});
  await cdp.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: width < 600});
  await cdp.send('Page.navigate', {url: `http://127.0.0.1:${PORT}/index.html?diag=${tag}&t=${Date.now()}`});
  for (let i = 0; i < 200; i++) {
    const r = await cdp.send('Runtime.evaluate', {expression: `typeof window.__gameReady!=='undefined'&&window.__gameReady===true`, returnByValue: true});
    if (r.result && r.result.value === true) break;
    await sleep(50);
  }
  return cdp;
}

async function evalJS(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true});
  if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  return r.result.value;
}

async function shot(cdp, file) {
  const r = await cdp.send('Page.captureScreenshot', {format: 'png', fromSurface: true, captureBeyondViewport: false});
  fs.writeFileSync(path.join(EVIDENCE, file), Buffer.from(r.data, 'base64'));
}

const DIAG_HELPERS = `
(()=>{
  const B=window.__blackout, R=window.BlackoutRules;
  const diag={
    s(){return B.state;},
    r(){return B.renderer;},
    nodes(){const s=this.s();return [...s.level.terminals,...(s.level.stabilizers||[])].map(n=>({id:n.id,kind:n.kind,label:n.label,x:n.x,y:n.y,r:n.r,duration:n.duration}));},
    node(id){return this.nodes().find(n=>n.id===id);},
    fresh(){
      try{localStorage.clear();}catch(e){}
      B.settings.music=false;B.settings.sfx=false;
      const rr=Math.random, now=Date.now;
      Math.random=()=>0.42;Date.now=()=>1700000000000;
      B.start();
      Math.random=rr;Date.now=now;
      this.hideToast();
      return B.state.runSeed;
    },
    place(x,y){
      const s=this.s();
      let p=R.walkableAt(s,x,y)?[x,y]:null;
      if(!p){
        outer:for(let rad=20;rad<=260;rad+=20){for(let a=0;a<Math.PI*2;a+=Math.PI/12){const nx=x+Math.cos(a)*rad,ny=y+Math.sin(a)*rad;if(R.walkableAt(s,nx,ny)){p=[nx,ny];break outer;}}}
      }
      if(!p)throw new Error('no walkable near '+x+','+y);
      B.teleportForTest(p[0],p[1]);
      B.setTestInput(null);
      B.step(0);
      return {x:p[0],y:p[1]};
    },
    atNode(id,offset){
      const n=this.node(id);if(!n)throw new Error('unknown node '+id);
      return this.place(n.x,n.y-(offset||0));
    },
    hideToast(){const t=document.getElementById('toast');if(t)t.classList.add('hidden');},
    step(t){B.step(t);},
    sweepOne(id,offsets){
      const s=this.s(),r=this.r(),n=this.node(id),out=[];
      for(const off of offsets){
        this.place(n.x,n.y-off);
        this.step(1/30);
        this.hideToast();
        this.draw();
        const near=R.nearbyInteraction(s),lab=(r.terminalLabels||[]).find(l=>l.id===id)||null;
        const p=r.worldToScreen(n.x,n.y);
        const arrowDrawn=!!r.arrowLayout&&r.arrowLayout.visible===false;
        const texts=window.__diag.lastTexts||[];
        out.push({req:off,actual:Math.round(Math.hypot(s.player.x-n.x,s.player.y-n.y)),
          player:{x:Math.round(s.player.x),y:Math.round(s.player.y)},nodeScreen:{x:+p.x.toFixed(0),y:+p.y.toFixed(0)},
          onScreen:r.visible(n.x,n.y,150),
          label:lab?{title:lab.text,subtitle:lab.subtitle,placement:lab.placement,top:+lab.top.toFixed(0),bottom:+lab.bottom.toFixed(0)}:null,
          arrowDrawn,arrowDist:texts.filter(t=>/^\\d+m$/.test(t.t)).map(t=>t.t).join(','),
          interact:!!(document.querySelector('#btn-interact')&&!document.querySelector('#btn-interact').classList.contains('hidden')),
          near:near?{id:near.id,locked:!!near.locked,reason:near.reason||''}:null,
          hud:s.lockReason||R.currentObjective(s).title,objective:R.currentObjective(s).id,
          symbols:texts.filter(t=>['✓','⌁','ϟ','⏻'].includes(t.t)).map(t=>t.t+':'+t.style).join(' '),zoom:+r.camera.zoom.toFixed(2)});
      }
      return out;
    },
    gateSweep(offsets){
      const g=this.s().level.gate,out=[];
      for(const off of offsets){
        this.place(g.centerX,g.y-off);
        this.step(1/30);
        this.hideToast();
        this.draw();
        const s=this.s(),r=this.r(),texts=(window.__diag.lastTexts||[]).map(t=>t.t);
        const flat=texts.map(t=>t.replace(/\\s/g,''));
        const p=r.worldToScreen(g.door.x+g.door.w/2,g.door.y+g.door.h/2);
        out.push({req:off,playerY:Math.round(s.player.y),gateScreen:{x:+p.x.toFixed(0),y:+p.y.toFixed(0)},
          closedTitle:flat.some(t=>t.includes('安全闸门')),closedHint:flat.some(t=>t.includes('关闭区域电源后开启')),
          openTitle:flat.some(t=>t.includes('安全通道开启')),openHint:flat.some(t=>t.includes('继续向南')),
          gateTexts:texts.filter(t=>/闸门|通道|向南|电源后/.test(t)),allTexts:texts,
          arrowDrawn:!!r.arrowLayout&&r.arrowLayout.visible===false,
          dist:texts.filter(t=>/^\\d+m$/.test(t)).join(','),hud:s.lockReason||R.currentObjective(s).title,
          objective:R.currentObjective(s).id,hudBottom:+r.hudBottom.toFixed(0),playBottom:+r.playBottom.toFixed(0),zoom:+r.camera.zoom.toFixed(2)});
      }
      return out;
    },
    draw(){
      const r=this.r(),s=this.s();
      if(!s)return;
      r.measureControls();
      r.draw(s,1,1);
      const ctx=r.ctx,orig=ctx.fillText,rec=[];
      ctx.fillText=function(t,x,y,...a){rec.push({t:String(t),x:+x.toFixed(1),y:+y.toFixed(1),style:String(this.fillStyle),font:String(this.font)});return orig.call(this,t,x,y,...a);};
      r.draw(s,0.016,1);
      ctx.fillText=orig;
      window.__diag.lastTexts=rec;
      return rec.length;
    },
    rect(el){if(!el)return null;const b=el.getBoundingClientRect();return {left:+b.left.toFixed(1),top:+b.top.toFixed(1),right:+b.right.toFixed(1),bottom:+b.bottom.toFixed(1),width:+b.width.toFixed(1),height:+b.height.toFixed(1)};},
    snap(opts){
      const s=this.s(),r=this.r();if(!s||!r)return null;
      const q=sel=>document.querySelector(sel);
      const nodes=this.nodes().map(n=>{
        const p=r.worldToScreen(n.x,n.y);
        const lab=(r.terminalLabels||[]).find(l=>l.id===n.id)||null;
        return {id:n.id,kind:n.kind,name:n.label,x:Math.round(n.x),y:Math.round(n.y),duration:n.duration,
          screen:{x:+p.x.toFixed(1),y:+p.y.toFixed(1)},onScreen:r.visible(n.x,n.y,150),
          label:lab?{title:lab.text,subtitle:lab.subtitle,placement:lab.placement,left:lab.left,right:lab.right,top:lab.top,bottom:lab.bottom,width:lab.width}:null};
      });
      const near=R.nearbyInteraction(s),o=R.currentObjective(s);
      const ib=q('#btn-interact');
      const texts=(window.__diag.lastTexts||[]).filter(t=>opts&&opts.texts?true:(t.t.length<=2||nodes.some(n=>n.name&&t.t.includes(n.name.split(' · ')[0]))||/^\\d+m$/.test(t.t)||t.t.includes('继续向南')||t.t.includes('安全')));
      return {
        runSeed:s.runSeed,sector:s.sector,depth:s.depth,status:s.status,time:+s.time.toFixed(2),
        player:{x:+s.player.x.toFixed(1),y:+s.player.y.toFixed(1)},
        powerOff:s.powerOff,access:s.access,terminals:{...s.terminals},stabilizers:{...s.stabilizers},
        sequence:s.sequence?{order:s.sequence.order,index:s.sequence.index,completed:{...s.sequence.completed}}:null,
        checkpoint:s.checkpoint,alert:+s.alert.toFixed(1),lockReason:s.lockReason||'',
        interaction:{id:s.interaction.id,progress:+s.interaction.progress.toFixed(3),held:s.interaction.held},
        objective:{id:o.id,title:o.title,detail:o.detail,x:Math.round(o.x),y:Math.round(o.y)},
        near:near?{id:near.id,kind:near.kind,locked:near.locked,reason:near.reason||'',distance:+near.distance.toFixed(1)}:null,
        viewport:{W:r.W,H:r.H,dpr:r.dpr,baseZoom:+r.baseZoom.toFixed(3),zoom:+r.camera.zoom.toFixed(3),focusY:+r.focusY.toFixed(1),hudBottom:+r.hudBottom.toFixed(1),playBottom:+r.playBottom.toFixed(1),camera:{x:+r.camera.x.toFixed(1),y:+r.camera.y.toFixed(1)}},
        hud:{stage:q('#stage-chip')?q('#stage-chip').textContent:'',title:q('#objective-text')?q('#objective-text').textContent:'',detail:q('#objective-detail')?q('#objective-detail').textContent:'',sequence:q('#sequence-track')&&!q('#sequence-track').classList.contains('hidden')?q('#sequence-track').textContent.trim():'',hudRect:this.rect(q('.top-hud')),objectiveRect:this.rect(q('.objective-card'))},
        interact:{visible:!!(ib&&!ib.classList.contains('hidden')),label:q('#interact-label')?q('#interact-label').textContent:'',key:q('#interact-key')?q('#interact-key').textContent:'',progressWidth:q('#interact-progress')?q('#interact-progress').style.width:'',rect:this.rect(ib)},
        toast:{visible:!!(q('#toast')&&!q('#toast').classList.contains('hidden')),text:q('#toast')?q('#toast').textContent:'',kind:q('#toast')?q('#toast').dataset.kind:''},
        controls:r.controlBounds.map(b=>({left:+b.left.toFixed(1),top:+b.top.toFixed(1),right:+b.right.toFixed(1),bottom:+b.bottom.toFixed(1)})),
        hides:(s.level.hides||[]).map(h=>{const p=r.worldToScreen(h.x+h.w/2,h.y+h.h/2);return {x:Math.round(h.x),y:Math.round(h.y),w:h.w,h:h.h,screen:{x:+p.x.toFixed(1),y:+p.y.toFixed(1)},wScreen:+(h.w*r.camera.zoom).toFixed(1),hScreen:+(h.h*r.camera.zoom).toFixed(1)};}),
        nodes,labels:(r.terminalLabels||[]).map(l=>({id:l.id,text:l.text,subtitle:l.subtitle,left:+l.left.toFixed(1),right:+l.right.toFixed(1),top:+l.top.toFixed(1),bottom:+l.bottom.toFixed(1),placement:l.placement})),
        arrow:r.arrowLayout?{...r.arrowLayout}:null,
        texts
      };
    }
  };
  window.__diag=diag;
  return true;
})();
`;

function overlap(a, b) {
  return a && b && a.right > b.left + 2 && a.left < b.right - 2 && a.bottom > b.top + 2 && a.top < b.bottom - 2;
}

async function runViewport(name, width, height) {
  const tag = name;
  const cdp = await newPage(width, height, tag);
  const records = [];
  const save = async (file, note, opts) => {
    const snap = await evalJS(cdp, `window.__diag.snap(${JSON.stringify(opts || {})})`);
    snap._file = file; snap._note = note;
    records.push(snap);
    await shot(cdp, file);
    return snap;
  };
  const D = expr => evalJS(cdp, expr);

  await D(`window.__diag=undefined;`);
  await D(DIAG_HELPERS);
  const seed = await D(`window.__diag.fresh()`);
  console.log(`[${tag}] seed`, seed);

  // 1) 出生点第一次看到接入点
  await D(`window.__diag.place(600,180); window.__diag.hideToast(); window.__diag.draw();`);
  await save(`${name}-01-spawn-access.png`, '出生点，第一眼前往安检接入点');

  // 2) 接入点外 130 / 内 60：靠近提示
  await D(`window.__diag.atNode('access',130); window.__diag.hideToast(); window.__diag.draw();`);
  await save(`${name}-02-access-130.png`, '接入点外 130px（范围外），无进度条');
  // 接入点附近同时有掩体：标签是否互相压住
  await D(`(()=>{const d=window.__diag,n=d.node('access');d.place(n.x,n.y+20);d.hideToast();d.draw();})()`);
  await save(`${name}-02b-access-cover.png`, '接入点与附近掩体同屏', {texts: true});
  await D(`window.__diag.atNode('access',60); window.__diag.step(0.5); window.__diag.draw();`);
  await save(`${name}-03-access-60-progress.png`, '接入点内 60px，读条 35.7%', {texts: false});
  // 78px：刚好进入交互半径的边界帧
  await D(`window.__diag.atNode('access',78); window.__diag.step(0.05); window.__diag.draw();`);
  await save(`${name}-03b-range-edge-78.png`, '刚进入 78px 交互半径（边界帧）');

  // 3) 接入完成：图标是否变化
  await D(`window.__blackout.completeForTest('access'); window.__diag.draw();`);
  await save(`${name}-04-access-done.png`, '接入完成后的世界图标/文案');

  // 4) 终端 A 接近 / 读条 / 完成→目标 B 的箭头
  await D(`window.__diag.atNode('a',140); window.__diag.hideToast(); window.__diag.draw();`);
  await save(`${name}-05-terminalA-140.png`, '终端 A 外 140px');
  await D(`window.__diag.atNode('a',60); window.__diag.step(0.8); window.__diag.draw();`);
  await save(`${name}-06-terminalA-progress.png`, '终端 A 读条（深度01，任意顺序）');
  await D(`window.__blackout.completeForTest('a'); window.__diag.draw();`);
  await save(`${name}-07-terminalA-done-arrowB.png`, 'A 完成后目标 B，A 图标保留');
  // A 完成、B 仍待完成：AB 同屏，看两个标签与目标箭头
  await D(`(()=>{const d=window.__diag,a=d.node('a'),b=d.node('b');d.place((a.x+b.x)/2,a.y);d.hideToast();d.draw();})()`);
  await save(`${name}-07b-both-terminals.png`, '终端 A/B 同屏：A 已完成、B 为目标');

  // 5) B 完成 → 总电源
  await D(`window.__blackout.completeForTest('b'); window.__diag.hideToast(); window.__diag.draw();`);
  await save(`${name}-08-power-arrow.png`, 'A/B 完成后目标 AI 总电源');
  await D(`window.__diag.atNode('power',190); window.__diag.hideToast(); window.__diag.draw();`);
  await save(`${name}-09-power-190.png`, 'AI 总电源外 190px');
  await D(`window.__diag.atNode('power',60); window.__diag.step(1.0); window.__diag.draw();`);
  await save(`${name}-10-power-progress.png`, 'AI 总电源读条（4s）');
  // 断电前靠近闸门：关闭提示
  await D(`(()=>{const d=window.__diag,g=d.s().level.gate;d.place(600,g.y-120);d.hideToast();d.draw();})()`);
  await save(`${name}-10b-gate-closed.png`, '断电前靠近闸门：关闭提示');
  await D(`window.__blackout.completeForTest('power'); window.__diag.draw();`);
  await save(`${name}-11-power-done-gate.png`, '断电完成，闸门开启与提示');
  await D(`window.__diag.place(600, 2240-120); window.__diag.hideToast(); window.__diag.draw();`);
  await save(`${name}-12-gate-near.png`, '断电后靠近南侧闸门');
  // 断电后回到段首：箭头目标是否已切到闸门
  await D(`window.__diag.place(600, 300); window.__diag.hideToast(); window.__diag.draw();`);
  const arrowBack = await save(`${name}-13-after-power-arrow.png`, '断电后回段首：箭头 target 采样');
  // 跨闸门进入深度 02
  await D(`window.__diag.place(600, 2322); window.__diag.step(0.1); window.__diag.hideToast(); window.__diag.draw();`);
  await save(`${name}-14-depth2-entry.png`, '跨闸门进入深度 02 后的新接入点指向');

  // 6) 深度02：接入点 vs 终端 A 的“当前目标”冲突
  await D(`(()=>{const d=window.__diag;const a=d.node('access'),t=d.node('a');d.place(600,(a.y+t.y)/2);d.hideToast();d.draw();})()`);
  await save(`${name}-15-depth2-access-vs-A.png`, '深度02 未接入：HUD 指向接入点，终端 A 是否自称当前目标');
  // 未接入直接走到 A：实际反馈
  await D(`window.__diag.atNode('a',60); window.__diag.step(0.05); window.__diag.draw();`);
  await save(`${name}-15b-depth2-A-before-access.png`, '深度02 未接入直接走到 A 的锁定反馈');

  // 7) 深度02：走错到 C 的锁定提示（step 33ms 让 lockReason 进入 HUD）
  await D(`window.__blackout.completeForTest('access'); window.__diag.atNode('c',60); window.__diag.step(0.05); window.__diag.draw();`);
  const wrongC = await save(`${name}-16-depth2-wrong-C.png`, '深度02 未完成 A 时靠近 C：锁定提示');
  // 8) 深度02：A 完成后 C 成为当前目标
  await D(`window.__blackout.completeForTest('a'); window.__diag.atNode('c',140); window.__diag.step(0.05); window.__diag.hideToast(); window.__diag.draw();`);
  await save(`${name}-17-depth2-C-current.png`, '深度02 顺序 1/3 A → 2/3 C');
  await D(`window.__diag.atNode('c',60); window.__diag.step(0.9); window.__diag.draw();`);
  await save(`${name}-18-depth2-C-progress.png`, '稳压节点 C 读条');
  await D(`window.__blackout.completeForTest('c'); window.__diag.draw();`);
  await save(`${name}-19-depth2-C-done.png`, 'C 完成后的图标/文案');
  // 9) 深度02 总电源与断电闸门
  await D(`(()=>{const d=window.__diag;window.__blackout.completeForTest('b');d.atNode('power',190);d.hideToast();d.draw();})()`);
  await save(`${name}-20-depth2-power-190.png`, '深度02 总电源（顺序已满）');
  await D(`(()=>{const d=window.__diag;d.atNode('power',60);d.step(1.0);d.draw();})()`);
  await save(`${name}-21-depth2-power-progress.png`, '深度02 总电源读条：提示文案');
  await D(`window.__blackout.completeForTest('power'); window.__diag.draw();`);
  await save(`${name}-22-depth2-gate-open.png`, '深度02 断电后闸门开启');

  const sweepOffsets = [500, 420, 380, 300, 220, 160, 120, 100, 90, 80, 79, 78, 60, 30, 0];
  const sweep = await D(`(()=>{const d=window.__diag,B=window.__blackout,o=${JSON.stringify(sweepOffsets)};const out={};
    d.fresh(); out.access=d.sweepOne('access',o);
    B.completeForTest('access'); out.a=d.sweepOne('a',o);
    B.completeForTest('a'); out.b=d.sweepOne('b',o);
    B.completeForTest('b'); out.power=d.sweepOne('power',o);
    d.fresh(); B.completeSectorForTest(); const g=d.s().level.gate; d.place(g.centerX,g.exitY+2); d.step(0.1);
    B.completeForTest('access'); out.lockedC=d.sweepOne('c',o);
    B.completeForTest('a'); out.c=d.sweepOne('c',o);
    const go=[700,500,380,300,220,160,120,80,40,0];
    d.fresh(); B.completeForTest('access'); B.completeForTest('a'); B.completeForTest('b'); out.gateClosed=d.gateSweep(go);
    d.fresh(); B.completeSectorForTest(); out.gateOpen=d.gateSweep(go);
    return out;})()`);
  fs.writeFileSync(path.join(RAW, `sweep-${name}.json`), JSON.stringify({viewport: name, offsets: sweepOffsets, sweep}, null, 2));

  const out = {viewport: name, width, height, seed, errors: errors.filter(e => e.tag === tag), records};
  fs.writeFileSync(path.join(RAW, `shots-${name}.json`), JSON.stringify(out, null, 2));

  // 计算标签互相遮挡与箭头压字
  const overlaps = [];
  for (const rec of records) {
    for (let i = 0; i < rec.labels.length; i++) for (let j = i + 1; j < rec.labels.length; j++) {
      if (overlap(rec.labels[i], rec.labels[j])) overlaps.push({file: rec._file, a: rec.labels[i].id, b: rec.labels[j].id});
    }
    if (rec.arrow && rec.arrow.visible === false && rec.labels.length) {
      const arrowBox = {left: rec.arrow.x - 14, right: rec.arrow.x + 14, top: rec.arrow.y - 14, bottom: rec.arrow.distanceY + 4};
      for (const l of rec.labels) if (overlap(arrowBox, l)) overlaps.push({file: rec._file, a: 'arrow', b: l.id});
    }
  }
  console.log(`[${tag}] records=${records.length} overlaps=${JSON.stringify(overlaps)}`);
  console.log(`[${tag}] wrongC near=${JSON.stringify(wrongC.near)} hud=${wrongC.hud.title} toast=${wrongC.toast.text}`);
  console.log(`[${tag}] after power arrow=${JSON.stringify(arrowBack.arrow)} objective=${arrowBack.objective.id}@${arrowBack.objective.x},${arrowBack.objective.y} player=${arrowBack.player.y}`);
  cdp.close();
  return {out, overlaps};
}

async function main() {
  await startServer();
  await startChrome();
  const results = [];
  for (const [name, w, h] of [['390x600', 390, 600], ['390x844', 390, 844], ['desktop-1280x900', 1280, 900]]) {
    results.push(await runViewport(name, w, h));
  }
  fs.writeFileSync(path.join(RAW, 'overlaps.json'), JSON.stringify(results.map(r => ({viewport: r.out.viewport, overlaps: r.overlaps, errors: r.out.errors})), null, 2));
  console.log('errors total', errors);
}

try { await main(); } catch (e) { console.error('FAILED', e); process.exitCode = 1; }
finally {
  try { chrome && chrome.kill('SIGKILL'); } catch (e) {}
  try { server && server.kill('SIGKILL'); } catch (e) {}
}
