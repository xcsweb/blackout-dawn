(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const C=window.BlackoutConfig,L=window.BlackoutLevel,R=window.BlackoutRules;
  let state=null,renderer=null,input=null,last=0,acc=0,toastTimer=0,lastHud=0,helpReturn='menu',storage=null,testInput=null;
  const settings={sfx:true,music:true,best:null,run:null};
  try{storage=window.localStorage;const saved=JSON.parse(storage.getItem(C.storage)||'null');if(saved){settings.sfx=saved.sfx!==false;settings.music=saved.music!==false;settings.best=Number.isFinite(saved.best)?saved.best:null;settings.run=saved.run||null;}}catch(e){storage=null;}
  function save(){try{if(storage)storage.setItem(C.storage,JSON.stringify(settings));}catch(e){}}
  function saveProgress(){
    if(!state||!state.access&&!state.terminals.a&&!state.terminals.b)return;
    settings.run={version:1,access:state.access,terminals:{...state.terminals},checkpoint:state.checkpoint,
      time:state.time,deaths:state.deaths,empUsed:state.empUsed,empCharges:state.emp.charges};
    save();
  }
  function clearProgress(){settings.run=null;save();}
  function checkpointLabel(){
    const cp=state&&L.checkpoints.find(c=>c.id===state.checkpoint);
    if(!cp)return '';
    return state.checkpoint==='access'?'安检接入点':state.checkpoint==='terminal-a'?'终端 A':state.checkpoint==='terminal-b'?'终端 B':'入口';
  }
  function refreshMenu(){
    const canContinue=!!R.restoreProgress(settings.run);
    $('btn-continue').classList.toggle('hidden',!canContinue);
    $('btn-start').textContent=canContinue?'开始新行动':'开始行动';
    $('btn-start').classList.toggle('secondary-button',canContinue);
    $('btn-start').classList.toggle('primary-button',!canContinue);
    if(canContinue)$('btn-continue').textContent=`继续行动 · ${settings.run.checkpoint==='access'?'安检接入点':settings.run.checkpoint==='terminal-a'?'终端 A':'终端 B'}`;
  }
  function toast(text,duration=2300,kind='info'){const el=$('toast');el.textContent=text;el.dataset.kind=kind;el.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.add('hidden'),duration);}
  function show(id){$(id).classList.remove('hidden');}
  function hide(id){$(id).classList.add('hidden');}
  function hideScreens(){['menu-screen','pause-screen','fail-screen','win-screen','help-modal'].forEach(id=>hide(id));}
  function formatTime(t){const n=Math.max(0,Math.floor(t||0));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}

  function startGame(useSaved){
    state=useSaved?R.restoreProgress(settings.run):R.start();
    if(!state)state=R.start();
    if(!useSaved){settings.run=null;save();}
    testInput=null;hideScreens();show('hud');input.reset();acc=0;last=performance.now();
    renderer.focus(state.player.x,state.player.y,true);renderer.buildTerrain(state);
    if(settings.music)ensureAudio();
    $('control-hint').classList.toggle('hidden',!!localStorageGet('blackout-hint'));
    toast(useSaved?`已恢复：${checkpointLabel()} · ${R.currentObjective(state).title}`:'目标：前往安检接入点，避开守卫的红色视野',3200,'intro');updateHud(true);
  }
  function home(){state=null;hideScreens();hide('hud');show('menu-screen');input&&input.reset();refreshMenu();}
  function pause(){if(!state||state.status!=='playing')return;R.pause(state);input.reset();show('pause-screen');}
  function resume(){if(!state||state.status!=='paused')return;R.resume(state);hide('pause-screen');last=performance.now();acc=0;}
  function restartFromPause(){startGame();}
  function retry(){if(R.retry(state)){hide('fail-screen');testInput=null;input.reset();renderer.focus(state.player.x,state.player.y,true);last=performance.now();acc=0;toast('已从最近检查点继续；已完成目标保留');}}
  function restartWhole(){startGame();}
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

  let audioCtx=null,musicTimer=null,musicStep=0;
  function ensureAudio(){
    try{
      audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();
      if(audioCtx.state==='suspended')audioCtx.resume().catch(()=>{});
      if(!musicTimer)musicTimer=setInterval(playMusicStep,460);
    }catch(e){audioCtx=null;}
    return audioCtx;
  }
  function playMusicStep(){
    if(!settings.music||!audioCtx||!state||state.status!=='playing'||document.hidden)return;
    const notes=[55,0,82.41,0,65.41,0,98,73.42],freq=notes[musicStep++%notes.length];
    if(!freq)return;
    try{
      const o=audioCtx.createOscillator(),g=audioCtx.createGain(),now=audioCtx.currentTime;
      o.type='triangle';o.frequency.setValueAtTime(freq,now);
      g.gain.setValueAtTime(.0001,now);g.gain.exponentialRampToValueAtTime(.018,now+.08);g.gain.exponentialRampToValueAtTime(.0001,now+.72);
      o.connect(g);g.connect(audioCtx.destination);o.start(now);o.stop(now+.76);
    }catch(e){}
  }
  function sound(kind){
    if(!settings.sfx)return;
    try{
      audioCtx=ensureAudio();if(!audioCtx)return;
      const o=audioCtx.createOscillator(),g=audioCtx.createGain(),now=audioCtx.currentTime;
      const freq={click:520,emp:130,complete:740,alert:220,power:55}[kind]||440;
      o.type=kind==='emp'?'sawtooth':'sine';o.frequency.setValueAtTime(freq,now);
      o.frequency.exponentialRampToValueAtTime(kind==='power'?35:freq*1.35,now+.18);
      g.gain.setValueAtTime(.035,now);g.gain.exponentialRampToValueAtTime(.0001,now+.24);
      o.connect(g);g.connect(audioCtx.destination);o.start(now);o.stop(now+.25);
    }catch(e){}
  }

  function handleEvents(events){
    for(const e of events){
      if(e.type==='failed'){show('fail-screen');$('fail-reason').textContent=e.reason+'。';input.reset();}
      if(e.type==='access-complete'){sound('complete');saveProgress();toast('安检接入完成 · 通往双数据库的门已解锁');renderer.addBurst(600,1270,'#72f6d2',26,150);}
      if(e.type==='terminal-complete'){sound('complete');saveProgress();toast(`终端 ${e.id.toUpperCase()} 已上线 · 检查点已保存`);renderer.addBurst(e.id==='a'?260:940,e.id==='a'?1810:2020,'#ffd36a',26,150);}
      if(e.type==='hit'){renderer.shake=8;renderer.addBurst(state.player.x,state.player.y,'#ff6872',12,120);}
      if(e.type==='power-off'){
        sound('power');renderer.shake=16;renderer.addBurst(600,2700,'#a4ffe3',70,280);
        if(!settings.best||state.time<settings.best)settings.best=state.time;clearProgress();
        $('result-time').textContent=formatTime(state.time);$('result-deaths').textContent=state.deaths;$('result-emp').textContent=state.empUsed;
        $('best-time').textContent=settings.best?`最佳行动时间 ${formatTime(settings.best)}`:'';
        hide('hud');testInput=null;if(input)input.reset();
        document.querySelectorAll('.rescue-pod').forEach(el=>el.classList.remove('open'));
        setTimeout(()=>document.querySelectorAll('.rescue-pod').forEach(el=>el.classList.add('open')),250);
        setTimeout(()=>{if(state&&state.won)show('win-screen');},900);
      }
    }
  }

  function updateHud(force){
    if(!state)return;
    const o=R.currentObjective(state);
    $('stage-chip').textContent=L.zones[state.phase-1].name;
    $('objective-text').textContent=state.lockReason||o.title;
    $('objective-detail').textContent=state.lockReason||o.detail;
    const health=$('health');if(health.querySelectorAll('i').length!==3)health.insertAdjacentHTML('afterbegin','<i></i><i></i><i></i>');
    health.querySelectorAll('i').forEach((el,i)=>el.classList.toggle('off',i>=state.player.health));
    $('health-text').textContent=`生命 ${state.player.health}/3`;
    $('alert-fill').style.width=state.alert+'%';
    $('alert-fill').style.background=state.alert>65?'#ff5f68':state.alert>30?'#ffd36a':'#72f6d2';
    $('alert-text').textContent=state.alert>75?'追捕中':state.alert>30?'被怀疑':state.player.hidden?'掩体中':'未发现';
    $('emp-count').textContent='×'+state.emp.charges;
    const cd=$('emp-cooldown');cd.style.height=state.emp.cooldown>0?(state.emp.cooldown/C.emp.cooldown*100)+'%':'0';
    $('btn-emp').disabled=state.emp.charges<=0||state.emp.cooldown>0;
    const near=R.nearbyInteraction(state),btn=$('btn-interact');
    if(near&&!near.locked){
      btn.classList.remove('hidden');$('interact-label').textContent=near.kind==='power'?'关闭总电源':near.kind==='access'?'接入安检':'破解终端';
      $('interact-key').textContent=near.kind==='power'?'按住直到断电':'按住 E / 交互按钮';
      $('interact-progress').style.width=(state.interaction.progress*100)+'%';
    }else{
      btn.classList.add('hidden');
      if(near&&near.locked&&force)toast(near.reason);
    }
    const moving=Math.hypot(state.player.vx,state.player.vy)>25;
    if(moving&&$('toast').dataset.kind==='intro')hide('toast');
    if((state.time>20||moving||state.interaction.held)&&!$('control-hint').classList.contains('hidden'))dismissControlHint();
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
      renderer.draw(state,dt);
      if(now-lastHud>90){updateHud(false);lastHud=now;}
    }else if(state&&(state.status==='won'||state.status==='failed')){
      renderer.draw(state,dt);
    }
  }

  function bind(){
    $('btn-start').addEventListener('click',()=>startGame(false));
    $('btn-continue').addEventListener('click',()=>startGame(true));
    $('btn-pause').addEventListener('click',pause);$('btn-resume').addEventListener('click',resume);
    $('btn-restart-pause').addEventListener('click',restartFromPause);$('btn-home-pause').addEventListener('click',home);
    const syncSound=()=>{
      $('btn-sound').textContent=settings.sfx?'音效：开':'音效：关';$('btn-sound').setAttribute('aria-pressed',String(settings.sfx));
      $('btn-music').textContent=settings.music?'音乐：开':'音乐：关';$('btn-music').setAttribute('aria-pressed',String(settings.music));
    };
    syncSound();
    $('btn-sound').addEventListener('click',()=>{settings.sfx=!settings.sfx;save();syncSound();if(settings.sfx)sound('click');});
    $('btn-music').addEventListener('click',()=>{settings.music=!settings.music;save();syncSound();if(settings.music){ensureAudio();sound('click');}});
    $('btn-retry').addEventListener('click',retry);$('btn-restart-fail').addEventListener('click',restartWhole);$('btn-home-fail').addEventListener('click',home);
    $('btn-again').addEventListener('click',restartWhole);$('btn-home-win').addEventListener('click',home);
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
    const canvas=$('game');renderer=new window.BlackoutRenderer(canvas);input=new window.BlackoutInput(canvas);bind();
    // 背景使用真实地图静态预览，菜单不推进规则。
    state=R.start();renderer.focus(state.player.x,450,true);renderer.terrain=null;renderer.buildTerrain(state);
    renderer.draw(state,0);state=null;refreshMenu();
    window.__blackout={
      get state(){return state;},get renderer(){return renderer;},get input(){return input;},
      start:startGame,pause,resume,retry,restart:restartWhole,home,emp:useEmp,
      step:seconds=>{if(!state)return;for(let i=0;i<Math.round(seconds*30);i++)handleEvents(R.step(state,testInput||input.vector(),C.step));updateHud(true);},
      setTestInput:value=>{testInput=value?{x:value.x||0,y:value.y||0,interact:!!value.interact}:null;},
      teleportForTest:(x,y)=>{if(!state||!R.walkableAt(state,x,y))throw new Error('目标点不可行走');state.player.x=x;state.player.y=y;renderer.focus(x,y,true);},
      completeForTest:id=>{const t=L.terminals.find(t=>t.id===id);if(!t)throw new Error('unknown target');const changed=R.completeInteraction(state,t);if(changed)handleEvents(state.events.splice(0));updateHud(true);return changed;},
      findPath:(x,y)=>R.findPath(state,x,y),
      version:'dev5'
    };
    window.__gameReady=true;requestAnimationFrame(frame);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
