(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const C=window.BlackoutConfig,L=window.BlackoutLevel,R=window.BlackoutRules,G=window.BlackoutGenerator;
  let state=null,renderer=null,input=null,audio=null,last=0,acc=0,toastTimer=0,lastHud=0,lastAudioSnapshot=0,helpReturn='menu',storage=null,testInput=null,sessionToken=0;
  let roundTransition=null,lastSaveAt=0,segmentCache=new Map(),completedFloors=new Set(),completionLedger=new Map(),failedRun=null;
  const settings={sfx:true,music:true,best:null,deepest:1,fastest:null,bestScore:0,bestRound:1,bestCombo:0,ghostRounds:0,run:null};
  try{storage=window.localStorage;}catch(e){storage=null;}
  if(storage){
    try{
      const saved=JSON.parse(storage.getItem(C.storage)||'null');
      if(saved){
        settings.sfx=saved.sfx!==false;settings.music=saved.music!==false;
        settings.best=Number.isFinite(saved.best)?saved.best:null;
        settings.deepest=Number.isFinite(saved.deepest)?Math.max(1,Math.floor(saved.deepest)):1;
        settings.fastest=Number.isFinite(saved.fastest)?saved.fastest:null;
        settings.bestScore=Number.isFinite(saved.bestScore)?Math.max(0,Math.floor(saved.bestScore)):0;
        const hadBestRound=Number.isFinite(saved.bestRound);
        settings.bestRound=hadBestRound?Math.max(1,Math.floor(saved.bestRound)):settings.deepest||1;
        settings.bestCombo=Number.isFinite(saved.bestCombo)?Math.max(0,Math.floor(saved.bestCombo)):0;
        settings.ghostRounds=Number.isFinite(saved.ghostRounds)?Math.max(0,Math.floor(saved.ghostRounds)):0;
        settings.run=saved.run||null;
        if(!hadBestRound)save();
      }
    }catch(e){settings.run=null;}
  }
  function save(){try{if(storage)storage.setItem(C.storage,JSON.stringify(settings));}catch(e){}}
  function ledgerForSave(){
    const merged=new Map();
    if(settings.run&&Array.isArray(settings.run.completionLedger))for(const e of settings.run.completionLedger){
      if(e&&Number.isInteger(e.floor)&&e.proof&&e.proof.floor===e.floor)merged.set(e.floor,e);
    }
    for(const [floor,e] of completionLedger)merged.set(floor,e);
    return Array.from(merged.values()).sort((a,b)=>a.floor-b.floor).slice(-64);
  }
  function randomRunSeed(){return `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`;}
  function cleanCount(value,max){return Number.isFinite(value)?Math.max(0,Math.floor(Math.min(max??1e9,value))):0;}
  function cleanRunNumbers(run){
    const time=Number.isFinite(run.time)?Math.min(1800,Math.max(0,run.time)):0;
    return {...run,time,runTime:Number.isFinite(run.runTime)?Math.min(1800000,Math.max(time,run.runTime)):time,
      deaths:cleanCount(run.deaths),empUsed:cleanCount(run.empUsed),empCharges:cleanCount(run.empCharges,C.emp.charges)};
  }
  function syncDeepest(floor){settings.deepest=Math.max(settings.deepest||1,floor);save();refreshMenu();}
  function floorLevel(floor,seed,runSeed){return G.generateFloor({floor,seed,runSeed});}
  function runData(completed,source){
    const s=source||state;
    if(!s)return null;
    return {version:s.continuous?5:4,floor:s.floor,deepestFloor:s.deepestFloor||s.floor,seed:s.seed,runSeed:s.runSeed,
      continuous:s.continuous,segmentSettled:!!s.segmentSettled,powerOff:!!s.powerOff,haste:s.player.haste||0,
      player:{x:s.player.x,y:s.player.y},
      access:s.access,terminals:{...s.terminals},stabilizers:{...s.stabilizers},chips:{...s.chips},
      arcade:{...s.arcade,summary:null},
      mechanics:s.sequence?'sequence':'legacy',
      segments:s.continuous&&!source?[...Array.from(segmentCache.values()),snapshotSegment()].filter(Boolean):[],
      completedFloors:s.continuous&&!source?ledgerForSave().map(e=>e.floor):[],
      completionLedger:s.continuous&&!source?ledgerForSave():[],
      sequence:s.sequence?{order:[...s.sequence.order],completed:{...s.sequence.completed}}:null,
      checkpoint:s.checkpoint,
      time:s.time,runTime:s.runTime,deaths:s.deaths,empUsed:s.empUsed,
      empCharges:s.emp.charges,empCooldown:s.emp.cooldown||0,completed:!!completed};
  }
  function saveProgress(){if(!state)return;settings.run=runData(state.powerOff);save();}
  function checkpointLabel(){
    const cp=state&&state.level.checkpoints.find(c=>c.id===state.checkpoint);
    if(!cp)return '';
    return state.checkpoint==='access'?'安检接入点':state.checkpoint==='terminal-a'?'终端 A':state.checkpoint==='terminal-b'?'终端 B':state.checkpoint==='stabilizer-c'?'稳压节点 C':'入口';
  }
  function normalizedRun(run){
    if(!run||typeof run!=='object')return null;
    const legacy=run.version===1;
    if(!legacy&&![2,3,4,5].includes(run.version))return null;
    if(run.arcade&&run.arcade.gameOver)return null;
    const floor=!legacy&&Number.isInteger(run.floor)&&run.floor>=1?run.floor:1;
    // v1 没有楼层/待下潜语义，即使混入 completed 也按第 1 层当前进度恢复。
    return {...run,floor,completed:legacy?false:!!run.completed,legacy,
      continuous:run.version>=5&&run.continuous===true};
  }
  function canContinueRun(raw){
    const run=normalizedRun(raw);if(!run)return false;
    const level=run.legacy?L.createFixedLevel():floorLevel(run.floor,run.seed,run.runSeed);
    return !!R.restoreProgress(run,level);
  }
  function refreshMenu(){
    let canContinue=false;
    try{canContinue=canContinueRun(settings.run);}catch(e){canContinue=false;}
    $('btn-continue').classList.toggle('hidden',!canContinue);
    $('btn-start').textContent=canContinue?'开始新潜入':'开始行动';
    $('btn-start').classList.toggle('secondary-button',canContinue);
    $('btn-start').classList.toggle('primary-button',!canContinue);
    if(canContinue){
      const run=normalizedRun(settings.run),floor=run.floor,next=run.completed?floor+1:floor;
      $('btn-continue').textContent=run.continuous?`继续深入 · 深度 ${floor}`:`继续潜入 · 第 ${next} 轮`;
    }
    $('menu-record').textContent=`最高分 ${formatScore(settings.bestScore)} · 最多第 ${settings.bestRound} 轮 · 最高 ${settings.bestCombo} 连击`;
  }
  function toast(text,duration=2300,kind='info'){const el=$('toast');el.textContent=text;el.dataset.kind=kind;el.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.add('hidden'),duration);}
  function show(id){$(id).classList.remove('hidden');}
  function hide(id){$(id).classList.add('hidden');}
  function hideScreens(){['menu-screen','pause-screen','fail-screen','win-screen','help-modal'].forEach(id=>hide(id));}
  function formatTime(t){const n=Math.max(0,Math.floor(t||0));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
  function formatScore(n){return String(Math.max(0,Math.floor(n||0))).padStart(6,'0');}
  function commitRecords(final){
    if(!state||!state.arcade)return {score:false,round:false,combo:false};
    const a=state.arcade;
    if(!a.bestAtStart)a.bestAtStart={score:settings.bestScore||0,round:settings.bestRound||1,combo:settings.bestCombo||0};
    const before=a.bestAtStart;
    const isFinal=!!final;
    if(isFinal||a.settled){
      settings.bestScore=Math.max(settings.bestScore||0,a.score);
      settings.bestRound=Math.max(settings.bestRound||1,state.floor);
      settings.deepest=Math.max(settings.deepest||1,state.floor);
      settings.bestCombo=Math.max(settings.bestCombo||0,a.maxCombo);
      settings.ghostRounds=Math.max(settings.ghostRounds||0,a.ghostRounds||0);
      save();
    }
    const isNew=isFinal&&(a.score>before.score||state.floor>before.round||a.maxCombo>before.combo);
    return {newRecord:isNew,bestScore:settings.bestScore,bestRound:settings.bestRound,bestCombo:settings.bestCombo};
  }

  function enterFloor(floor,options){
    options=options||{};
    if(options.fresh)settings.run=null;
    segmentCache.clear();completedFloors.clear();completionLedger.clear();
    const previous=state&&state.arcade;
    const runSeed=options.runSeed||(state&&state.runSeed)||randomRunSeed();
    const level=floorLevel(floor,options.seed,runSeed);
    const carried=options.arcade||(options.fresh?null:previous);
    const bestAtStart=options.bestAtStart||(carried&&carried.bestAtStart)||{score:settings.bestScore||0,round:settings.bestRound||1,combo:settings.bestCombo||0};
    const arcade=carried?{score:carried.score||0,combo:carried.combo||0,maxCombo:carried.maxCombo||0,chips:carried.chips||0,
      ghostRounds:carried.ghostRounds||0,totalTime:carried.totalTime||0,bestAtStart}:{bestAtStart};
    state=R.start({level,floor,seed:level.seed,runSeed,time:0,runTime:options.runTime||0,
      deaths:options.deaths||0,empUsed:options.empUsed||0,empCharges:C.emp.charges,arcade,continuous:options.continuous!==false&&!options.classic});
    syncDeepest(floor);
    sessionToken++;testInput=null;renderer.cinematicTime=0;renderer.particles=[];renderer.floatingTexts=[];renderer.shake=0;
    hideScreens();hide('round-clear');hide('segment-summary');show('hud');input.reset();acc=0;last=performance.now();lastHud=0;lastSaveAt=last;roundTransition=null;
    renderer.focus(state.player.x,state.player.y,true);renderer.buildTerrain(state);renderer.clampCamera(state);
    settings.run=runData(false);save();
    if(settings.music)audio.ensure();
    $('control-hint').classList.toggle('hidden',!!localStorageGet('blackout-hint'));
    toast(options.intro||`第 ${floor} 轮 · 前往安检接入点，避开守卫视野`,3200,'intro');updateHud(true);
    return state;
  }
  function startNewRun(){
    settings.run=null;failedRun=null;save();
    return enterFloor(1,{fresh:true,bestAtStart:{score:settings.bestScore||0,round:settings.bestRound||1,combo:settings.bestCombo||0},
      runSeed:randomRunSeed(),deaths:0,empUsed:0,runTime:0,intro:'第 1 轮 · 前往安检接入点，避开守卫的红色视野'});
  }
  function restartSameSeed(){
    const target=failedRun;
    if(!target)return startNewRun();
    failedRun=null;settings.run=null;save();
    return enterFloor(1,{fresh:true,runSeed:target.runSeed,deaths:0,empUsed:0,runTime:0,
      bestAtStart:{score:settings.bestScore||0,round:settings.bestRound||1,combo:settings.bestCombo||0},
      intro:`同种子重开 · 第 1 轮路线已还原（深度 ${String(target.depth||1).padStart(2,'0')}）`});
  }
  function continueRun(){
    if(!settings.run)return startNewRun();
    const normalized=normalizedRun(settings.run);
    if(!normalized)return startNewRun();
    const run=cleanRunNumbers(normalized);
    if(run.legacy){
      const level=L.createFixedLevel(),restored=R.restoreProgress(run,level);
      if(!restored)return startNewRun();
      state=restored;state.runSeed=randomRunSeed();state.runTime=state.time||0;state.floor=1;state.seed=level.seed;
      if(settings.music)audio.ensure();
      sessionToken++;testInput=null;hideScreens();hide('segment-summary');show('hud');input.reset();renderer.focus(state.player.x,state.player.y,true);renderer.buildTerrain(state);renderer.clampCamera(state);
      saveProgress();last=performance.now();acc=0;updateHud(true);return state;
    }
    const level=floorLevel(run.floor,run.seed,run.runSeed),restored=R.restoreProgress(run,level);
    if(!restored)return startNewRun();
    segmentCache.clear();
    completedFloors=new Set();completionLedger=new Map();
    if(Array.isArray(run.completionLedger))for(const entry of run.completionLedger){
      if(!entry||entry.floor!==entry.floor||!Number.isInteger(entry.floor)||entry.floor<1||entry.floor>1000000||
        typeof entry.seed!=='string'||!Number.isFinite(entry.score)||!Number.isFinite(entry.ghostRounds))continue;
      const oldLevel=floorLevel(entry.floor,entry.seed,run.runSeed);
      const signature=oldLevel.generation&&oldLevel.generation.signature||'';
      if(entry.signature!==signature)continue;
      const proof=entry.proof;
      if(!proof||proof.seed!==entry.seed||proof.floor!==entry.floor||proof.version!==5||
        proof.continuous!==true||proof.powerOff!==true||proof.completed!==true)continue;
      try{
        const valid=R.restoreProgress(proof,oldLevel);
        if(!valid||valid.arcade.score!==entry.score||valid.arcade.ghostRounds!==entry.ghostRounds)continue;
        completedFloors.add(entry.floor);completionLedger.set(entry.floor,{...entry,signature});
      }catch(e){/* 无完整通关证明的账本记录不采信 */}
    }
    if(run.powerOff&&restored.arcade.settled)recordCompletion(restored);
    if(run.continuous&&Array.isArray(run.segments)){
      const savedSnaps=[...run.segments.filter(s=>s&&!s.powerOff).slice(-4),...run.segments.filter(s=>s&&s.powerOff).slice(-6)];
      for(const snap of savedSnaps){
        if(!snap||!Number.isInteger(snap.floor)||snap.floor<1||snap.floor>1000000||snap.floor===run.floor||typeof snap.seed!=='string')continue;
        try{
          const oldLevel=floorLevel(snap.floor,snap.seed,run.runSeed);
          const oldData={version:5,floor:snap.floor,deepestFloor:run.deepestFloor||run.floor,seed:snap.seed,runSeed:run.runSeed,
            continuous:true,powerOff:!!snap.powerOff,completed:!!snap.powerOff,segmentSettled:!!snap.segmentSettled,
            player:snap.player||{x:600,y:3100},access:snap.access,terminals:snap.terminals,stabilizers:snap.stabilizers,chips:snap.chips,
            arcade:{...snap.arcade,settled:!!snap.arcade.settled,gameOver:false},sequence:snap.sequence,checkpoint:snap.checkpoint,
            time:snap.time||0,runTime:run.runTime,deaths:run.deaths,empUsed:run.empUsed,empCharges:snap.empCharges,
            empCooldown:snap.empCooldown,completed:!!snap.powerOff};
          if(R.restoreProgress(oldData,oldLevel)){
            segmentCache.set(snap.floor,snap);
            if(snap.powerOff)recordCompletion(R.restoreProgress(oldData,oldLevel));
          }
        }catch(e){/* 损坏的旧段快照丢弃；当前段仍可继续，缺失段使用完成态墓碑。 */}
      }
    }
    if(run.completed&&!run.continuous){
      syncDeepest(run.floor+1);
      settings.bestRound=Math.max(settings.bestRound||1,run.floor);save();
      const old=restored.arcade;
      return enterFloor(run.floor+1,{classic:true,runSeed:run.runSeed,deaths:run.deaths,empUsed:run.empUsed,runTime:run.runTime,
        arcade:{score:old.score,combo:old.combo,maxCombo:old.maxCombo,chips:old.chips,ghostRounds:old.ghostRounds,totalTime:old.totalTime,bestAtStart:old.bestAtStart}});
    }
    state=restored;
    const restoredStart=state.arcade&&state.arcade.bestAtStart;
    if(state.arcade)state.arcade.bestAtStart={
      score:Math.min(settings.bestScore||0,restoredStart?restoredStart.score:settings.bestScore||0),
      round:Math.min(settings.bestRound||1,restoredStart?restoredStart.round:settings.bestRound||1),
      combo:Math.min(settings.bestCombo||0,restoredStart?restoredStart.combo:settings.bestCombo||0)
    };
    syncDeepest(state.floor);if(settings.music)audio.ensure();
    sessionToken++;testInput=null;renderer.cinematicTime=0;renderer.particles=[];renderer.floatingTexts=[];renderer.shake=0;
    hideScreens();hide('segment-summary');show('hud');input.reset();renderer.focus(state.player.x,state.player.y,true);renderer.buildTerrain(state);renderer.clampCamera(state);
    last=performance.now();acc=0;lastSaveAt=performance.now();updateHud(true);toast(`已恢复：第 ${state.floor} 轮 · ${checkpointLabel()}`,2600,'intro');
    return state;
  }
  function startGame(useSaved){return useSaved?continueRun():startNewRun();}
  function recordCompletion(s){
    if(!s||!s.powerOff)return;
    completedFloors.add(s.floor);
    completionLedger.set(s.floor,{floor:s.floor,seed:s.seed,signature:s.level&&s.level.generation&&s.level.generation.signature||'',
      score:s.arcade?s.arcade.score||0:0,ghostRounds:s.arcade?s.arcade.ghostRounds||0:0,proof:runDataForState(s)});
  }
  function runDataForState(s){return runData(true,s);}
  function snapshotSegment(){
    if(!state)return null;
    return {floor:state.floor,seed:state.seed,access:state.access,terminals:{...state.terminals},stabilizers:{...state.stabilizers},
      chips:{...state.chips},powerOff:state.powerOff,won:state.won,time:state.time,checkpoint:state.checkpoint,
      sequence:state.sequence?{order:[...state.sequence.order],index:state.sequence.index,completed:{...state.sequence.completed}}:null,
      player:{x:state.player.x,y:state.player.y},status:state.status,segmentSettled:!!state.segmentSettled,
      arcadeGhost:state.arcade.ghost,seen:state.arcade.seen,hit:state.arcade.hit,empCharges:state.emp.charges,empCooldown:state.emp.cooldown||0,
      arcade:{...state.arcade}};
  }
  function crossSegment(direction){
    if(!state||(direction==='next'&&!state.powerOff))return false;
    if(direction==='previous'&&state.floor<=1)return false;
    const oldFloor=state.floor,old=snapshotSegment(),oldArcade=state.arcade;
    const oldRunTime=state.runTime,oldDeaths=state.deaths,oldEmpUsed=state.empUsed,oldDeepest=state.deepestFloor||oldFloor;
    if(direction==='next'&&!state.segmentSettled){
      R.settleRound(state);state.segmentSettled=true;state.arcade.summary=null;
      settings.bestRound=Math.max(settings.bestRound||1,oldFloor);
      settings.bestScore=Math.max(settings.bestScore||0,oldArcade.score);
      settings.bestCombo=Math.max(settings.bestCombo||0,oldArcade.maxCombo);
    }
    old.segmentSettled=!!state.segmentSettled;old.arcade={...state.arcade};
    old.arcadeGhost=state.arcade.ghost;old.seen=state.arcade.seen;old.hit=state.arcade.hit;
    segmentCache.set(oldFloor,old);
    if(old.powerOff&&!completionLedger.has(oldFloor))recordCompletion(state);
    while(segmentCache.size>6){
      const reusable=Array.from(segmentCache.keys()).find(f=>segmentCache.get(f)&&segmentCache.get(f).powerOff);
      if(reusable==null)break;
      segmentCache.delete(reusable);
    }
    const next=direction==='previous'?oldFloor-1:oldFloor+1;
    const ledgerProof=completionLedger.get(next)&&completionLedger.get(next).proof;
    let target=ledgerProof?{floor:next,seed:ledgerProof.seed,access:ledgerProof.access,
      terminals:{...ledgerProof.terminals},stabilizers:{...ledgerProof.stabilizers},chips:{...ledgerProof.chips},
      powerOff:true,won:false,time:ledgerProof.time||0,checkpoint:ledgerProof.checkpoint,
      sequence:ledgerProof.sequence?{...ledgerProof.sequence}:null,segmentSettled:true,
      arcadeGhost:ledgerProof.arcade.ghost!==false,seen:!!ledgerProof.arcade.seen,hit:!!ledgerProof.arcade.hit,
      empCharges:ledgerProof.empCharges,empCooldown:ledgerProof.empCooldown||0,
      arcade:{...ledgerProof.arcade,settled:true,summary:null}}:segmentCache.get(next)||null;
    // 只有已验证完成账本才能在快照缺失时重建完成态；到达深度本身不能证明通关。
    if(!target&&completedFloors.has(next)){
      const level=floorLevel(next,null,state.runSeed);
      const ids=[...level.terminals,...(level.stabilizers||[])].map(t=>t.id);
      target={floor:next,seed:level.seed,access:true,terminals:{a:true,b:true},stabilizers:{c:true},
        chips:Object.fromEntries((level.chips||[]).map(c=>[c.id,'ai'])),powerOff:true,won:false,time:0,checkpoint:'terminal-b',
        sequence:{order:[...((level.mechanics&&level.mechanics.order)||[])],index:3,completed:{a:true,b:true,c:true}},
        segmentSettled:true,arcadeGhost:true,seen:false,hit:false,empCharges:C.emp.charges,empCooldown:0,
        arcade:{...oldArcade,roundChips:0}};
      for(const id of ids)if(id==='a'||id==='b')target.terminals[id]=true;
    }
    const oldX=state.player.x,oldY=state.player.y,oldVx=state.player.vx,oldVy=state.player.vy;
    const oldCamera={x:renderer.camera.x,y:renderer.camera.y};
    const shift=direction==='next'?C.continuous.segmentSpacing:-C.continuous.segmentSpacing;
    const level=floorLevel(next,target&&target.seed,state.runSeed);
    const arcade={...oldArcade,roundChips:0,roundTime:0,summary:null,lateChipScore:0,settled:!!(target&&target.powerOff),
      ghost:target?target.arcadeGhost!==false:true,seen:target?!!target.seen:false,hit:target?!!target.hit:false};
    const haste=state.player.haste||0;
    state=R.start({level,floor:next,deepestFloor:Math.max(oldDeepest,oldFloor,next),seed:level.seed,runSeed:state.runSeed,
      time:target?target.time:0,runTime:oldRunTime,deaths:oldDeaths,empUsed:oldEmpUsed,
      empCharges:target?target.empCharges:C.emp.charges,arcade,continuous:true,haste});
    state.deepestFloor=Math.max(oldDeepest,oldFloor,next);
    const targetY=oldY-shift;
    const landing=R.walkableAt(state,oldX,targetY)?{x:oldX,y:targetY}:
      R.nearestWalkable(state,600,direction==='next'?300:2845);
    if(!landing)throw new Error('连续区段缺少合法落点');
    state.player.x=landing.x;state.player.y=landing.y;state.player.prevX=landing.x;state.player.prevY=landing.y;
    state.player.vx=oldVx;state.player.vy=oldVy;state.emp.cooldown=target?(target.empCooldown||0):0;
    state.segmentSettled=!!(target&&target.segmentSettled);
    if(target){
      state.access=target.access;state.terminals={...target.terminals};state.stabilizers={...target.stabilizers};state.chips={...target.chips};
      state.powerOff=target.powerOff;state.won=target.won;state.checkpoint=target.checkpoint;
      state.arcade.roundChips=target.arcade.roundChips||0;
      state.arcade.roundTime=target.arcade.roundTime||0;
      state.time=target.time||0;
      if(state.sequence&&target.sequence){state.sequence.order=[...target.sequence.order];R.syncSequenceIndex(state);}
      if(target.powerOff){
        state.arcade.settled=true;state.segmentSettled=target.segmentSettled!==false;
        state.arcade.ghost=target.arcadeGhost!==false;
        for(const g of state.guards){g.mode='offline';g.stun=9999;}
      }
    }
    state.arcade.roundTime=target&&target.arcade?target.arcade.roundTime||0:0;
    state.arcade.summary=null;state.events.length=0;
    syncDeepest(next);saveProgress();
    renderer.lastState=null;renderer.guardRender.clear();renderer.particles=[];renderer.floatingTexts=[];renderer.shake=0;
    renderer.buildTerrain(state);
    renderer.camera.x=oldCamera.x;renderer.camera.y=oldCamera.y-shift;renderer.clampCamera(state);
    renderer.playerRender={x:state.player.x,y:state.player.y};
    hide('round-clear');hide('segment-summary');show('hud');last=performance.now();acc=0;lastSaveAt=last;
    toast(direction==='next'?`深度 ${String(next).padStart(2,'0')} · 通道已开启`:`返回深度 ${String(next).padStart(2,'0')}`,1600,'intro');
    updateHud(true);
    return true;
  }
  function nextFloor(){if(!state||!state.powerOff)return false;if(!state.continuous){const next=state.floor+1;return enterFloor(next,{classic:true,runSeed:state.runSeed,deaths:state.deaths,empUsed:state.empUsed,runTime:state.runTime});}return crossSegment('next');}
  function home(){if(state&&state.status==='playing')saveProgress();state=null;sessionToken++;hideScreens();hide('hud');hide('round-clear');hide('segment-summary');show('menu-screen');input&&input.reset();if(audio){audio.mode='silent';audio.stopMusic(.12);}refreshMenu();}
  function pause(){if(!state||state.status!=='playing')return;R.pause(state);saveProgress();input.reset();audio.snapshot(state);show('pause-screen');}
  function resume(){if(!state||state.status!=='paused')return;R.resume(state);hide('pause-screen');audio.snapshot(state);if(audio.musicBuffer)audio.startMusic();last=performance.now();lastSaveAt=last;acc=0;}
  function restartFromPause(){startNewRun();}
  function retry(){if(state&&state.arcade&&state.arcade.gameOver){toast('本局已结束，请再来一局');return false;}return false;}
  function restartWhole(){startNewRun();}
  function showHelp(from){helpReturn=from||'menu';show('help-modal');}
  function closeHelp(){hide('help-modal');if(helpReturn==='pause'&&state&&state.status==='paused')show('pause-screen');else if(helpReturn==='menu')show('menu-screen');helpReturn='menu';}
  function handleEscape(){
    if(!$('help-modal').classList.contains('hidden')){closeHelp();return;}
    if(!$('win-screen').classList.contains('hidden')||!$('fail-screen').classList.contains('hidden'))return;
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
  function targetPosition(id){const t=[...state.level.terminals,...(state.level.stabilizers||[])].find(t=>t.id===id);return t||state.player;}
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
    if(cause==='timeout'){
      lead='行动超时';detail='设施完成封锁，你在行动窗口内没有完成本段目标。';
    }else if(cause==='alert'){
      detail=`它的视线从${fromDirection}方向扫过来，在你停留的位置持续聚焦，把警戒推满；满格会扣血并强制暴露，同一段内第二次再扣 2 点生命。`;
    }else if(cause==='grab'){
      detail=p.hidden?`它从${fromDirection}方向看着你躲进掩体，随后直接追了进来。`:`它从${fromDirection}方向追近；被发现后没有及时切断视线或拉开距离。`;
    }else if(gx!=null){
      detail=`它的视线从${fromDirection}方向扫过来，你没有及时躲到墙后。`;
    }
    return {lead:`深度 ${String(s.floor).padStart(2,'0')} · ${lead}`,detail};
  }
  function showSegmentSummary(){const panel=$('segment-summary');if(!panel)return;panel.classList.remove('hidden');updateSegmentSummary();}
  function hideSegmentSummary(){const panel=$('segment-summary');if(panel)panel.classList.add('hidden');}
  function updateSegmentSummary(){
    const panel=$('segment-summary');if(!panel||panel.classList.contains('hidden')||!state||!state.arcade)return;
    const a=state.arcade,s=a.summary;if(!s){hideSegmentSummary();return;}
    $('segment-depth').textContent=`DEPTH ${String(state.floor).padStart(2,'0')} · 本段结算`;
    $('segment-total').textContent=formatScore(a.score);
    $('segment-time').textContent=formatTime(s.roundTime);
    $('segment-time-bonus').textContent=`+${s.timeBonus}`;
    $('segment-ghost-bonus').textContent=s.ghost?`+${s.ghostBonus}`:'未达成';
    $('segment-combo').textContent=`×${Number(s.multiplier||1).toFixed(1)} · ${s.maxCombo||0} 连`;
    $('segment-late').textContent=`+${a.lateChipScore||0}`;
  }

  function handleEvents(events){
    for(const e of events){
      if(e.type==='failed'){
        sound('failed');const arcade=state.arcade;
        // 失败页只保留现场与结算卡：清掉顶部提示条和 HUD，避免与“行动失败”并存。
        clearTimeout(toastTimer);toastTimer=0;
        const toastEl=$('toast');toastEl.classList.add('hidden');toastEl.textContent='';toastEl.dataset.kind='';
        hide('hud');hide('segment-summary');
        failedRun={runSeed:state.runSeed,depth:state.floor};
        const record=commitRecords(true);saveProgress();if(arcade){settings.run=null;save();}
        const copy=failureCopy(state,state.failInfo);
        $('fail-reason').textContent=copy.lead;
        $('fail-detail').textContent=copy.detail;
        $('fail-score').textContent=formatScore(arcade?arcade.score:0);$('fail-round').textContent=state.floor;
        $('fail-combo').textContent=arcade?arcade.maxCombo:0;$('fail-chips').textContent=arcade?arcade.chips:0;
        $('fail-time').textContent=formatTime(arcade?arcade.totalTime:state.runTime);
        $('fail-best').textContent=`最佳 ${formatScore(record.bestScore)} · 最多第 ${record.bestRound} 轮 · 最高 ${record.bestCombo} 连击`;
        $('fail-record').classList.toggle('hidden',!record.newRecord);
        $('fail-taunt').textContent=e.taunt?`“${e.taunt}”`:'';$('fail-taunt').classList.toggle('hidden',!e.taunt);
        hide('round-clear');hide('segment-summary');show('fail-screen');input.reset();
        return;
      }
      if(e.type==='alert-spike'){
        renderer.shake=Math.max(renderer.shake,10);
        renderer.addBurst(state.player.x,state.player.y,'#ff6872',20,160);
        toast(e.escalated?`再次暴露！生命 -${e.cost} · 剩余 ${e.health}`:`被守卫发现！生命 -${e.cost} · 先撤到墙后`,2600,'danger');
      }
      if(e.type==='tutorial-hint'){
        toast('红色锥形 = 会被发现；墙后和掩体 = 安全。前 20 秒只有 3 名守卫。',5200,'intro');
      }
      if(e.type==='cover-safe'){toast('隐蔽生效 · 青色状态表示掩体正在保护你',1800,'cover');}
      if(e.type==='cover-exposed'){toast('已被目击！红色掩体仍会被守卫追捕，换点或用 EMP',2400,'danger');}
      if(e.type==='cover-search'){toast('已进入掩体 · 黄色状态表示守卫正在搜索最后位置',2000,'cover');}
      if(e.type==='guard-taunt'&&!e.finalHit){clearTimeout(toastTimer);hide('toast');}
      if(e.type==='access-complete'){sound('complete');saveProgress();toast('安检接入完成 · 通往双数据库的门已解锁');const p=targetPosition('access');renderer.addBurst(p.x,p.y,'#72f6d2',26,150);}
      if(e.type==='terminal-complete'){sound('complete');saveProgress();toast(state.sequence?`节点 ${e.id.toUpperCase()} 稳压完成 · 噪声脉冲已扩散`:`终端 ${e.id.toUpperCase()} 已上线 · 检查点已保存`);const p=targetPosition(e.id);renderer.addBurst(p.x,p.y,'#ffd36a',26,150);}
      if(e.type==='stabilizer-noise')sound('stabilizer-noise');
      if(e.type==='stabilizer-complete'){sound('complete');saveProgress();toast('节点 C 稳压完成 · 噪声脉冲已扩散');const p=targetPosition('c');renderer.addBurst(p.x,p.y,'#ffd36a',32,180);}
      if(e.type==='hit'&&e.source!=='alert'){sound('hit');renderer.shake=8;renderer.addBurst(state.player.x,state.player.y,'#ff6872',12,120);}
      if(e.type==='score'){
        renderer.addFloatingText(e.x!=null?e.x:state.player.x,e.y!=null?e.y:state.player.y,`+${e.points}`,e.kind==='chip'?'#72e6ff':'#ffd36a');
      }
      if(e.type==='ghost-lost'||e.type==='combo-break')saveProgress();
      if(e.type==='chip-collected'){
        sound('complete');saveProgress();if(state.segmentSettled)commitRecords(false);
        const label=e.chipType==='emp'?'EMP 芯片':e.chipType==='haste'?'疾速芯片':'数据芯片';
        const benefit=e.actor==='ai'?'守卫加速！':e.resource==='emp'?'EMP +1':e.resource==='overflow'?'EMP 已满 · 转化 +100 分':e.resource==='haste'?'移动加速 5 秒':`+${e.points||200} 分`;
        toast(`${label} · ${benefit}`,e.actor==='ai'?1800:2200,e.actor==='ai'?'danger':'score');
        renderer.addBurst(e.x,e.y,e.chipType==='emp'?'#ffd36a':e.chipType==='haste'?'#ff8b68':'#72e6ff',20,140);
      }
      if(e.type==='hunter-contest')toast('猎手正在争夺芯片 · 抢先拾取或用 EMP 拦截',2000,'danger');
      if(e.type==='multiplier-up'){sound('complete');toast(`连击倍率提升至 ×${e.multiplier.toFixed(1)}`,1500,'score');}
      if(e.type==='combo-break')toast('连击中断 · 重新保持隐蔽',1300,'danger');
      if(e.type==='segment-cross'){
        crossSegment(e.direction);return;
      }
      if(e.type==='power-off'){
        if(state.continuous){
          recordCompletion(state);
          sound('power');renderer.shake=8;const p=targetPosition('power');renderer.addBurst(p.x,p.y,'#a4ffe3',40,220);
          commitRecords(false);saveProgress();showSegmentSummary();hide('toast');
          state.won=false;updateHud(true);continue;
        }
        const token=sessionToken,floor=state.floor,summary=state.arcade&&state.arcade.summary;
        if(!summary)return;
        sound('power');renderer.shake=12;const p=targetPosition('power');renderer.addBurst(p.x,p.y,'#a4ffe3',50,240);
        settings.fastest=!settings.fastest||state.time<settings.fastest?state.time:settings.fastest;
        if(!settings.best||state.time<settings.best)settings.best=state.time;
        commitRecords(false);saveProgress();
        $('round-clear-title').textContent=`第 ${floor} 轮完成 · 总分 ${formatScore(summary.score)}`;
        $('round-clear-bonus').textContent=`时间 +${summary.timeBonus} · ${summary.ghost?'无痕 +'+summary.ghostBonus:'本轮已被发现/受击，无无痕奖励'}`;
        hide('toast');hide('hud');testInput=null;if(input)input.reset();show('round-clear');
        roundTransition={token,remaining:C.arcade.roundIntroSeconds};
        updateHud(true);
      }
    }
  }

  function updateHud(force){
    if(!state)return;
    const o=R.currentObjective(state);
    $('stage-chip').textContent=`DEPTH ${String(state.floor).padStart(2,'0')} · ${state.level.zones[state.phase-1].name}`;
    if(state.arcade){
      $('score-value').textContent=formatScore(state.arcade.score);
      $('combo-value').textContent=`×${state.arcade.multiplier.toFixed(1)} · ${state.arcade.combo}连`;
      $('chip-value').textContent=`芯片 ${state.arcade.roundChips}/2`;
      const haste=$('haste-value');haste.classList.toggle('hidden',!(state.player.haste>0));
      if(state.player.haste>0)haste.textContent=`疾速 ${state.player.haste.toFixed(1)}s`;
    }
    $('objective-text').textContent=state.lockReason||o.title;
    $('objective-detail').textContent=state.lockReason||o.detail;
    const health=$('health');if(health.querySelectorAll('i').length!==3)health.insertAdjacentHTML('afterbegin','<i></i><i></i><i></i>');
    health.querySelectorAll('i').forEach((el,i)=>el.classList.toggle('off',i>=state.player.health));
    $('health-text').textContent=`生命 ${state.player.health}/3`;
    $('alert-fill').style.width=state.alert+'%';
    $('alert-fill').style.background=state.alert>65?'#ff5f68':state.alert>30?'#ffd36a':'#72f6d2';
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
    if(near&&!near.locked){
      btn.classList.remove('hidden');btn.classList.add('automatic');
      $('interact-label').textContent=near.kind==='power'?'正在关闭电源':near.kind==='access'?'正在接入安检':near.kind==='stabilizer'?'正在稳压节点 C':state.sequence?`正在稳压节点 ${near.id.toUpperCase()}`:'正在破解终端';
      $('interact-key').textContent=near.kind==='stabilizer'||state.sequence?'自动进行 · 噪声可能吸引守卫':'自动进行 · 移动/离开重置';
      $('interact-progress').style.width=(state.interaction.progress*100)+'%';
      btn.setAttribute('aria-valuenow',String(Math.round(state.interaction.progress*100)));
    }else{
      btn.classList.remove('automatic');
      btn.classList.add('hidden');
      btn.setAttribute('aria-valuenow','0');
      if(near&&near.locked&&force)toast(near.reason);
    }
    const moving=Math.hypot(state.player.vx,state.player.vy)>25;
    if(moving&&$('toast').dataset.kind==='intro')hide('toast');
    if((state.time>20||moving||state.interaction.held||near)&&!$('control-hint').classList.contains('hidden'))dismissControlHint();
    updateSegmentSummary();
  }
  function localStorageGet(k){try{return storage&&storage.getItem(k);}catch(e){return null;}}
  function dismissControlHint(){
    $('control-hint').classList.add('hidden');
    try{if(storage)storage.setItem('blackout-hint','1');}catch(e){}
  }

  function frame(now){
    requestAnimationFrame(frame);
    const dt=Math.min(.1,(now-(last||now))/1000);last=now;
    if(state&&(state.status==='playing'||state.status==='transition')){
      acc+=dt;let loops=0;
      while(acc>=C.step&&loops<8&&state.status==='playing'){const events=R.step(state,testInput||input.vector(),C.step);handleEvents(events);acc-=C.step;loops++;}
      if(state.status==='transition'){acc=0;return;}
      if(now-lastAudioSnapshot>120){const snap=audio.snapshot(state);if(snap.mode==='chase'&&snap.previousMode!=='chase')sound('chase');lastAudioSnapshot=now;}
      if(now-lastSaveAt>2500&&acc<C.step){saveProgress();lastSaveAt=now;}
      renderer.draw(state,dt,acc/C.step);
      if(now-lastHud>90){updateHud(false);lastHud=now;}
    }else if(state&&(state.status==='won'||state.status==='failed'||state.status==='paused')){
      audio.snapshot(state);
      // 失败时定格最后一帧：时间步进为 0，镜头与粒子不再运动，便于复盘现场。
      renderer.draw(state,state.status==='failed'?0:dt);
      if(state.status==='won'&&roundTransition&&roundTransition.token===sessionToken){
        roundTransition.remaining-=dt;
        $('next-round-countdown').textContent=`${Math.max(0,roundTransition.remaining).toFixed(1)} 秒后自动继续`;
        if(roundTransition.remaining<=0){roundTransition=null;nextFloor();}
      }
    }
  }

  function bind(){
    $('btn-start').addEventListener('click',startNewRun);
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
    $('btn-new-fail').addEventListener('click',restartWhole);
    $('btn-home-fail').addEventListener('click',home);
    $('btn-again').addEventListener('click',nextFloor);$('btn-next-round').addEventListener('click',()=>{if(roundTransition){roundTransition=null;nextFloor();}});$('btn-restart-win').addEventListener('click',restartWhole);$('btn-home-win').addEventListener('click',home);
    $('btn-help-menu').addEventListener('click',()=>showHelp('menu'));$('btn-help-pause').addEventListener('click',()=>{hide('pause-screen');showHelp('pause');});
    $('btn-close-help').addEventListener('click',closeHelp);
    document.addEventListener('visibilitychange',()=>{if(document.hidden){if(state&&state.status==='playing')saveProgress();pause();}});
    window.addEventListener('pagehide',()=>{if(state&&state.status==='playing')saveProgress();});
    window.addEventListener('resize',()=>renderer.resize());
    input.onPause=handleEscape;
    input.onEmp=useEmp;
  }

  function init(){
    const pods=$('rescue-pods');
    if(pods)pods.innerHTML=Array.from({length:18},(_,i)=>`<i class="rescue-pod" style="--row:${Math.floor(i/6)};--delay:${Math.floor(i/6)*.22}s" title="休眠舱 ${i+1}"><b></b></i>`).join('');
    const canvas=$('game');renderer=new window.BlackoutRenderer(canvas);input=new window.BlackoutInput(canvas);audio=new window.BlackoutAudio(settings);bind();
    state=R.start({level:L.createFixedLevel()});renderer.focus(state.player.x,450,true);renderer.buildTerrain(state);renderer.clampCamera(state);
    renderer.draw(state,0);state=null;refreshMenu();
    window.__blackout={
      get state(){return state;},get renderer(){return renderer;},get input(){return input;},get settings(){return settings;},get audio(){return audio.snapshot(state);},
      get segmentCacheSize(){return segmentCache.size;},get completionFloors(){return Array.from(completionLedger.keys());},
      start:startNewRun,pause,resume,retry,restart:restartWhole,restartSame:restartSameSeed,home,emp:useEmp,next:nextFloor,emitNoise:R.emitNoise,
      step:seconds=>{if(!state)return;for(let i=0;i<Math.round(seconds*30)&&state.status==='playing';i++)handleEvents(R.step(state,testInput||input.vector(),C.step));updateHud(true);},
      setTestInput:value=>{testInput=value?{x:value.x||0,y:value.y||0,interact:!!value.interact}:null;},
      teleportForTest:(x,y)=>{if(!state||!R.walkableAt(state,x,y))throw new Error('目标点不可行走');state.player.x=x;state.player.y=y;renderer.focus(x,y,true);},
      completeForTest:id=>{const t=[...state.level.terminals,...(state.level.stabilizers||[])].find(t=>t.id===id);if(!t)throw new Error('unknown target');const changed=R.completeInteraction(state,t);if(changed)handleEvents(state.events.splice(0));updateHud(true);if(id==='power'&&state&&state.powerOff&&state.continuous)recordCompletion(state);return changed;},
      failForTest:(reason,data)=>{const changed=R.fail(state,reason||'测试结束',data);if(changed)handleEvents(state.events.splice(0));return changed;},
      stopRoundTransitionForTest:()=>{roundTransition=null;hide('round-clear');},
      freezeRoundTransitionForTest:()=>{if(roundTransition)roundTransition.remaining=9999;},
      findPath:(x,y)=>R.findPath(state,x,y),
      generate:G.generateFloor,
      loadFloorForTest:(floor,seed,options)=>enterFloor(floor,Object.assign({seed,runSeed:state&&state.runSeed||'test-run'},options||{})),
      audioController:audio,
      version:'dev16'
    };
    window.__gameReady=true;requestAnimationFrame(frame);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
