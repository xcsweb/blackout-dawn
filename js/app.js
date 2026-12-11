(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const C=window.BlackoutConfig,L=window.BlackoutLevel,R=window.BlackoutRules,G=window.BlackoutGenerator;
  let state=null,renderer=null,input=null,audio=null,last=0,acc=0,toastTimer=0,lastHud=0,lastAudioSnapshot=0,helpReturn='menu',storage=null,testInput=null,sessionToken=0;
  const settings={sfx:true,music:true,best:null,deepest:1,fastest:null,run:null};
  try{storage=window.localStorage;}catch(e){storage=null;}
  if(storage){
    try{
      const saved=JSON.parse(storage.getItem(C.storage)||'null');
      if(saved){
        settings.sfx=saved.sfx!==false;settings.music=saved.music!==false;
        settings.best=Number.isFinite(saved.best)?saved.best:null;
        settings.deepest=Number.isFinite(saved.deepest)?Math.max(1,Math.floor(saved.deepest)):1;
        settings.fastest=Number.isFinite(saved.fastest)?saved.fastest:null;
        settings.run=saved.run||null;
      }
    }catch(e){settings.run=null;}
  }
  function save(){try{if(storage)storage.setItem(C.storage,JSON.stringify(settings));}catch(e){}}
  function randomRunSeed(){return `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`;}
  function cleanCount(value,max){return Number.isFinite(value)?Math.max(0,Math.floor(Math.min(max??1e9,value))):0;}
  function cleanRunNumbers(run){
    const time=Number.isFinite(run.time)?Math.min(1800,Math.max(0,run.time)):0;
    return {...run,time,runTime:Number.isFinite(run.runTime)?Math.min(1800000,Math.max(time,run.runTime)):time,
      deaths:cleanCount(run.deaths),empUsed:cleanCount(run.empUsed),empCharges:cleanCount(run.empCharges,C.emp.charges)};
  }
  function syncDeepest(floor){settings.deepest=Math.max(settings.deepest||1,floor);save();refreshMenu();}
  function floorLevel(floor,seed,runSeed){return G.generateFloor({floor,seed,runSeed});}
  function runData(completed){
    if(!state)return null;
    return {version:2,floor:state.floor,seed:state.seed,runSeed:state.runSeed,
      access:state.access,terminals:{...state.terminals},checkpoint:state.checkpoint,
      time:state.time,runTime:state.runTime,deaths:state.deaths,empUsed:state.empUsed,
      empCharges:state.emp.charges,completed:!!completed};
  }
  function saveProgress(){if(!state)return;settings.run=runData(state.powerOff);save();}
  function checkpointLabel(){
    const cp=state&&state.level.checkpoints.find(c=>c.id===state.checkpoint);
    if(!cp)return '';
    return state.checkpoint==='access'?'安检接入点':state.checkpoint==='terminal-a'?'终端 A':state.checkpoint==='terminal-b'?'终端 B':'入口';
  }
  function normalizedRun(run){
    if(!run||typeof run!=='object')return null;
    const legacy=run.version===1;
    if(!legacy&&run.version!==2)return null;
    const floor=!legacy&&Number.isInteger(run.floor)&&run.floor>=1?run.floor:1;
    // v1 没有楼层/待下潜语义，即使混入 completed 也按第 1 层当前进度恢复。
    return {...run,floor,completed:legacy?false:!!run.completed,legacy};
  }
  function canContinueRun(raw){
    const run=normalizedRun(raw);if(!run)return false;
    if(run.completed)return true;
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
      $('btn-continue').textContent=run.completed?`继续下潜 · 第 ${next} 层`:`继续行动 · 第 ${floor} 层`;
    }
    $('menu-record').textContent=`最深到达：第 ${settings.deepest} 层${settings.fastest?` · 最快单层 ${formatTime(settings.fastest)}`:''}`;
  }
  function toast(text,duration=2300,kind='info'){const el=$('toast');el.textContent=text;el.dataset.kind=kind;el.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.add('hidden'),duration);}
  function show(id){$(id).classList.remove('hidden');}
  function hide(id){$(id).classList.add('hidden');}
  function hideScreens(){['menu-screen','pause-screen','fail-screen','win-screen','help-modal'].forEach(id=>hide(id));}
  function formatTime(t){const n=Math.max(0,Math.floor(t||0));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}

  function enterFloor(floor,options){
    options=options||{};
    const runSeed=options.runSeed||(state&&state.runSeed)||randomRunSeed();
    const level=floorLevel(floor,options.seed,runSeed);
    state=R.start({level,floor,seed:level.seed,runSeed,time:0,runTime:options.runTime||0,
      deaths:options.deaths||0,empUsed:options.empUsed||0,empCharges:C.emp.charges});
    syncDeepest(floor);
    sessionToken++;testInput=null;renderer.cinematicTime=0;renderer.particles=[];renderer.shake=0;
    hideScreens();show('hud');input.reset();acc=0;last=performance.now();lastHud=0;
    renderer.focus(state.player.x,state.player.y,true);renderer.buildTerrain(state);
    settings.run=runData(false);save();
    if(settings.music)audio.ensure();
    $('control-hint').classList.toggle('hidden',!!localStorageGet('blackout-hint'));
    toast(options.intro||`第 ${floor} 层 · 前往安检接入点，避开守卫视野`,3200,'intro');updateHud(true);
    return state;
  }
  function startNewRun(){
    settings.run=null;save();
    return enterFloor(1,{runSeed:randomRunSeed(),deaths:0,empUsed:0,runTime:0,intro:'教学层 · 前往安检接入点，避开守卫的红色视野'});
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
      sessionToken++;testInput=null;hideScreens();show('hud');input.reset();renderer.focus(state.player.x,state.player.y,true);renderer.buildTerrain(state);
      saveProgress();last=performance.now();acc=0;updateHud(true);return state;
    }
    if(run.completed){
      syncDeepest(run.floor+1);
      return enterFloor(run.floor+1,{runSeed:run.runSeed,deaths:run.deaths,empUsed:run.empUsed,runTime:run.runTime});
    }
    const level=floorLevel(run.floor,run.seed,run.runSeed),restored=R.restoreProgress(run,level);
    if(!restored)return startNewRun();
    state=restored;syncDeepest(state.floor);if(settings.music)audio.ensure();
    sessionToken++;testInput=null;renderer.cinematicTime=0;renderer.particles=[];renderer.shake=0;
    hideScreens();show('hud');input.reset();renderer.focus(state.player.x,state.player.y,true);renderer.buildTerrain(state);
    last=performance.now();acc=0;updateHud(true);toast(`已恢复：第 ${state.floor} 层 · ${checkpointLabel()}`,2600,'intro');
    return state;
  }
  function startGame(useSaved){return useSaved?continueRun():startNewRun();}
  function nextFloor(){if(!state||!state.powerOff)return false;return enterFloor(state.floor+1,{runSeed:state.runSeed,deaths:state.deaths,empUsed:state.empUsed,runTime:state.runTime});}
  function home(){state=null;sessionToken++;hideScreens();hide('hud');show('menu-screen');input&&input.reset();if(audio){audio.mode='silent';audio.stopMusic(.12);}refreshMenu();}
  function pause(){if(!state||state.status!=='playing')return;R.pause(state);input.reset();audio.snapshot(state);show('pause-screen');}
  function resume(){if(!state||state.status!=='paused')return;R.resume(state);hide('pause-screen');audio.snapshot(state);if(audio.musicBuffer)audio.startMusic();last=performance.now();acc=0;}
  function restartFromPause(){startNewRun();}
  function retry(){if(R.retry(state)){hide('fail-screen');testInput=null;input.reset();renderer.focus(state.player.x,state.player.y,true);last=performance.now();acc=0;saveProgress();toast('已从当前层检查点继续；已完成目标保留');}}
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
  function targetPosition(id){const t=state.level.terminals.find(t=>t.id===id);return t||state.player;}

  function handleEvents(events){
    for(const e of events){
      if(e.type==='failed'){sound('failed');show('fail-screen');$('fail-reason').textContent=`第 ${state.floor} 层 · ${e.reason}。`;$('fail-taunt').textContent=e.taunt?`“${e.taunt}”`:'';$('fail-taunt').classList.toggle('hidden',!e.taunt);input.reset();saveProgress();}
      if(e.type==='cover-safe'){toast('隐蔽生效 · 青色状态表示掩体正在保护你',1800,'cover');}
      if(e.type==='cover-exposed'){toast('已被目击！红色掩体仍会被守卫追捕，换点或用 EMP',2400,'danger');}
      if(e.type==='cover-search'){toast('已进入掩体 · 黄色状态表示守卫正在搜索最后位置',2000,'cover');}
      if(e.type==='guard-taunt'&&!e.finalHit){clearTimeout(toastTimer);hide('toast');}
      if(e.type==='access-complete'){sound('complete');saveProgress();toast('安检接入完成 · 通往双数据库的门已解锁');const p=targetPosition('access');renderer.addBurst(p.x,p.y,'#72f6d2',26,150);}
      if(e.type==='terminal-complete'){sound('complete');saveProgress();toast(`终端 ${e.id.toUpperCase()} 已上线 · 检查点已保存`);const p=targetPosition(e.id);renderer.addBurst(p.x,p.y,'#ffd36a',26,150);}
      if(e.type==='hit'){sound('hit');renderer.shake=8;renderer.addBurst(state.player.x,state.player.y,'#ff6872',12,120);}
      if(e.type==='power-off'){
        const token=sessionToken,floor=state.floor;
        sound('power');renderer.shake=16;const p=targetPosition('power');renderer.addBurst(p.x,p.y,'#a4ffe3',70,280);
        settings.deepest=Math.max(settings.deepest,floor);
        settings.fastest=!settings.fastest||state.time<settings.fastest?state.time:settings.fastest;
        if(!settings.best||state.time<settings.best)settings.best=state.time;
        saveProgress();
        $('win-eyebrow').textContent=`FLOOR ${String(floor).padStart(2,'0')} CLEARED · HUMANITY AWAKENS`;
        $('result-time').textContent=formatTime(state.time);$('result-deaths').textContent=state.deaths;$('result-emp').textContent=state.empUsed;
        $('best-time').textContent=`第 ${floor} 层完成 · 最深到达 ${settings.deepest} 层 · 最快单层 ${formatTime(settings.fastest)}`;
        hide('hud');testInput=null;if(input)input.reset();
        document.querySelectorAll('.rescue-pod').forEach(el=>el.classList.remove('open'));
        setTimeout(()=>{if(token===sessionToken&&state&&state.won)document.querySelectorAll('.rescue-pod').forEach(el=>el.classList.add('open'));},250);
        setTimeout(()=>{if(token===sessionToken&&state&&state.won)show('win-screen');},900);
      }
    }
  }

  function updateHud(force){
    if(!state)return;
    const o=R.currentObjective(state);
    $('stage-chip').textContent=`第 ${state.floor} 层 · ${state.level.zones[state.phase-1].name}`;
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
    $('emp-count').textContent='×'+state.emp.charges;
    const cd=$('emp-cooldown');cd.style.height=state.emp.cooldown>0?(state.emp.cooldown/C.emp.cooldown*100)+'%':'0';
    $('btn-emp').disabled=state.emp.charges<=0||state.emp.cooldown>0;
    const near=R.nearbyInteraction(state),btn=$('btn-interact');
    if(near&&!near.locked){
      btn.classList.remove('hidden');btn.classList.add('automatic');
      $('interact-label').textContent=near.kind==='power'?'正在关闭电源':near.kind==='access'?'正在接入安检':'正在破解终端';
      $('interact-key').textContent='自动进行 · 移动/离开重置';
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
  }
  function localStorageGet(k){try{return storage&&storage.getItem(k);}catch(e){return null;}}
  function dismissControlHint(){
    $('control-hint').classList.add('hidden');
    try{if(storage)storage.setItem('blackout-hint','1');}catch(e){}
  }

  function frame(now){
    requestAnimationFrame(frame);
    const dt=Math.min(.1,(now-(last||now))/1000);last=now;
    if(state&&state.status==='playing'){
      acc+=dt;let loops=0;
      while(acc>=C.step&&loops<8){const events=R.step(state,testInput||input.vector(),C.step);handleEvents(events);acc-=C.step;loops++;}
      if(now-lastAudioSnapshot>120){const snap=audio.snapshot(state);if(snap.mode==='chase'&&snap.previousMode!=='chase')sound('chase');lastAudioSnapshot=now;}
      renderer.draw(state,dt,acc/C.step);
      if(now-lastHud>90){updateHud(false);lastHud=now;}
    }else if(state&&(state.status==='won'||state.status==='failed'||state.status==='paused')){
      audio.snapshot(state);renderer.draw(state,dt);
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
    $('btn-retry').addEventListener('click',retry);$('btn-restart-fail').addEventListener('click',restartWhole);$('btn-home-fail').addEventListener('click',home);
    $('btn-again').addEventListener('click',nextFloor);$('btn-restart-win').addEventListener('click',restartWhole);$('btn-home-win').addEventListener('click',home);
    $('btn-help-menu').addEventListener('click',()=>showHelp('menu'));$('btn-help-pause').addEventListener('click',()=>{hide('pause-screen');showHelp('pause');});
    $('btn-close-help').addEventListener('click',closeHelp);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
    window.addEventListener('resize',()=>renderer.resize());
    input.onPause=handleEscape;
    input.onEmp=useEmp;
  }

  function init(){
    const pods=$('rescue-pods');
    if(pods)pods.innerHTML=Array.from({length:18},(_,i)=>`<i class="rescue-pod" style="--row:${Math.floor(i/6)};--delay:${Math.floor(i/6)*.22}s" title="休眠舱 ${i+1}"><b></b></i>`).join('');
    const canvas=$('game');renderer=new window.BlackoutRenderer(canvas);input=new window.BlackoutInput(canvas);audio=new window.BlackoutAudio(settings);bind();
    state=R.start({level:L.createFixedLevel()});renderer.focus(state.player.x,450,true);renderer.buildTerrain(state);
    renderer.draw(state,0);state=null;refreshMenu();
    window.__blackout={
      get state(){return state;},get renderer(){return renderer;},get input(){return input;},get settings(){return settings;},get audio(){return audio.snapshot(state);},
      start:startNewRun,pause,resume,retry,restart:restartWhole,home,emp:useEmp,next:nextFloor,
      step:seconds=>{if(!state)return;for(let i=0;i<Math.round(seconds*30);i++)handleEvents(R.step(state,testInput||input.vector(),C.step));updateHud(true);},
      setTestInput:value=>{testInput=value?{x:value.x||0,y:value.y||0,interact:!!value.interact}:null;},
      teleportForTest:(x,y)=>{if(!state||!R.walkableAt(state,x,y))throw new Error('目标点不可行走');state.player.x=x;state.player.y=y;renderer.focus(x,y,true);},
      completeForTest:id=>{const t=state.level.terminals.find(t=>t.id===id);if(!t)throw new Error('unknown target');const changed=R.completeInteraction(state,t);if(changed)handleEvents(state.events.splice(0));updateHud(true);return changed;},
      findPath:(x,y)=>R.findPath(state,x,y),
      generate:G.generateFloor,
      loadFloorForTest:(floor,seed)=>enterFloor(floor,{seed,runSeed:state&&state.runSeed||'test-run'}),
      audioController:audio,
      version:'dev13'
    };
    window.__gameReady=true;requestAnimationFrame(frame);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
