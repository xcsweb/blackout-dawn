(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const C=window.BlackoutConfig,R=window.BlackoutRules,G=window.BlackoutGenerator;
  let state=null,renderer=null,input=null,audio=null,last=0,acc=0,toastTimer=0,lastHud=0,lastAudioSnapshot=0,helpReturn='menu',storage=null,testInput=null,sessionToken=0;
  let lastSaveAt=0,failedRun=null,incompatibleNotice='',autoDescend=false,previewWorld=null;
  let autoPath=null,autoRepath=0;
  const fps={frames:0,elapsed:0,last:60,min:60,worstFrame:0};
  const settings={sfx:true,music:true,best:null,deepest:1,fastest:null,bestScore:0,bestRound:1,bestCombo:0,ghostRounds:0,run:null};
  // 固定种子入口：?seed=xxx 让每次新开一局都使用同一张地图，?seed=xxx&demo=1 直接开局做演示。
  const seedParam=(()=>{try{return new URLSearchParams(location.search).get('seed')||'';}catch(e){return '';}})();
  const demoParam=(()=>{try{return new URLSearchParams(location.search).get('demo')||'';}catch(e){return '';}})();
  const demoSeed=seedParam.replace(/[^0-9A-Za-z._-]/g,'').slice(0,64)||(demoParam==='1'?'trae-demo':'');
  const demoMode=demoParam==='1';
  try{storage=demoMode?null:window.localStorage;}catch(e){storage=null;}
  if(storage){
    try{
      const saved=JSON.parse(storage.getItem(C.storage)||'null');
      if(saved){
        settings.sfx=saved.sfx!==false;settings.music=saved.music!==false;
        settings.best=Number.isFinite(saved.best)?saved.best:null;
        settings.deepest=Number.isFinite(saved.deepest)?Math.max(1,Math.floor(saved.deepest)):1;
        settings.fastest=Number.isFinite(saved.fastest)?saved.fastest:null;
        settings.bestScore=Number.isFinite(saved.bestScore)?Math.max(0,Math.floor(saved.bestScore)):0;
        settings.bestRound=Number.isFinite(saved.bestRound)?Math.max(1,Math.floor(saved.bestRound)):settings.deepest||1;
        settings.bestCombo=Number.isFinite(saved.bestCombo)?Math.max(0,Math.floor(saved.bestCombo)):0;
        settings.ghostRounds=Number.isFinite(saved.ghostRounds)?Math.max(0,Math.floor(saved.ghostRounds)):0;
        settings.run=saved.run||null;
      }
    }catch(e){settings.run=null;}
  }
  function save(){try{if(storage)storage.setItem(C.storage,JSON.stringify(settings));}catch(e){}}
  function randomRunSeed(){return `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`;}
  function formatTime(t){const n=Math.max(0,Math.floor(t||0));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
  function formatScore(n){return String(Math.max(0,Math.floor(n||0))).padStart(6,'0');}
  function depthLabel(depth){return String(Math.max(1,depth||1)).padStart(2,'0');}
  function show(id){$(id).classList.remove('hidden');}
  function hide(id){$(id).classList.add('hidden');}
  function hideScreens(){['menu-screen','pause-screen','fail-screen','help-modal'].forEach(id=>hide(id));}
  function toast(text,duration=2300,kind='info'){
    const el=$('toast');if(!el)return;
    el.textContent=text;el.dataset.kind=kind;el.classList.remove('hidden');
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.add('hidden'),duration);
  }
  function localStorageGet(key){try{return storage&&storage.getItem(key);}catch(e){return null;}}

  function runData(source){
    const s=source||state;
    if(!s||!s.world)return null;
    return {version:6,seed:s.runSeed,sector:s.sector,depth:s.depth,deepest:s.deepestFloor,
      signature:s.world.signature(s.sector),
      player:{x:s.player.x,y:s.player.y},
      access:s.access,terminals:{...s.terminals},stabilizers:{...s.stabilizers},chips:{...s.chips},
      powerOff:!!s.powerOff,
      sequence:s.sequence?{order:[...s.sequence.order],completed:{...s.sequence.completed}}:null,
      checkpoint:s.checkpoint,health:s.player.health,haste:s.player.haste||0,
      time:s.time,runTime:s.runTime,deaths:s.deaths,empUsed:s.empUsed,
      empCharges:s.emp.charges,empCooldown:s.emp.cooldown||0,
      arcade:{...s.arcade,summary:null}};
  }
  function saveProgress(){if(!state||demoMode)return;settings.run=runData(state);save();}
  function checkpointLabel(){
    if(!state)return '';
    return state.checkpoint==='access'?'安检接入点':state.checkpoint==='terminal-a'?'终端 A':state.checkpoint==='terminal-b'?'终端 B':state.checkpoint==='stabilizer-c'?'稳压节点 C':state.checkpoint==='power'?'区域电源':'入口';
  }
  function normalizedRun(run){
    if(!run||typeof run!=='object'||run.version!==6)return null;
    if(typeof run.seed!=='string'||!Number.isInteger(run.sector)||run.sector<0)return null;
    return run;
  }
  function canContinueRun(raw){
    const run=normalizedRun(raw);if(!run)return false;
    try{
      const world=G.createWorld({seed:run.seed});
      const level=world.sectorLevel(run.sector);
      return !!R.restoreProgress(run,level,world);
    }catch(e){return false;}
  }
  function syncDeepest(depth){
    settings.deepest=Math.max(settings.deepest||1,depth||1);
    save();
  }
  function refreshMenu(){
    const run=normalizedRun(settings.run);
    const canContinue=!!run&&canContinueRun(run);
    $('btn-continue').classList.toggle('hidden',!canContinue);
    $('btn-start').textContent=canContinue?'开始新潜入':'开始行动';
    $('btn-start').classList.toggle('secondary-button',canContinue);
    $('btn-start').classList.toggle('primary-button',!canContinue);
    if(canContinue)$('btn-continue').textContent=`继续深入 · 深度 ${depthLabel(run.depth||run.sector+1)}`;
    $('menu-record').textContent=`最高分 ${formatScore(settings.bestScore)} · 最深深度 ${settings.deepest||1} · 最高 ${settings.bestCombo} 连击`;
    const notice=$('menu-notice');
    if(notice){
      const text=incompatibleNotice||(demoSeed?`固定种子 ${demoSeed} · ${demoMode?'演示模式，不写入本地纪录':'新开一局与刷新后都是同一张地图'}`:'');
      notice.textContent=text;notice.classList.toggle('hidden',!text);
    }
  }
  function commitRecords(final){
    if(!state||!state.arcade)return {newRecord:false,bestScore:settings.bestScore,bestRound:settings.deepest,bestCombo:settings.bestCombo};
    const a=state.arcade;
    if(!a.bestAtStart)a.bestAtStart={score:settings.bestScore||0,round:settings.deepest||1,combo:settings.bestCombo||0};
    const before=a.bestAtStart;
    if(final||a.settled){
      settings.bestScore=Math.max(settings.bestScore||0,a.score);
      settings.deepest=Math.max(settings.deepest||1,state.depth);
      settings.bestCombo=Math.max(settings.bestCombo||0,a.maxCombo);
      settings.ghostRounds=Math.max(settings.ghostRounds||0,a.ghostRounds||0);
      settings.bestRound=settings.deepest;
      save();
    }
    const isNew=!!final&&(a.score>before.score||state.depth>before.round||a.maxCombo>before.combo);
    return {newRecord:isNew,bestScore:settings.bestScore,bestRound:settings.deepest,bestCombo:settings.bestCombo};
  }

  function enterRun(options){
    options=options||{};
    if(options.fresh)settings.run=null;
    const previous=state&&state.arcade;
    const runSeed=options.runSeed||(state&&state.runSeed)||randomRunSeed();
    const world=options.world||G.createWorld({seed:runSeed});
    const sector=Number.isInteger(options.sector)?Math.max(0,options.sector):0;
    const level=world.sectorLevel(sector);
    const carried=options.arcade||null;
    const bestAtStart=options.bestAtStart||(carried&&carried.bestAtStart)||{score:settings.bestScore||0,round:settings.deepest||1,combo:settings.bestCombo||0};
    const arcade=carried?{score:carried.score||0,combo:carried.combo||0,maxCombo:carried.maxCombo||0,chips:carried.chips||0,
      ghostRounds:carried.ghostRounds||0,totalTime:carried.totalTime||0,bestAtStart}:{bestAtStart};
    state=R.start({level,world,sector,seed:runSeed,runSeed,time:options.time||0,runTime:options.runTime||0,
      deaths:options.deaths||0,empUsed:options.empUsed||0,empCharges:C.emp.charges,arcade,health:3});
    syncDeepest(state.depth);
    sessionToken++;testInput=null;autoDescend=false;
    renderer.cinematicTime=0;renderer.particles=[];renderer.floatingTexts=[];renderer.shake=0;
    hideScreens();show('hud');input.reset();acc=0;last=performance.now();lastHud=0;lastSaveAt=last;
    renderer.setWorld(world);renderer.focus(state.player.x,state.player.y,true);renderer.prewarm(state,true);renderer.clampCamera(state);renderer.measureControls();
    saveProgress();
    if(settings.music)audio.ensure();
    const hint=$('control-hint');if(hint)hint.classList.toggle('hidden',!!localStorageGet('blackout-hint'));
    toast(options.intro||`深度 ${depthLabel(state.depth)} · 潜入 AI 设施，前往安检接入点`,3200,'intro');
    updateHud(true);
    return state;
  }
  function startNewRun(intro){
    settings.run=null;failedRun=null;save();
    return enterRun({fresh:true,runSeed:demoSeed||randomRunSeed(),sector:0,deaths:0,empUsed:0,runTime:0,
      intro:intro||(demoSeed?`固定种子 ${demoSeed} · 深度 01 · 前往安检接入点`:'深度 01 · 断电行动开始 · 前往安检接入点')});
  }
  function restartSameSeed(){
    const target=failedRun;
    if(!target)return startNewRun();
    failedRun=null;settings.run=null;save();
    return enterRun({fresh:true,runSeed:target.runSeed,sector:0,deaths:0,empUsed:0,runTime:0,
      intro:`同种子重开 · 路线已还原（上局深度 ${depthLabel(target.depth)}）`});
  }
  function continueRun(){
    if(!settings.run)return startNewRun();
    const run=normalizedRun(settings.run);
    if(!run)return incompatibleReset();
    const world=G.createWorld({seed:run.seed});
    const level=world.sectorLevel(run.sector);
    const restored=R.restoreProgress(run,level,world);
    if(!restored)return incompatibleReset();
    state=restored;
    const savedBest=state.arcade&&state.arcade.bestAtStart;
    if(state.arcade)state.arcade.bestAtStart={
      score:Math.min(settings.bestScore||0,savedBest?savedBest.score:settings.bestScore||0),
      round:Math.min(settings.deepest||1,savedBest?savedBest.round:settings.deepest||1),
      combo:Math.min(settings.bestCombo||0,savedBest?savedBest.combo:settings.bestCombo||0)
    };
    syncDeepest(state.depth);
    if(settings.music)audio.ensure();
    sessionToken++;testInput=null;autoDescend=false;
    renderer.cinematicTime=0;renderer.particles=[];renderer.floatingTexts=[];renderer.shake=0;
    hideScreens();show('hud');input.reset();
    renderer.setWorld(world);renderer.focus(state.player.x,state.player.y,true);renderer.prewarm(state,true);renderer.clampCamera(state);renderer.measureControls();
    last=performance.now();acc=0;lastSaveAt=performance.now();updateHud(true);
    toast(`已恢复：深度 ${depthLabel(state.depth)} · ${checkpointLabel()}`,2600,'intro');
    return state;
  }
  function incompatibleReset(){
    settings.run=null;
    incompatibleNotice='本局地图版本不一致，已重置进行中的一局，纪录保留。';
    save();refreshMenu();
    return startNewRun('本局地图版本不一致 · 已从深度 01 重新潜入');
  }
  function startGame(useSaved){return useSaved?continueRun():startNewRun();}

  function home(){
    if(state&&state.status==='playing')saveProgress();
    state=null;sessionToken++;hideScreens();hide('hud');show('menu-screen');
    input&&input.reset();if(audio){audio.mode='silent';audio.stopMusic(.12);}refreshMenu();
  }
  function pause(){if(!state||state.status!=='playing')return;R.pause(state);saveProgress();input.reset();audio.snapshot(state);show('pause-screen');}
  function resume(){if(!state||state.status!=='paused')return;R.resume(state);hide('pause-screen');audio.snapshot(state);if(audio.musicBuffer)audio.startMusic();last=performance.now();lastSaveAt=last;acc=0;}
  function restartFromPause(){startNewRun();}
  function showHelp(from){helpReturn=from||'menu';show('help-modal');}
  function closeHelp(){hide('help-modal');if(helpReturn==='pause'&&state&&state.status==='paused')show('pause-screen');else if(helpReturn==='menu')show('menu-screen');helpReturn='menu';}
  function handleEscape(){
    if(!$('help-modal').classList.contains('hidden')){closeHelp();return;}
    if(!$('fail-screen').classList.contains('hidden'))return;
    if(state&&state.status==='playing')pause();else if(state&&state.status==='paused')resume();
  }
  function useEmp(){
    if(!state||state.status!=='playing')return;
    const result=R.useEmp(state);
    if(!result.ok)toast(result.reason);
    else{renderer.addBurst(state.player.x,state.player.y,'#72e6ff',32,210);renderer.shake=7;sound('emp');toast(`EMP 已释放 · 瘫痪 ${result.hit} 台守卫`);}
    updateHud(true);
  }
  function ensureAudio(){return audio.ensure();}
  function sound(kind){
    if(kind==='power')return audio.powerOff();
    if(kind==='complete')return audio.sfx('complete');
    return audio.sfx(kind);
  }
  function targetPosition(id){return [...state.level.terminals,...(state.level.stabilizers||[])].find(t=>t.id===id)||state.player;}
  const BEARINGS=['东','东南','南','西南','西','西北','北','东北'];
  function bearingLabel(dx,dy){return BEARINGS[(Math.round(Math.atan2(dy,dx)/(Math.PI/4))+8)%8];}
  function failureCopy(s,info){
    const fi=info||s.failInfo||{},p=s.player;
    const guard=fi.guardId?s.guards.find(g=>g.id===fi.guardId):null;
    const gx=guard?guard.x:Number.isFinite(fi.guardX)?fi.guardX:null;
    const gy=guard?guard.y:Number.isFinite(fi.guardY)?fi.guardY:null;
    const fromDirection=gx!=null?bearingLabel(gx-p.x,gy-p.y):'';
    const cause=fi.cause||'unknown';
    let lead=fi.reason||'行动失败';
    if(gx!=null)lead=cause==='grab'?`${String(fi.guardId||'').toUpperCase()} 抓住了你`:`${String(fi.guardId||'').toUpperCase()} 的视线锁定了你`;
    let detail='';
    if(cause==='alert'){
      detail=`它的视线从${fromDirection}侧扫过来，在你停留的位置持续聚焦，把警戒推满；满格会扣血并强制暴露，同一深度内第二次再扣 2 点生命。`;
    }else if(cause==='grab'){
      detail=p.hidden?`它从${fromDirection}侧看着你躲进掩体，随后直接追了进来。`:`它从${fromDirection}侧追近；被发现后没有及时切断视线或拉开距离。`;
    }else if(gx!=null){
      detail=`它的视线从${fromDirection}侧扫过来，你没有及时躲到墙后。`;
    }
    return {lead:`深度 ${depthLabel(s.depth)} · ${lead}`,detail};
  }

  function autoCompleteSectorForTest(){
    if(!state||state.powerOff)return false;
    const level=state.level;
    const access=level.terminals.find(t=>t.kind==='access');
    if(access)R.completeInteraction(state,access);
    const order=state.sequence?state.sequence.order:['a','b'];
    for(const id of order){
      const node=id==='c'?(level.stabilizers||[])[0]:level.terminals.find(t=>t.id===id);
      if(node)R.completeInteraction(state,node);
    }
    const power=level.terminals.find(t=>t.kind==='power');
    if(power)R.completeInteraction(state,power);
    handleEvents(state.events.splice(0));
    updateHud(true);
    return state.powerOff;
  }

  function handleEvents(events){
    for(const e of events){
      if(e.type==='failed'){
        sound('failed');const arcade=state.arcade;
        clearTimeout(toastTimer);toastTimer=0;
        const toastEl=$('toast');toastEl.classList.add('hidden');toastEl.textContent='';toastEl.dataset.kind='';
        hide('hud');
        failedRun={runSeed:state.runSeed,depth:state.depth};
        const record=commitRecords(true);saveProgress();if(arcade){settings.run=null;save();}
        const copy=failureCopy(state,state.failInfo);
        $('fail-reason').textContent=copy.lead;
        $('fail-detail').textContent=copy.detail;
        $('fail-score').textContent=formatScore(arcade?arcade.score:0);
        $('fail-round').textContent=state.depth;
        $('fail-combo').textContent=arcade?arcade.maxCombo:0;$('fail-chips').textContent=arcade?arcade.chips:0;
        $('fail-time').textContent=formatTime(arcade?arcade.totalTime:state.runTime);
        $('fail-best').textContent=`最佳 ${formatScore(record.bestScore)} · 最深深度 ${settings.deepest} · 最高 ${record.bestCombo} 连击`;
        $('fail-record').classList.toggle('hidden',!record.newRecord);
        $('fail-taunt').textContent=e.taunt?`“${e.taunt}”`:'';$('fail-taunt').classList.toggle('hidden',!e.taunt);
        show('fail-screen');input.reset();
        return;
      }
      if(e.type==='alert-spike'){
        renderer.shake=Math.max(renderer.shake,10);
        renderer.addBurst(state.player.x,state.player.y,'#ff6872',20,160);
        toast(e.escalated?`再次暴露！生命 -${e.cost} · 剩余 ${e.health}`:`被守卫发现！生命 -${e.cost} · 先撤到墙后`,2600,'danger');
      }
      if(e.type==='tutorial-hint')toast('红色锥形 = 会被发现；墙后和掩体 = 安全。前 20 秒只有 3 名守卫。',5200,'intro');
      if(e.type==='cover-safe')toast('隐蔽生效 · 青色状态表示掩体正在保护你',1800,'cover');
      if(e.type==='cover-exposed')toast('已被目击！红色掩体仍会被守卫追捕，换点或用 EMP',2400,'danger');
      if(e.type==='cover-search')toast('已进入掩体 · 黄色状态表示守卫正在搜索最后位置',2000,'cover');
      if(e.type==='guard-taunt'&&!e.finalHit){clearTimeout(toastTimer);hide('toast');}
      if(e.type==='access-complete'){sound('complete');saveProgress();toast('安检接入完成 · 数据库权限已解锁');const p=targetPosition('access');renderer.addBurst(p.x,p.y,'#72f6d2',26,150);}
      if(e.type==='terminal-complete'){sound('complete');saveProgress();toast(state.sequence?`节点 ${e.id.toUpperCase()} 破解完成 · 噪声脉冲已扩散`:`终端 ${e.id.toUpperCase()} 已上线`);const p=targetPosition(e.id);renderer.addBurst(p.x,p.y,C.colors.mint,26,150);}
      if(e.type==='stabilizer-noise')sound('stabilizer-noise');
      if(e.type==='stabilizer-complete'){sound('complete');saveProgress();toast('节点 C 稳压完成 · 噪声脉冲已扩散');const p=targetPosition('c');renderer.addBurst(p.x,p.y,'#72f6d2',32,180);}
      if(e.type==='hit'&&e.source!=='alert'){sound('hit');renderer.shake=8;renderer.addBurst(state.player.x,state.player.y,'#ff6872',12,120);}
      if(e.type==='score')renderer.addFloatingText(e.x!=null?e.x:state.player.x,e.y!=null?e.y:state.player.y,`+${e.points}`,e.kind==='chip'?'#72e6ff':'#bff3ff');
      if(e.type==='ghost-lost'||e.type==='combo-break')saveProgress();
      if(e.type==='chip-collected'){
        sound('complete');saveProgress();
        const label=e.chipType==='emp'?'EMP 芯片':e.chipType==='haste'?'疾速芯片':'数据芯片';
        const benefit=e.actor==='ai'?'守卫加速！':e.resource==='emp'?'EMP +1':e.resource==='overflow'?'EMP 已满 · 转化 +100 分':e.resource==='haste'?'移动加速 5 秒':`+${e.points||200} 分`;
        toast(`${label} · ${benefit}`,e.actor==='ai'?1800:2200,e.actor==='ai'?'danger':'score');
        renderer.addBurst(e.x,e.y,e.chipType==='emp'?C.colors.empChip:e.chipType==='haste'?C.colors.hasteChip:C.colors.dataChip,20,140);
      }
      if(e.type==='hunter-contest')toast('猎手正在争夺芯片 · 抢先拾取或用 EMP 拦截',2000,'danger');
      if(e.type==='multiplier-up'){sound('complete');toast(`连击倍率提升至 ×${e.multiplier.toFixed(1)}`,1500,'score');}
      if(e.type==='combo-break')toast('连击中断 · 重新保持隐蔽',1300,'danger');
      if(e.type==='power-off'){
        sound('power');renderer.shake=8;
        const p=targetPosition('power');renderer.addBurst(p.x,p.y,'#a4ffe3',40,220);
        commitRecords(false);saveProgress();
        const summary=state.arcade&&state.arcade.summary;
        toast(summary?`区域断电 · 深度 ${depthLabel(state.depth)} 结算：用时 ${formatTime(summary.roundTime)} · 时间 +${summary.timeBonus} · ${summary.ghost?'无痕 +'+summary.ghostBonus:'无痕未达成'} · 闸门已开启，继续逼近 AI 核心`:'区域断电 · AI 设施失去一层动力 · AI 核心闸门已开启',4200,'score');
        updateHud(true);
      }
      if(e.type==='sector-enter'){
        syncDeepest(state.depth);saveProgress();commitRecords(false);
        renderer.prewarm(state);
        toast(`深度 ${depthLabel(state.depth)} · 继续深入 AI 设施，纪录同步刷新`,2200,'intro');
        updateHud(true);
      }
    }
  }

  function updateHud(force){
    if(!state)return;
    const o=R.currentObjective(state);
    const zone=state.level.zones[Math.min(2,Math.max(0,state.phase-1))];
    $('stage-chip').textContent=`DEPTH ${depthLabel(state.depth)} · ${zone?zone.name:''}`;
    if(state.arcade){
      $('score-value').textContent=formatScore(state.arcade.score);
      $('combo-value').textContent=`×${state.arcade.multiplier.toFixed(1)} · ${state.arcade.combo}连`;
      $('chip-value').textContent=`芯片 ${state.arcade.roundChips}/2`;
      const haste=$('haste-value');haste.classList.toggle('hidden',!(state.player.haste>0));
      if(state.player.haste>0)haste.textContent=`疾速 ${state.player.haste.toFixed(1)}s`;
    }
    $('objective-text').textContent=o.title;
    $('objective-detail').textContent=state.lockReason||o.detail;
    const health=$('health');if(health.querySelectorAll('i').length!==3)health.insertAdjacentHTML('afterbegin','<i></i><i></i><i></i>');
    health.querySelectorAll('i').forEach((el,i)=>el.classList.toggle('off',i>=state.player.health));
    $('health-text').textContent=`生命 ${state.player.health}/3`;
    $('alert-fill').style.width=state.alert+'%';
    $('alert-fill').style.background=state.alert>65?'#ff5f68':state.alert>30?'#ff9a5c':'#72f6d2';
    const coverLabel=state.player.coverState==='exposed'?'已被目击':state.player.coverState==='search'?'搜索最后位置':'隐蔽生效';
    $('alert-text').textContent=state.alert>75?'追捕中':state.alert>30?'被怀疑':state.player.hidden?coverLabel:'未发现';
    $('alert-text').classList.toggle('cover-safe',state.player.hidden&&state.player.coverState==='safe');
    $('alert-text').classList.toggle('cover-danger',state.player.hidden&&state.player.coverState==='exposed');
    const seq=$('sequence-track');
    if(state.sequence&&state.access){
      seq.classList.remove('hidden');
      seq.innerHTML=state.sequence.order.map((id,i)=>{
        const done=!!state.sequence.completed[id],current=i===state.sequence.index;
        const cls=done?'done':current?'current':'';
        return `${i?'<i class="seq-arrow">→</i>':''}<span class="seq-node ${cls}">${done?'✓':i+1} ${id.toUpperCase()}</span>`;
      }).join('');
    }else seq.classList.add('hidden');
    $('emp-count').textContent='×'+state.emp.charges;
    const cd=$('emp-cooldown'),empLocked=(state.emp.lock||0)>0;
    cd.style.height=empLocked?(state.emp.lock/C.alertSoft.empLockSeconds*100)+'%':state.emp.cooldown>0?(state.emp.cooldown/C.emp.cooldown*100)+'%':'0';
    $('btn-emp').disabled=state.emp.charges<=0||state.emp.cooldown>0||empLocked;
    const near=R.nearbyInteraction(state),btn=$('btn-interact');
    if(near&&near.locked){
      // 锁定态也保留底部提示，明确告诉玩家缺哪一步。
      btn.classList.remove('hidden');btn.classList.remove('automatic');btn.classList.add('locked');
      $('interact-label').textContent=/锁定/.test(near.reason)?near.reason:`锁定 · ${near.reason}`;
      $('interact-key').textContent='完成前置目标后自动解锁';
      $('interact-progress').style.width='0%';
      btn.setAttribute('aria-valuenow','0');
      if(force)toast(near.reason);
    }else if(near){
      btn.classList.remove('hidden');btn.classList.remove('locked');btn.classList.add('automatic');
      $('interact-label').textContent=near.kind==='power'?'正在关闭电源':near.kind==='access'?'正在接入安检':near.kind==='stabilizer'?'正在稳压节点 C':state.sequence?`正在破解终端 ${near.id.toUpperCase()}`:'正在破解终端';
      $('interact-key').textContent=near.kind==='stabilizer'||state.sequence?'自动进行 · 噪声可能吸引守卫':'自动进行 · 移动/离开重置';
      $('interact-progress').style.width=(state.interaction.progress*100)+'%';
      btn.setAttribute('aria-valuenow',String(Math.round(state.interaction.progress*100)));
    }else{
      btn.classList.remove('automatic');btn.classList.remove('locked');btn.classList.add('hidden');btn.setAttribute('aria-valuenow','0');
    }
    const moving=Math.hypot(state.player.vx,state.player.vy)>25;
    if(moving&&$('toast').dataset.kind==='intro')hide('toast');
    if((state.time>20||moving||state.interaction.held||near)&&!$('control-hint').classList.contains('hidden'))dismissControlHint();
  }
  function dismissControlHint(){
    $('control-hint').classList.add('hidden');
    try{if(storage)storage.setItem('blackout-hint','1');}catch(e){}
  }

  function frame(now){
    requestAnimationFrame(frame);
    const dt=Math.min(.1,(now-(last||now))/1000);last=now;
    fps.frames++;fps.elapsed+=dt;fps.worstFrame=Math.max(fps.worstFrame,dt);
    if(fps.elapsed>=.5){
      fps.last=fps.frames/fps.elapsed;fps.min=Math.min(fps.min,fps.last);
      fps.frames=0;fps.elapsed=0;
    }
    if(state&&state.status==='playing'){
      if(autoDescend){
        const gate=state.level.gate;
        if(gate&&!state.powerOff&&state.player.y>gate.y-280)autoCompleteSectorForTest();
        autoRepath-=dt;
        if(!autoPath||!autoPath.length||autoRepath<=0){
          autoPath=R.findPath(state,600,gate?(state.powerOff?gate.exitY+140:gate.y-130):state.player.y+600);
          autoRepath=.45;
        }
        while(autoPath&&autoPath.length&&Math.hypot(autoPath[0].x-state.player.x,autoPath[0].y-state.player.y)<26)autoPath.shift();
        const waypoint=autoPath&&autoPath.length?autoPath[0]:null;
        if(waypoint){
          const dx=waypoint.x-state.player.x,dy=waypoint.y-state.player.y,length=Math.max(1,Math.hypot(dx,dy));
          testInput={x:dx/length,y:dy/length};
        }else testInput={x:0,y:1};
      }
      acc+=dt;let loops=0;
      while(acc>=C.step&&loops<8&&state.status==='playing'){
        const events=R.step(state,testInput||input.vector(),C.step);
        handleEvents(events);acc-=C.step;loops++;
      }
      if(now-lastAudioSnapshot>120){const snap=audio.snapshot(state);if(snap.mode==='chase'&&snap.previousMode!=='chase')sound('chase');lastAudioSnapshot=now;}
      if(now-lastSaveAt>2500&&acc<C.step){saveProgress();lastSaveAt=now;}
      renderer.draw(state,dt,acc/C.step);
      if(now-lastHud>90){updateHud(false);lastHud=now;}
    }else if(state&&(state.status==='failed'||state.status==='paused')){
      audio.snapshot(state);
      renderer.draw(state,state.status==='failed'?0:dt);
    }
  }

  function bind(){
    $('btn-start').addEventListener('click',()=>startNewRun());
    $('btn-continue').addEventListener('click',()=>startGame(true));
    $('btn-pause').addEventListener('click',pause);$('btn-resume').addEventListener('click',resume);
    $('btn-restart-pause').addEventListener('click',restartFromPause);$('btn-home-pause').addEventListener('click',home);
    const syncSound=()=>{
      $('btn-sound').textContent=settings.sfx?'音效：开':'音效：关';$('btn-sound').setAttribute('aria-pressed',String(settings.sfx));
      $('btn-music').textContent=settings.music?'音乐：开':'音乐：关';$('btn-music').setAttribute('aria-pressed',String(settings.music));
    };
    syncSound();
    $('btn-sound').addEventListener('click',()=>{settings.sfx=!settings.sfx;save();syncSound();if(settings.sfx)sound('click');});
    $('btn-music').addEventListener('click',()=>{settings.music=!settings.music;audio.setEnabled('music',settings.music);save();syncSound();if(settings.music){ensureAudio();sound('click');}});
    $('btn-restart-fail').addEventListener('click',restartSameSeed);
    $('btn-new-fail').addEventListener('click',()=>startNewRun());
    $('btn-home-fail').addEventListener('click',home);
    $('btn-help-menu').addEventListener('click',()=>showHelp('menu'));
    $('btn-help-pause').addEventListener('click',()=>{hide('pause-screen');showHelp('pause');});
    $('btn-close-help').addEventListener('click',closeHelp);
    document.addEventListener('visibilitychange',()=>{if(document.hidden){if(state&&state.status==='playing')saveProgress();pause();}});
    window.addEventListener('pagehide',()=>{if(state&&state.status==='playing')saveProgress();});
    window.addEventListener('resize',()=>renderer.resize());
    input.onPause=handleEscape;
    input.onEmp=useEmp;
  }

  function init(){
    const canvas=$('game');renderer=new window.BlackoutRenderer(canvas);input=new window.BlackoutInput(canvas);audio=new window.BlackoutAudio(settings);bind();
    previewWorld=G.createWorld({seed:'menu-preview'});
    state=R.start({level:previewWorld.sectorLevel(0),world:previewWorld,sector:0,seed:'menu-preview'});
    renderer.setWorld(previewWorld);renderer.focus(state.player.x,state.player.y+260,true);renderer.prewarm(state,true);renderer.clampCamera(state);
    renderer.draw(state,0);state=null;
    if(settings.run&&!canContinueRun(settings.run)){
      incompatibleNotice='本局地图版本不一致，已重置进行中的一局，纪录保留。';
      settings.run=null;save();
    }
    refreshMenu();
    window.__blackout={
      get state(){return state;},get renderer(){return renderer;},get input(){return input;},get settings(){return settings;},
      get audio(){return audio.snapshot(state);},
      get fps(){return {last:fps.last,min:fps.min,worstFrame:fps.worstFrame};},
      resetFps:()=>{fps.last=60;fps.min=60;fps.frames=0;fps.elapsed=0;fps.worstFrame=0;},
      get chunks(){return renderer.memoryStats();},
      get memory(){return {...renderer.memoryStats(),heap:globalThis.performance&&performance.memory?performance.memory.usedJSHeapSize:null};},
      get worldStats(){return state&&state.world?{...state.world.stats,cache:state.world.cacheSize(),focusSector:state.sector}:null;},
      get seedInfo(){return {seed:demoSeed||null,demo:demoMode,runSeed:state?state.runSeed:null};},
      start:startNewRun,pause,resume,restart:()=>startNewRun(),restartSame:restartSameSeed,home,emp:useEmp,
      step:seconds=>{if(!state)return;for(let i=0;i<Math.round(seconds*30)&&state.status==='playing';i++)handleEvents(R.step(state,testInput||input.vector(),C.step));updateHud(true);},
      setTestInput:value=>{testInput=value?{x:value.x||0,y:value.y||0,interact:!!value.interact}:null;},
      autoDescendForTest:on=>{autoDescend=!!on;autoPath=null;autoRepath=0;testInput=on?{x:0,y:1}:null;},
      teleportForTest:(x,y)=>{if(!state||!R.walkableAt(state,x,y))throw new Error('目标点不可行走');state.player.x=x;state.player.y=y;state.player.prevX=x;state.player.prevY=y;renderer.focus(x,y,true);renderer.prewarm(state,true);},
      completeForTest:id=>{const t=[...state.level.terminals,...(state.level.stabilizers||[])].find(t=>t.id===id);if(!t)throw new Error('unknown target');const changed=R.completeInteraction(state,t);if(changed)handleEvents(state.events.splice(0));updateHud(true);return changed;},
      completeSectorForTest:autoCompleteSectorForTest,
      fastDescendForTest:count=>{
        if(!state)return null;
        const steps=Math.max(0,Math.floor(count||1));
        for(let i=0;i<steps;i++){
          autoCompleteSectorForTest();
          const gate=state.level.gate;
          if(!gate)break;
          state.player.x=gate.centerX;state.player.y=gate.exitY+2;state.player.prevX=state.player.x;state.player.prevY=state.player.y;
          R.step(state,{},C.step);
          handleEvents(state.events.splice(0));
          renderer.prewarm(state);
        }
        renderer.draw(state,0);
        updateHud(true);
        return {sector:state.sector,depth:state.depth,...renderer.memoryStats()};
      },
      failForTest:(reason,data)=>{const changed=R.fail(state,reason||'测试结束',data);if(changed)handleEvents(state.events.splice(0));return changed;},
      findPath:(x,y)=>R.findPath(state,x,y),
      generateWorld:seed=>G.createWorld({seed}),
      sectorLevel:value=>state?state.world.sectorLevel(value):null,
      audioController:audio,
      version:'infinite-canvas-dev29'
    };
    window.__gameReady=true;
    if(demoMode)startNewRun();
    requestAnimationFrame(frame);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
