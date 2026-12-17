(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory(require('./config.js'),require('./level.js'));
  else root.BlackoutRules=factory(root.BlackoutConfig,root.BlackoutLevel);
})(typeof globalThis!=='undefined'?globalThis:this,function(C,L){
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const COVER_TAUNTS=[
    '我都看到你钻进去了，还躲？当我瞎呀！',
    '别藏了，我看见你进去了！',
    '这掩体挡得住视线，挡不住我记住你在哪儿！'
  ];

  function currentLevel(state){return state.level||L;}
  function gateDoorOpen(state,wall){
    if(!wall.gateDoor)return false;
    // 只允许当前深度断电后的闸门打开；身后的闸门在推进瞬间闭合，保证一路向下。
    return wall.sector===state.sector&&!!state.powerOff;
  }
  function blockingRectsAt(state,y,pad){
    const world=state.world;
    if(!world)return currentLevel(state).walls||[];
    const raw=world.rectsNear(y,pad==null?C.stream.collisionWindow:pad);
    return raw.filter(wall=>!(wall.gateDoor&&gateDoorOpen(state,wall)));
  }
  function windowKey(state){
    const y=state.player?state.player.y:0;
    return `${Math.floor(y/(C.stream.windowQuantize||400))}|${state.sector|0}|${state.powerOff?1:0}`;
  }
  function rects(state){
    const world=state.world;
    if(!world)return currentLevel(state).walls||[];
    const key=windowKey(state);
    const cache=state.rectCache||(state.rectCache={key:null,rects:null});
    if(cache.key===key&&cache.rects)return cache.rects;
    cache.key=key;cache.rects=blockingRectsAt(state,state.player?state.player.y:0,C.stream.collisionWindow);
    return cache.rects;
  }
  function movementBounds(state){
    if(!state.world)return null;
    return {minX:38,maxX:1162,minY:-40,maxY:Infinity};
  }

  function circleHits(x,y,r,rect){
    const nx=clamp(x,rect.x,rect.x+rect.w), ny=clamp(y,rect.y,rect.y+rect.h);
    return (x-nx)**2+(y-ny)**2 < r*r;
  }

  function moveBody(body,dx,dy,r,blockers,bounds){
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/7));
    const sx=dx/steps, sy=dy/steps;
    let movedX=0,movedY=0;
    for(let i=0;i<steps;i++){
      const nx=body.x+sx;
      const minX=bounds?bounds.minX:38,maxX=bounds?bounds.maxX:1162;
      const minY=bounds?bounds.minY:38,maxY=bounds?bounds.maxY:3062;
      if(nx-r>=minX&&nx+r<=maxX&&!blockers.some(w=>circleHits(nx,body.y,r,w))){ body.x=nx; movedX+=sx; }
      const ny=body.y+sy;
      if(ny-r>=minY&&ny+r<=maxY&&!blockers.some(w=>circleHits(body.x,ny,r,w))){ body.y=ny; movedY+=sy; }
    }
    return {x:movedX,y:movedY};
  }

  function segmentRect(x1,y1,x2,y2,r){
    // Liang-Barsky 线段与矩形相交，用于视野遮挡。
    let t0=0,t1=1,dx=x2-x1,dy=y2-y1;
    const p=[-dx,dx,-dy,dy],q=[x1-r.x,r.x+r.w-x1,y1-r.y,r.y+r.h-y1];
    for(let i=0;i<4;i++){
      if(p[i]===0){ if(q[i]<0) return false; }
      else { const t=q[i]/p[i]; if(p[i]<0){ if(t>t1)return false; if(t>t0)t0=t; } else { if(t<t0)return false; if(t<t1)t1=t; } }
    }
    return true;
  }

  function lineBlocked(state,x1,y1,x2,y2,padding){
    return rects(state).some(w=>{
      if(!padding)return segmentRect(x1,y1,x2,y2,w);
      return segmentRect(x1,y1,x2,y2,{x:w.x-padding,y:w.y-padding,w:w.w+padding*2,h:w.h+padding*2});
    });
  }

  function rayRectDistance(x,y,angle,maxDistance,rect){
    const dx=Math.cos(angle),dy=Math.sin(angle);
    let near=0,far=maxDistance;
    for(const [origin,delta,min,max] of [[x,dx,rect.x,rect.x+rect.w],[y,dy,rect.y,rect.y+rect.h]]){
      if(Math.abs(delta)<1e-8){
        if(origin<min||origin>max)return Infinity;
        continue;
      }
      let t1=(min-origin)/delta,t2=(max-origin)/delta;
      if(t1>t2){const swap=t1;t1=t2;t2=swap;}
      near=Math.max(near,t1);far=Math.min(far,t2);
      if(near>far)return Infinity;
    }
    return near>=0?near:Infinity;
  }

  function visionDistance(state,x,y,angle,maxDistance){
    let nearest=maxDistance;
    for(const r of rects(state)){
      if(r.x>x+nearest||r.x+r.w<x-nearest||r.y>y+nearest||r.y+r.h<y-nearest)continue;
      const d=rayRectDistance(x,y,angle,nearest,r);
      if(d<nearest)nearest=d;
    }
    return nearest;
  }

  function visionRays(state,g,count){
    count=Math.max(8,Math.min(96,Math.floor(count||48)));
    const range=C.guard.vision*(g.mode==='chase'?(C.guard.chaseVision||1):1);
    // 历史配置字段名为 cosHalf，但非追捕判定直接把它作为弧度阈值；预览必须沿用同一口径。
    const half=g.mode==='chase'?Math.PI:C.guard.cosHalf;
    const rays=[];
    for(let i=0;i<=count;i++){
      const angle=g.angle-half+half*2*i/count;
      const distance=visionDistance(state,g.x,g.y,angle,range);
      rays.push({angle,distance,x:g.x+Math.cos(angle)*distance,y:g.y+Math.sin(angle)*distance});
    }
    return rays;
  }

  function pointInHide(state){
    const p=state.player;
    return currentLevel(state).hides.find(h=>p.x>=h.x&&p.x<=h.x+h.w&&p.y>=h.y&&p.y<=h.y+h.h)||null;
  }

  function canSee(state,g){
    if(g.mode==='offline'||g.stun>0)return false;
    // 首层视线演示守卫在开场短暂只演示不判定，避免玩家第一次直行就无预警掉血。
    if(g.demo&&state.tutorial&&state.time<(state.tutorial.demoBlindUntil||0))return false;
    const p=state.player, d=dist(g,p);
    if(d>C.guard.vision*(g.mode==='chase'?(C.guard.chaseVision||1):1)) return false;
    const hidden=pointInHide(state);
    if(hidden&&d>88) return false;
    if(g.mode!=='chase'){
      const angle=Math.atan2(p.y-g.y,p.x-g.x);
      let diff=Math.atan2(Math.sin(angle-g.angle),Math.cos(angle-g.angle));
      if(Math.abs(diff)>C.guard.cosHalf && d>55) return false;
    }
    return !lineBlocked(state,g.x,g.y,p.x,p.y);
  }

  function sequenceOrderForLevel(level){
    const order=level&&level.mechanics&&level.mechanics.type==='sequence'&&level.mechanics.order;
    if(!Array.isArray(order)||order.length!==3||new Set(order).size!==3||order.some(id=>!['a','b','c'].includes(id)))return null;
    return [...order];
  }

  function allSequenceDone(state){
    if(!state.sequence)return !!(state.terminals.a&&state.terminals.b);
    return state.sequence.order.every(id=>id==='c'?!!state.stabilizers.c:!!state.terminals[id]);
  }

  function syncSequenceIndex(state){
    if(!state.sequence)return;
    state.sequence.completed={a:!!state.terminals.a,b:!!state.terminals.b,c:!!state.stabilizers.c};
    state.sequence.index=state.sequence.order.findIndex(id=>!state.sequence.completed[id]);
    if(state.sequence.index<0)state.sequence.index=3;
  }

  function resetNoise(state){
    state.noise={pulses:[],channelId:null,elapsed:0,nextPulse:C.stabilizer.firstPulse,serial:0};
  }

  function doorCacheKey(state,radius){return `${state.sector|0}:${!!state.powerOff}:${Math.round((radius||C.player.radius)*10)}`;}

  function createArcade(options){
    const saved=options.arcade||{};
    return {
      score:Number.isFinite(saved.score)?Math.max(0,Math.floor(saved.score)):0,
      combo:Number.isFinite(saved.combo)?Math.max(0,Math.floor(saved.combo)):0,
      multiplier:1,maxCombo:Number.isFinite(saved.maxCombo)?Math.max(0,Math.floor(saved.maxCombo)):0,
      chips:Number.isFinite(saved.chips)?Math.max(0,Math.floor(saved.chips)):0,
      roundChips:Number.isFinite(saved.roundChips)?Math.max(0,Math.floor(saved.roundChips)):0,
      ghost:saved.ghost!==false&&!saved.seen&&!saved.hit,seen:!!saved.seen,hit:!!saved.hit,
      roundTime:Number.isFinite(saved.roundTime)?Math.max(0,saved.roundTime):0,
      summary:null,settled:false,gameOver:!!saved.gameOver,lateChipScore:0,
      ghostRounds:Number.isFinite(saved.ghostRounds)?Math.max(0,Math.floor(saved.ghostRounds)):0,
      totalTime:Number.isFinite(saved.totalTime)?Math.max(0,saved.totalTime):0,
      bestAtStart:saved.bestAtStart&&typeof saved.bestAtStart==='object'?{
        score:Number.isFinite(saved.bestAtStart.score)?Math.max(0,Math.floor(saved.bestAtStart.score)):0,
        round:Number.isFinite(saved.bestAtStart.round)?Math.max(1,Math.floor(saved.bestAtStart.round)):1,
        combo:Number.isFinite(saved.bestAtStart.combo)?Math.max(0,Math.floor(saved.bestAtStart.combo)):0
      }:null
    };
  }

  function comboMultiplier(combo){
    return Math.min(C.arcade.maxMultiplier,1+Math.floor(Math.max(0,combo)/C.arcade.comboStep)*C.arcade.comboBonus);
  }

  function addScore(state,kind,position,label){
    const a=state.arcade;
    const lateChip=kind==='chip'&&state.infinite&&state.powerOff;
    if(!a||a.gameOver||(a.settled&&!lateChip)||(state.status!=='playing'&&state.status!=='won'))return 0;
    const base=C.arcade.base[kind]||0,multiplier=comboMultiplier(a.combo);
    const gained=Math.round(base*multiplier);
    a.score+=gained;a.combo++;a.maxCombo=Math.max(a.maxCombo,a.combo);a.multiplier=comboMultiplier(a.combo);
    if(lateChip)a.lateChipScore=(a.lateChipScore||0)+gained;
    emit(state,'score',{kind,points:gained,base,multiplier,combo:a.combo,score:a.score,x:position&&position.x,y:position&&position.y,label:label||''});
    if(a.multiplier>multiplier)emit(state,'multiplier-up',{multiplier:a.multiplier,combo:a.combo});
    return gained;
  }

  function breakCombo(state,reason){
    const a=state.arcade;if(!a||a.combo===0)return;
    const previous=a.combo;
    a.combo=0;a.multiplier=1;
    emit(state,'combo-break',{reason,previous});
  }

  function markSeen(state){
    if(!state.arcade)return;
    const wasGhost=state.arcade.ghost;
    state.arcade.ghost=false;state.arcade.seen=true;
    if(wasGhost)emit(state,'ghost-lost',{reason:'seen'});
    breakCombo(state,'seen');
  }
  function markHit(state){
    if(!state.arcade)return;
    const wasGhost=state.arcade.ghost;
    state.arcade.ghost=false;state.arcade.hit=true;
    if(wasGhost)emit(state,'ghost-lost',{reason:'hit'});
    breakCombo(state,'hit');
  }

  function settleRound(state){
    const a=state.arcade;if(!a||a.settled)return null;
    const cfg=C.arcade,par=cfg.parSeconds+Math.max(0,state.floor-1)*cfg.parPerRound;
    const timeBonus=Math.round(Math.max(0,par-a.roundTime)*cfg.timeBonusPerSecond*a.multiplier);
    const ghostBonus=a.ghost?Math.round((cfg.ghostBase+Math.max(0,state.floor-1)*cfg.ghostPerRound)*a.multiplier):0;
    a.score+=timeBonus+ghostBonus;a.settled=true;
    if(a.ghost)a.ghostRounds++;
    a.summary={floor:state.floor,roundTime:a.roundTime,par,timeBonus,ghost:a.ghost,ghostBonus,
      score:a.score,chips:a.roundChips,maxCombo:a.maxCombo,multiplier:a.multiplier,lateChipScore:0};
    emit(state,'round-settled',a.summary);
    return a.summary;
  }

  function claimChip(state,id,actor){
    if(!state.arcade)return false;
    const chip=currentLevel(state).chips&&currentLevel(state).chips.find(c=>c.id===id);
    if(!chip||state.chips[id])return false;
    const aiActor=actor&&typeof actor==='object'&&actor.kind==='ai';
    state.chips[id]=aiActor?'ai':true;
    const type=chip.type||'score';
    let resource='';
    if(!aiActor){
      state.arcade.chips++;state.arcade.roundChips++;
      if(type==='emp'){
        if(state.emp.charges<C.emp.charges){state.emp.charges=Math.min(C.emp.charges,state.emp.charges+C.chips.empAmount);resource='emp';}
        else{addScoreRaw(state,C.chips.empOverflowScore);resource='overflow';}
      }else if(type==='haste'){
        state.player.haste=Math.max(state.player.haste||0,C.chips.hasteSeconds);resource='haste';
      }
    }else{
      for(const g of state.guards){
        if(g.id===actor.guardId){g.haste=C.hunt.aiHasteSeconds;g.speedBoost=C.hunt.aiSpeedMultiplier;break;}
      }
    }
    const points=aiActor?0:addScore(state,'chip',chip,'数据芯片');
    emit(state,'chip-collected',{id,chipType:type,x:chip.x,y:chip.y,points,actor:aiActor?'ai':'player',resource});
    return true;
  }
  function addScoreRaw(state,amount){
    if(!state.arcade||state.arcade.gameOver||(state.arcade.settled&&!(state.infinite&&state.powerOff))||state.status!=='playing')return 0;
    const points=Math.max(0,Math.round(amount));
    state.arcade.score+=points;
    // 结算后 EMP 芯片满仓转成的额外分数，同样计入“结算后芯片”明细。
    if(state.arcade.settled&&state.infinite&&state.powerOff)state.arcade.lateChipScore=(state.arcade.lateChipScore||0)+points;
    return amount;
  }
  function collectChip(state,id){
    if(state.status!=='playing'||dist(state.player,currentLevel(state).chips.find(c=>c.id===id))>C.interaction.range)return false;
    return claimChip(state,id,'player');
  }

  function guardRuntime(g,elapsed){
    return {...g,prevX:g.x,prevY:g.y,route:g.route.map(p=>({x:p[0],y:p[1]})),waypoint:1,angle:g.angle||0,
      mode:g.activateAt!=null&&elapsed<g.activateAt?'offline':'patrol',dormant:false,alert:0,stun:0,attackCooldown:0,
      lastSeen:null,sawEnterHide:false,investigate:null,investigateTime:0,investigatePath:null,pathDoorKey:null};
  }
  function freshNoise(){return {pulses:[],channelId:null,elapsed:0,nextPulse:C.stabilizer.firstPulse,serial:0};}
  function freshCover(){return {status:null,id:null,sightedAt:0,lastSeen:null,toast:'',toastUntil:0,taunt:'',tauntUntil:0,tauntGuard:null};}

  function createState(options){
    options=options||{};
    const level=options.level||L;
    const world=options.world||null;
    const sector=Number.isFinite(options.sector)?Math.max(0,Math.floor(options.sector)):(level.sector||0);
    const order=sequenceOrderForLevel(level);
    const arcade=createArcade(options);arcade.multiplier=comboMultiplier(arcade.combo);
    const elapsed=options.time||0;
    const tutorial=level.tutorial?{duration:level.tutorial.duration||C.tutorial.durationSeconds,
      hintAt:Number.isFinite(level.tutorial.hintAt)?level.tutorial.hintAt:C.tutorial.hintAt,
      demoGuardId:level.tutorial.demoGuardId||null,demoBlindUntil:Number.isFinite(level.tutorial.demoBlindSeconds)?level.tutorial.demoBlindSeconds:C.tutorial.demoBlindSeconds,
      hintShown:elapsed>=(Number.isFinite(level.tutorial.hintAt)?level.tutorial.hintAt:C.tutorial.hintAt)}:null;
    const p=options.player||level.spawn;
    return {
      status:'playing', time:options.time||0, runTime:options.runTime||0, deaths:options.deaths||0, empUsed:options.empUsed||0,
      infinite:!!world, world, sector, depth:sector+1, floor:sector+1,
      deepestFloor:Math.max(options.deepestFloor||0,sector+1,1),
      seed:options.seed||level.seed||'run-1', runSeed:options.runSeed||options.seed||'run-1',
      level,tutorial,
      access:false, terminals:{a:false,b:false}, stabilizers:{c:false}, chips:{}, powerOff:false, won:false,
      arcade,
      sequence:order?{order,index:0,completed:{a:false,b:false,c:false},activeId:null}:null,
      noise:freshNoise(),
      pathing:{key:null,grid:null,cols:0,rows:0,gridTop:0,rebuilds:0,searches:0},
      rectCache:{key:null,rects:null},
      phase:1, checkpoint:'entry', alert:0, detection:0, alertGrace:0, alertSpikes:0, lastSeer:null, failInfo:null,
      interaction:{id:null,progress:0,held:false}, lockReason:'',
      emp:{charges:Number.isFinite(options.empCharges)?options.empCharges:C.emp.charges,cooldown:0,lock:0,flash:0},
      player:{x:p.x,y:p.y,prevX:p.x,prevY:p.y,vx:0,vy:0,angle:-Math.PI/2,health:Number.isFinite(options.health)?clamp(options.health,1,3):3,
        hitCooldown:0,hidden:false,visible:false,coverState:null,
        haste:Number.isFinite(options.haste)?clamp(options.haste,0,C.chips.hasteSeconds):0},
      cover:freshCover(),
      guards:level.guards.map(g=>guardRuntime(g,elapsed)),
      pods:level.pods.map(p=>({...p})), particles:[], powerOffAt:null, events:[]
    };
  }

  function applySectorRuntime(state,level,options){
    options=options||{};
    state.level=level;
    state.sector=Number.isFinite(level.sector)?level.sector:state.sector;
    state.depth=state.sector+1;state.floor=state.depth;state.seed=level.seed;
    state.access=false;state.terminals={a:false,b:false};state.stabilizers={c:false};state.chips={};
    state.powerOff=false;state.won=false;state.phase=1;state.powerOffAt=null;
    const order=sequenceOrderForLevel(level);
    state.sequence=order?{order,index:0,completed:{a:false,b:false,c:false},activeId:null}:null;
    state.tutorial=level.tutorial?{duration:level.tutorial.duration||C.tutorial.durationSeconds,
      hintAt:Number.isFinite(level.tutorial.hintAt)?level.tutorial.hintAt:C.tutorial.hintAt,
      demoGuardId:level.tutorial.demoGuardId||null,
      demoBlindUntil:Number.isFinite(level.tutorial.demoBlindSeconds)?level.tutorial.demoBlindSeconds:C.tutorial.demoBlindSeconds,
      hintShown:state.time>=(Number.isFinite(level.tutorial.hintAt)?level.tutorial.hintAt:C.tutorial.hintAt)}:null;
    state.checkpoint=options.checkpoint||'entry';
    state.alert=0;state.detection=0;state.alertGrace=0;state.alertSpikes=0;state.lastSeer=null;state.failInfo=null;
    state.interaction={id:null,progress:0,held:false};state.lockReason='';
    state.noise=freshNoise();state.cover=freshCover();
    state.emp.lock=0;state.emp.flash=0;
    state.guards=level.guards.map(g=>guardRuntime(g,state.time));
    state.rectCache={key:null,rects:null};
    state.pathing={key:null,grid:null,cols:0,rows:0,gridTop:0,rebuilds:0,searches:0};
    state.deepestFloor=Math.max(state.deepestFloor||1,state.depth);
    if(!options.keepPlayer){
      const p=state.player,cp=level.checkpoints.find(c=>c.id===state.checkpoint)||level.spawn;
      p.x=cp.x;p.y=cp.y;p.prevX=p.x;p.prevY=p.y;p.vx=0;p.vy=0;
    }
    if(state.world)state.world.setFocus(state.sector);
  }

  function advanceSector(state){
    if(!state.world)return false;
    const next=(state.sector|0)+1;
    const level=state.world.sectorLevel(next);
    applySectorRuntime(state,level,{keepPlayer:true});
    const p=state.player;
    p.prevX=p.x;p.prevY=p.y;p.hidden=false;p.visible=false;p.coverState=null;
    if(state.arcade){
      state.arcade.roundTime=0;state.arcade.roundChips=0;state.arcade.summary=null;
      state.arcade.settled=false;state.arcade.lateChipScore=0;
    }
    emit(state,'sector-enter',{sector:next,depth:next+1});
    return true;
  }

  function resetPlayerAtCheckpoint(state){
    const cp=currentLevel(state).checkpoints.find(c=>c.id===state.checkpoint)||currentLevel(state).checkpoints[0];
    const p=state.player;
    p.x=cp.x; p.y=cp.y; p.prevX=p.x;p.prevY=p.y;p.vx=0;p.vy=0;p.health=3;p.hitCooldown=1.2;p.hidden=false;p.visible=false;p.coverState=null;
    state.alert=0;state.detection=0;state.alertGrace=0;state.alertSpikes=0;state.lastSeer=null;state.failInfo=null;
    state.interaction={id:null,progress:0,held:false};state.lockReason='';
    syncSequenceIndex(state);
    if(state.sequence)state.sequence.activeId=null;
    state.noise=freshNoise();
    state.cover=freshCover();
    state.emp={charges:state.emp.charges,cooldown:0,lock:0,flash:0};
    state.guards=currentLevel(state).guards.map(g=>guardRuntime(g,state.time));
    state.rectCache={key:null,rects:null};
    state.pathing={key:null,grid:null,cols:0,rows:0,gridTop:0,rebuilds:0,searches:0};
  }

  function start(options){ return createState(options); }
  function pause(state){ if(state.status==='playing')state.status='paused'; }
  function resume(state){ if(state.status==='paused')state.status='playing'; }

  function retry(state){
    if(state.status!=='failed'||(state.arcade&&state.arcade.gameOver))return false;
    if(state.arcade){state.arcade.ghost=false;state.arcade.seen=true;state.arcade.combo=0;state.arcade.multiplier=1;}
    resetPlayerAtCheckpoint(state); state.status='playing'; return true;
  }

  function restart(){ return createState(); }

  function arcadeScoreCeiling(floor,includeCurrentBonus){
    const cfg=C.arcade,prior=Math.max(0,floor-1);
    const actionBase=cfg.base.access+3*cfg.base.node+2*cfg.base.chip+cfg.base.power;
    const sumPar=prior*cfg.parSeconds+cfg.parPerRound*prior*(prior-1)/2;
    const sumGhost=prior*cfg.ghostBase+cfg.ghostPerRound*prior*(prior-1)/2;
    let ceiling=(prior+1)*actionBase*cfg.maxMultiplier+
      (sumPar*cfg.timeBonusPerSecond+sumGhost)*cfg.maxMultiplier;
    if(includeCurrentBonus){
      const par=cfg.parSeconds+prior*cfg.parPerRound;
      const ghost=cfg.ghostBase+prior*cfg.ghostPerRound;
      ceiling+=(par*cfg.timeBonusPerSecond+ghost)*cfg.maxMultiplier;
    }
    // 每段另一枚芯片可能为 EMP；满 EMP 时每次合法拾取有固定溢出奖励。
    const empOverflowAllowance=floor*C.chips.empOverflowScore;
    return Math.ceil(ceiling)+floor+empOverflowAllowance;
  }

  function validArcadeBounds(data){
    const a=data.arcade;
    if(!a||typeof a!=='object')return false;
    const depth=Math.max(1,Number.isInteger(data.depth)?data.depth:(Number.isInteger(data.sector)?data.sector+1:1));
    if(!Number.isSafeInteger(depth)||depth>1000000)return false;
    const numericFields=['score','combo','maxCombo','chips','roundChips','ghostRounds','totalTime','roundTime','lateChipScore'];
    if(numericFields.some(key=>key==='lateChipScore'?(a[key]!=null&&(!Number.isFinite(a[key])||a[key]<0)):(!Number.isFinite(a[key])||a[key]<0)))return false;
    const integerFields=['score','combo','maxCombo','chips','roundChips','ghostRounds'];
    if(integerFields.some(key=>!Number.isInteger(a[key])))return false;
    const booleanFields=['ghost','seen','hit','settled','gameOver'];
    if(booleanFields.some(key=>typeof a[key]!=='boolean'))return false;
    if(a.bestAtStart!=null&&(typeof a.bestAtStart!=='object'||
      !['score','round','combo'].every(key=>Number.isFinite(a.bestAtStart[key])&&a.bestAtStart[key]>=0)))return false;
    if(a.roundChips>2||a.chips>depth*2)return false;
    if(a.maxCombo>depth*7||a.combo>a.maxCombo)return false;
    if(a.ghostRounds>depth-1)return false;
    if(a.totalTime>1800*depth+10)return false;
    if(a.score>arcadeScoreCeiling(depth,true))return false;
    if(a.ghost===true&&(a.seen===true||a.hit===true))return false;
    if(a.ghost===false&&a.seen===false&&a.hit===false)return false;
    return true;
  }

  // v6：同一张无限地图上的位置 + 当前深度目标状态；旧分段存档一律判为不兼容。
  function restoreProgress(data,level,world){
    if(!data||data.version!==6||typeof data.seed!=='string')return null;
    if(!level||!world)return null;
    const sector=Number.isInteger(data.sector)&&data.sector>=0&&data.sector<=1000000?data.sector:null;
    if(sector==null||level.sector!==sector)return null;
    if(typeof data.signature!=='string'||world.signature(sector)!==data.signature)return null;
    if(typeof data.access!=='boolean'||typeof data.powerOff!=='boolean')return null;
    const a=data.terminals&&data.terminals.a,b=data.terminals&&data.terminals.b,c=!!(data.stabilizers&&data.stabilizers.c);
    if(typeof a!=='boolean'||typeof b!=='boolean')return null;
    if(!data.access&&(a||b||c))return null;
    const order=sequenceOrderForLevel(level);
    if(!!order!==!!(data.sequence&&Array.isArray(data.sequence.order)))return null;
    if(!order&&c)return null;
    if(order){
      if(JSON.stringify(data.sequence.order)!==JSON.stringify(order))return null;
      const completed=data.sequence.completed||{};
      let pending=false;
      for(const id of order){
        const done=id==='c'?c:!!(id==='a'?a:b);
        if(done&&pending)return null;
        if(!done)pending=true;
        if(!!completed[id]!==done)return null;
      }
    }
    const validCheckpoints=new Set(level.checkpoints.map(cp=>cp.id));
    if(!validCheckpoints.has(data.checkpoint))return null;
    if(data.checkpoint==='access'&&!data.access)return null;
    if(data.checkpoint==='terminal-a'&&!a)return null;
    if(data.checkpoint==='terminal-b'&&!b)return null;
    if(data.checkpoint==='stabilizer-c'&&!c)return null;
    const allDone=order?order.every(id=>id==='c'?c:!!(id==='a'?a:b)):!!(a&&b);
    if(data.powerOff&&(!data.access||!allDone))return null;
    if(!data.arcade||!validArcadeBounds(data))return null;
    if(!!data.arcade.settled!==!!data.powerOff)return null;
    if(Number.isInteger(data.deepest)&&(data.deepest<sector+1||data.deepest>1000000))return null;
    const time=Number.isFinite(data.time)?Math.max(0,data.time):0;
    const runTime=Number.isFinite(data.runTime)?Math.max(time,data.runTime):time;
    const s=createState({level,world,sector,seed:data.seed,runSeed:data.seed,time,runTime,
      deaths:data.deaths,empUsed:data.empUsed,empCharges:data.empCharges,arcade:data.arcade,haste:data.haste,
      health:data.health,deepestFloor:data.deepest});
    s.access=data.access;s.terminals={a,b};s.stabilizers={c:order?c:false};
    const chipIds=new Set((level.chips||[]).map(chip=>chip.id));
    s.chips={};
    if(data.chips&&typeof data.chips==='object'){
      for(const [id,taken] of Object.entries(data.chips)){
        if(!chipIds.has(id)||(taken!==true&&taken!=='ai'&&taken!=='player'))continue;
        s.chips[id]=taken===true?'player':taken;
      }
    }
    const savedChipCount=Object.values(s.chips).filter(value=>value!=='ai').length;
    if(s.arcade.roundChips!==savedChipCount)return null;
    if(s.arcade.chips<savedChipCount)return null;
    if(s.arcade.combo>s.arcade.maxCombo||s.arcade.gameOver)return null;
    s.phase=allDone?3:data.access?2:1;
    s.checkpoint=data.checkpoint;
    s.time=Math.min(time,30*60);s.runTime=Math.min(runTime,3600*24);
    s.arcade.roundTime=Math.min(s.arcade.roundTime,30*60);
    s.arcade.lateChipScore=Math.min(Number.isFinite(s.arcade.lateChipScore)?s.arcade.lateChipScore:0,1000000);
    s.arcade.summary=null;
    s.deaths=Number.isFinite(data.deaths)?Math.max(0,Math.floor(data.deaths)):0;
    s.empUsed=Number.isFinite(data.empUsed)?Math.max(0,Math.floor(data.empUsed)):0;
    s.emp.charges=Number.isFinite(data.empCharges)?clamp(Math.floor(data.empCharges),0,C.emp.charges):C.emp.charges;
    s.emp.cooldown=Number.isFinite(data.empCooldown)?clamp(data.empCooldown,0,C.emp.cooldown):0;
    syncSequenceIndex(s);
    s.powerOff=!!data.powerOff;
    if(s.powerOff){
      s.phase=3;
      for(const pod of s.pods)pod.open=true;
      for(const g of s.guards){g.mode='offline';g.stun=9999;}
    }
    const px=data.player&&data.player.x,py=data.player&&data.player.y;
    if(!Number.isFinite(px)||!Number.isFinite(py))return null;
    const y0=level.gate?level.gate.y0:0;
    if(py<y0-160||py>y0+C.stream.sectorHeight+80)return null;
    if(!walkableAt(s,px,py))return null;
    if(!s.powerOff&&level.gate&&py>level.gate.y-4)return null;
    s.player.x=px;s.player.y=py;s.player.prevX=px;s.player.prevY=py;
    s.player.hitCooldown=1.5;
    s.deepestFloor=Math.max(s.deepestFloor||1,Number.isInteger(data.deepest)?data.deepest:sector+1);
    s.events.length=0;
    if(s.world)s.world.setFocus(s.sector);
    return s;
  }

  function interactionNodes(state){
    const nodes=currentLevel(state).terminals.map(t=>({...t}));
    if(state.sequence){
      for(const c of currentLevel(state).stabilizers||[])nodes.push({...c});
    }
    return nodes;
  }

  function nodeDone(state,id){
    if(id==='c')return !!state.stabilizers.c;
    if(id==='a'||id==='b')return !!state.terminals[id];
    return false;
  }

  function currentObjective(state){
    const terminals=currentLevel(state).terminals;
    if(!state.access)return {id:'access',...terminals[0],stage:1,title:'前往安检接入点',detail:'站定后自动接入，离开范围将重新计时'};
    if(state.powerOff){
      const gate=currentLevel(state).gate;
      const gateY=gate?(gate.door?gate.door.y+gate.door.h/2:gate.exitY):0;
      return {id:'descend',x:gate?gate.centerX:600,y:gateY,stage:3,
        title:'向下深入',detail:'AI 核心闸门已开启，继续向南；每深入一层，都在瓦解设施的防线'};
    }
    if(!allSequenceDone(state)){
      let id;
      if(state.sequence)id=state.sequence.order[state.sequence.index];
      else id=!state.terminals.a?'a':'b';
      const target=interactionNodes(state).find(t=>t.id===id)||terminals[1];
      if(state.sequence){
        const number=state.sequence.index+1;
        const title=id==='c'?`${number}/3 · 稳压节点 C`:`${number}/3 · 终端 ${id.toUpperCase()}`;
        const action=id==='c'?'稳压':'破解';
        return {id,...target,stage:2,title,detail:`按 1→2→3 顺序站定${action} · 当前 ${id.toUpperCase()} · 噪声会吸引守卫`};
      }
      return {id,...target,stage:2,title:`启动终端 ${id.toUpperCase()}`,detail:'站定自动破解，两个终端可按任意顺序激活'};
    }
    return {id:'power',...terminals[3],stage:3,title:'关闭区域电源',detail:'进入核心并站定，自动断电；移动或离开将重置'};
  }

  function nearbyInteraction(state){
    const p=state.player;
    const candidates=interactionNodes(state);
    let nearest=null,best=Infinity;
    for(const t of candidates){
      if(t.kind==='access'&&state.access)continue;
      if(t.kind==='terminal'&&state.terminals[t.id])continue;
      if(t.kind==='stabilizer'&&state.stabilizers.c)continue;
      if(t.kind==='power'&&state.powerOff)continue;
      const d=dist(p,t);
      if(d<=C.interaction.range&&d<best){nearest=t;best=d;}
    }
    if(!nearest)return null;
    const lock=nodeLock(state,nearest);
    return {...nearest,locked:lock.locked,reason:lock.reason,distance:best};
  }

  // 统一锁定判定：交互提示、目标高亮与点位标签都读这里，避免各处自己判断。
  function nodeLock(state,node){
    if(!node)return {locked:false,reason:''};
    if((node.kind==='terminal'||node.kind==='stabilizer')&&!state.access){
      return {locked:true,reason:'请先完成安检接入'};
    }
    if(state.sequence&&(node.kind==='terminal'||node.kind==='stabilizer')){
      const expected=state.sequence.index>=0&&state.sequence.index<state.sequence.order.length?state.sequence.order[state.sequence.index]:null;
      if(expected&&node.id!==expected){
        return {locked:true,reason:`顺序锁定：请先前往节点 ${String(expected).toUpperCase()}（${state.sequence.index+1}/3）`};
      }
    }
    if(node.kind==='power'&&!allSequenceDone(state)){
      const next=state.sequence?(state.sequence.index>=0&&state.sequence.index<state.sequence.order.length?state.sequence.order[state.sequence.index]:null):(!state.terminals.a?'a':'b');
      if(!next)return {locked:false,reason:''};
      return {locked:true,reason:state.sequence?`主电源室锁定：请先完成节点 ${String(next).toUpperCase()}（${state.sequence.index+1}/3）`:`主电源室锁定：还需终端 ${!state.terminals.a?'A ':''}${!state.terminals.b?'B':''}`.trim()};
    }
    return {locked:false,reason:''};
  }

  function emit(state,type,data){ const event={type,time:state.time,...data}; state.events.push(event); return event; }

  function fail(state,reason,data){
    if(state.status!=='playing')return false;
    state.status='failed';state.deaths++;state.alert=100;
    state.failInfo={reason,cause:'unknown',...(data||{}),floor:state.floor,health:state.player.health,
      x:state.player.x,y:state.player.y,playerAngle:state.player.angle,at:state.time,
      lastSeer:state.lastSeer?{...state.lastSeer}:null};
    if(state.arcade){state.arcade.gameOver=true;state.arcade.summary={reason,score:state.arcade.score,floor:state.floor};}
    state.interaction.held=false;
    emit(state,'failed',Object.assign({reason},data||{}));
    return true;
  }

  // 警戒满不再直接结束整局：扣血、回落警戒、强制暴露最后位置并短暂锁定 EMP。
  function softAlert(state){
    if(state.status!=='playing')return false;
    const cfg=C.alertSoft,p=state.player;
    const escalated=state.alertSpikes>0;
    const cost=escalated?cfg.secondHealthCost:cfg.firstHealthCost;
    const seer=state.lastSeer;
    const guard=seer&&seer.id?state.guards.find(g=>g.id===seer.id)||null:null;
    state.alertSpikes++;
    state.alert=cfg.resetMin+Math.random()*Math.max(0,cfg.resetMax-cfg.resetMin);
    state.alertGrace=cfg.graceSeconds;
    p.health=Math.max(0,p.health-cost);
    p.hitCooldown=Math.max(p.hitCooldown,cfg.invulnSeconds);
    state.emp.lock=Math.max(state.emp.lock||0,cfg.empLockSeconds);
    if(p.hidden){
      const cover=state.cover||(state.cover={});
      cover.status='exposed';cover.sightedAt=state.time;cover.lastSeen={x:p.x,y:p.y};
    }
    // 强制暴露：附近仍在线的守卫获知玩家最后位置，向该点搜索。
    for(const g of state.guards){
      if(g.mode==='offline'||g.stun>0)continue;
      if(dist(g,p)>cfg.exposeRadius)continue;
      if(g.mode!=='chase')g.mode='search';
      g.lastSeen={x:p.x,y:p.y};
      g.investigate={x:p.x,y:p.y};
      g.investigateTime=Math.max(g.investigateTime||0,cfg.exposeSearchSeconds);
      g.searchTime=Math.max(g.searchTime||0,cfg.exposeSearchSeconds);
      g.alert=Math.max(g.alert||0,75);
      g.investigatePath=null;g.investigateRepath=0;g.pathDoorKey=null;
    }
    emit(state,'alert-spike',{cost,escalated,health:p.health,guardId:seer?seer.id:null,
      guardX:guard?guard.x:null,guardY:guard?guard.y:null,guardAngle:guard?guard.angle:null});
    emit(state,'hit',{health:p.health,taunt:'',source:'alert'});
    if(p.health<=0){
      fail(state,escalated?'连续暴露，守卫完成了合围':'警戒满格，守卫完成了包围',
        {cause:'alert',guardId:seer?seer.id:null,guardX:guard?guard.x:null,guardY:guard?guard.y:null,guardAngle:guard?guard.angle:null});
    }
    return true;
  }

  function canonicalInteraction(state,target){
    if(!target)return null;
    return interactionNodes(state).find(t=>t.id===target.id&&t.kind===target.kind)||null;
  }

  function completeInteraction(state,target){
    if(state.status!=='playing')return false;
    target=canonicalInteraction(state,target);
    if(!target)return false;
    if(target.kind==='access'){
      if(state.access)return false;
      state.access=true;state.phase=2;state.checkpoint='access';
      addScore(state,'access',target,'安检接入');
      emit(state,'access-complete',{});
    }else if(target.kind==='terminal'||target.kind==='stabilizer'){
      if(!state.access)return false;
      if(target.kind==='stabilizer'){
        if(state.stabilizers.c)return false;
      }else if(state.terminals[target.id])return false;
      if(state.sequence&&state.sequence.order[state.sequence.index]!==target.id)return false;
      if(target.kind==='stabilizer'){
        state.stabilizers.c=true;state.checkpoint='stabilizer-c';
      }else{
        state.terminals[target.id]=true;
        state.checkpoint=target.id==='a'?'terminal-a':'terminal-b';
      }
      syncSequenceIndex(state);
      if(allSequenceDone(state))state.phase=3;
      addScore(state,'node',target,`节点 ${target.id.toUpperCase()}`);
      if(target.kind==='stabilizer')emit(state,'stabilizer-complete',{id:'c'});
      else emit(state,'terminal-complete',{id:target.id});
      emit(state,'sequence-node',{id:target.id,index:state.sequence?state.sequence.index:null,complete:allSequenceDone(state)});
    }else if(target.kind==='power'){
      if(state.powerOff||!state.access||!allSequenceDone(state))return false;
      state.powerOff=true;state.won=false;state.phase=3;state.powerOffAt=state.time;
      state.alert=0;
      for(const pod of state.pods)pod.open=true;
      for(const g of state.guards){g.mode='offline';g.stun=9999;}
      addScore(state,'power',target,'区域断电');
      settleRound(state);
      emit(state,'power-off',{});
      emit(state,'sector-cleared',{sector:state.sector,depth:state.depth,time:state.time});
    }else{
      return false;
    }
    return true;
  }

  function useEmp(state){
    if(state.status!=='playing')return {ok:false,reason:'当前无法使用'};
    if(state.emp.lock>0)return {ok:false,reason:`EMP 过载锁定 ${state.emp.lock.toFixed(1)} 秒`};
    if(state.emp.cooldown>0)return {ok:false,reason:'EMP 冷却中'};
    if(state.emp.charges<=0)return {ok:false,reason:'EMP 次数已用完'};
    state.emp.charges--;state.emp.cooldown=C.emp.cooldown;state.emp.flash=.55;state.empUsed++;
    resetNoise(state);
    let hit=0;
    for(const g of state.guards){
      if(dist(g,state.player)<=C.emp.radius){g.stun=C.emp.duration;g.mode='stunned';g.lastSeen=null;g.investigate=null;g.investigateTime=0;g.investigatePath=null;g.pathDoorKey=null;hit++;}
    }
    state.alert=Math.max(0,state.alert-22);
    emit(state,'emp',{hit});
    return {ok:true,hit};
  }

  function pathForGuard(state,g,x,y){
    return findPathFrom(state,g.x,g.y,x,y,C.guard.radius);
  }
  function guardDoorKey(state){return doorCacheKey(state,C.guard.radius);}

  function emitNoise(state,node,strong){
    if(state.status!=='playing'||state.powerOff)return false;
    const cfg=C.stabilizer;
    state.noise.serial++;
    state.noise.pulses.push({id:state.noise.serial,x:node.x,y:node.y,born:state.time,ttl:strong?1.15:.8,radius:cfg.noiseRadius*(strong?1.2:1),strong:!!strong});
    if(state.noise.pulses.length>8)state.noise.pulses.shift();
    let attracted=0;
    const candidates=state.guards.filter(g=>g.mode!=='offline'&&g.stun<=0&&g.mode!=='chase'&&!g.sawEnterHide&&
      (g.mode==='patrol'||g.mode==='search')&&!canSee(state,g)&&dist(g,node)<=cfg.noiseRadius*(strong?1.2:1))
      .sort((a,b)=>dist(a,node)-dist(b,node));
    // 不按人数截断候选；不可达结果有缓存，实际全图网格只在门状态变化时重建。
    // 已在调查同一声源的守卫仅刷新时间，不会重复 A*。
    for(const g of candidates){
      // 同一声源的重复脉冲只刷新调查时间，不重复全图 A*；路径由 moveGuard 跟随。
      const sameTarget=g.investigate&&g.investigate.x===node.x&&g.investigate.y===node.y&&g.investigatePath;
      const blockedKey=`${node.x},${node.y}:${doorCacheKey(state)}`;
      if(!sameTarget&&g.failedNoiseKey===blockedKey&&state.time-(g.failedNoiseAt||-99)<2.5)continue;
      let heardPath=sameTarget?g.investigatePath:pathForGuard(state,g,node.x,node.y);
      if(!heardPath){g.failedNoiseKey=blockedKey;g.failedNoiseAt=state.time;continue;}
      g.failedNoiseKey=null;
      g.mode='search';g.lastSeen=null;g.investigate={x:node.x,y:node.y};
      if(!sameTarget){g.investigatePath=heardPath.slice(1);g.pathDoorKey=guardDoorKey(state);}
      g.investigateTime=cfg.investigateTime;g.searchTime=cfg.investigateTime+1.5;g.alert=Math.max(g.alert,42);
      attracted++;
      emit(state,'guard-investigate',{guard:g.id,x:node.x,y:node.y});
    }
    emit(state,'stabilizer-noise',{x:node.x,y:node.y,strong:!!strong,attracted});
    return true;
  }

  function updateNoiseClock(state,dt,active,node){
    const noise=state.noise;
    noise.pulses=noise.pulses.filter(p=>state.time-p.born<p.ttl);
    if(!active||!node){noise.channelId=null;noise.elapsed=0;noise.nextPulse=C.stabilizer.firstPulse;return;}
    if(noise.channelId!==node.id){noise.channelId=node.id;noise.elapsed=0;noise.nextPulse=C.stabilizer.firstPulse;}
    noise.elapsed+=dt;
    let count=0;
    while(noise.elapsed>=noise.nextPulse&&count<3){
      emitNoise(state,node,false);
      noise.nextPulse+=C.stabilizer.pulseInterval;count++;
    }
  }

  function nearestRouteWaypoint(g){
    let best=0,bestDistance=Infinity;
    g.route.forEach((p,i)=>{const d=(p.x-g.x)**2+(p.y-g.y)**2;if(d<bestDistance){bestDistance=d;best=i;}});
    return (best+1)%g.route.length;
  }

  function moveGuard(state,g,dt,blockers){
    if(g.stun>0){g.stun=Math.max(0,g.stun-dt);if(g.stun===0&&g.mode==='stunned')g.mode='patrol';return;}
    const player=state.player;
    // 到达最后目击点不等于原地停手：若目标仍在近身范围且没有墙体遮挡，
    // 保持追捕并完成抓捕；目标远离后仍按搜索/脱战流程处理。
    if(g.investigateTime>0){
      g.investigateTime=Math.max(0,g.investigateTime-dt);
      if(g.investigateTime===0){
        g.investigate=null;g.investigatePath=null;g.pathDoorKey=null;
        if(g.mode==='search'&&!g.lastSeen){g.mode='patrol';g.alert=0;g.waypoint=nearestRouteWaypoint(g);}
      }
    }
    const nearLastSeen=!!g.lastSeen&&dist(g,g.lastSeen)<28;
    const closeDistance=dist(g,player);
    const canReachPlayer=closeDistance<=C.guard.catchDistance-2&&!lineBlocked(state,g.x,g.y,player.x,player.y);
    const closeGrab=(g.mode==='chase'||g.mode==='search')&&(nearLastSeen||g.sawEnterHide)&&
      closeDistance<C.guard.catchDistance+4&&!lineBlocked(state,g.x,g.y,player.x,player.y);
    if(closeGrab){
      g.mode='chase';g.alert=100;g.lastSeen={x:player.x,y:player.y};g.searchTime=2.5;
      // 攻击冷却中或尚差几像素时继续贴近，不能在攻击范围外停成木桩。
      if(canReachPlayer)return;
    }
    let target=null,speed=g.speed*(g.haste>0?C.hunt.aiSpeedMultiplier:1);
    if(!Array.isArray(g.route)||!g.route.length)g.route=[{x:g.x,y:g.y}];
    const advanced=state.floor>=C.hunt.pathingFloor;
    if(g.haste>0){g.haste=Math.max(0,g.haste-dt);if(g.haste===0)g.speedBoost=1;}
    if(g.contestTarget&&state.floor>=C.hunt.contestFloor&&g.mode!=='chase'&&g.mode!=='stunned'){
      const chip=currentLevel(state).chips.find(c=>c.id===g.contestTarget&&!state.chips[c.id]);
      if(!chip){g.contestTarget=null;g.contestPath=null;}
      else{
        g.contestRepath=(g.contestRepath||0)-dt;
        if(!g.contestPath||!g.contestPath.length||g.contestRepath<=0){
          g.contestPath=pathForGuard(state,g,chip.x,chip.y);g.contestRepath=C.hunt.contestRepathSeconds;
        }
        if(dist(g,chip)<C.interaction.range&&!lineBlocked(state,g.x,g.y,chip.x,chip.y,C.guard.radius)){
          claimChip(state,chip.id,{kind:'ai',guardId:g.id});g.contestTarget=null;g.contestPath=null;
        }
        else if(g.contestPath&&g.contestPath.length){
          while(g.contestPath.length&&dist(g,g.contestPath[0])<20)g.contestPath.shift();
          target=g.contestPath[0]||chip;
        }
      }
    }
    if(!Number.isInteger(g.waypoint)||g.waypoint<0||g.waypoint>=g.route.length)g.waypoint=0;
    if(g.mode==='search'){
      g.searchTime=Math.max(0,(g.searchTime||0)-dt);
      if(g.searchTime<=0&&!(g.investigate&&g.investigateTime>0)){
        g.mode='patrol';g.lastSeen=null;g.investigate=null;g.investigateTime=0;g.investigatePath=null;g.pathDoorKey=null;g.alert=0;
        g.waypoint=nearestRouteWaypoint(g);
        target=g.route[g.waypoint];
      }
    }
    if(g.mode==='search'&&g.investigate){
      const doorKey=guardDoorKey(state),failedKey=`${g.investigate.x},${g.investigate.y}:${doorKey}`;
      g.investigateRepath=(g.investigateRepath||0)-dt;
      if(g.pathDoorKey!==doorKey||g.investigateRepath<=0){
        const refreshed=pathForGuard(state,g,g.investigate.x,g.investigate.y);
        g.investigateRepath=C.hunt.repathSeconds;
        if(refreshed){g.investigatePath=refreshed.slice(1);g.pathDoorKey=doorKey;g.failedInvestigateKey=null;}
        else{g.failedInvestigateKey=failedKey;g.pathDoorKey=doorKey;}
      }
    }
    if((g.mode==='chase'||g.mode==='search')&&g.lastSeen){
      target=g.lastSeen;speed=(g.mode==='chase'?C.guard.chaseSpeed:C.guard.speed)*(g.haste>0?C.hunt.aiSpeedMultiplier:1);
      const chaseBlocked=advanced&&lineBlocked(state,g.x,g.y,target.x,target.y,C.guard.radius);
      if(advanced&&(chaseBlocked||(g.chasePath&&g.chasePath.length))){
        g.chaseRepath=(g.chaseRepath||0)-dt;
        const chaseKey=`${target.x},${target.y}:${guardDoorKey(state)}`;
        if(chaseBlocked&&(g.chaseRepath<=0||g.pathDoorKey!==guardDoorKey(state))){
          g.chasePath=pathForGuard(state,g,target.x,target.y);g.chaseRepath=C.hunt.repathSeconds;g.pathDoorKey=guardDoorKey(state);
          g.failedChaseKey=g.chasePath?null:chaseKey;
        }
        if(g.chasePath&&g.chasePath.length){
          while(g.chasePath.length&&dist(g,g.chasePath[0])<30)g.chasePath.shift();
          target=g.chasePath[0]||target;
        }
      }else g.chasePath=null;
    }
    else if(g.mode==='search'&&g.investigate){
      if(g.investigatePath&&g.investigatePath.length){
        while(g.investigatePath.length&&dist(g,g.investigatePath[0])<20)g.investigatePath.shift();
        target=g.investigatePath[0]||g.investigate;
      }else target=g.investigate;
      // 沿 A* 路径点移动，不能在路径尚未走完时被声源的直线方向重新拉向隔墙。
      if(g.investigatePath&&g.investigatePath.length){
        const pdx=target.x-g.x,pdy=target.y-g.y,pd=Math.hypot(pdx,pdy);
        const pathAngle=Math.atan2(pdy,pdx);
        if(pd>1){const pathDiff=Math.atan2(Math.sin(pathAngle-g.angle),Math.cos(pathAngle-g.angle));g.angle+=clamp(pathDiff,-C.guard.turnRate*dt,C.guard.turnRate*dt);}
        const moved=moveBody(g,Math.cos(pathAngle)*speed*dt,Math.sin(pathAngle)*speed*dt,C.guard.radius,blockers);
        if(Math.abs(moved.x)+Math.abs(moved.y)<.01){g.investigatePath.shift();}
        return;
      }
    }
    else if(g.contestTarget&&g.contestPath&&g.contestPath.length){target=g.contestPath[0];}
    else if(g.mode==='search'&&g.lastSeen){target=g.lastSeen;}
    else {target=g.route[g.waypoint];}
    if(!target)return;
    const dx=target.x-g.x,dy=target.y-g.y,d=Math.hypot(dx,dy);
    if(d<30&&g.chasePath&&g.chasePath.length){
      g.chasePath.shift();g.stuckTime=0;
      if(g.chasePath.length){g.chaseRepath=Math.max(0,g.chaseRepath||0);return;}
    }
    if(d<16){
      if(g.mode==='chase'){g.mode='search';g.searchTime=2.5;g.waypoint=nearestRouteWaypoint(g);}
      else if(g.mode==='search'&&g.investigate){
        if(g.investigatePath&&g.investigatePath.length)g.investigatePath.shift();
        else{g.investigate=null;g.investigatePath=null;g.pathDoorKey=null;g.lastSeen=null;g.searchTime=Math.min(g.searchTime||0,1.2);}
      }
      else if(g.mode==='search'){g.lastSeen=null;g.waypoint=nearestRouteWaypoint(g);}
      else if(g.mode==='patrol')g.waypoint=(g.waypoint+1)%g.route.length;
      return;
    }
    const desired=Math.atan2(dy,dx);
    let diff=Math.atan2(Math.sin(desired-g.angle),Math.cos(desired-g.angle));
    g.angle+=clamp(diff,-C.guard.turnRate*dt,C.guard.turnRate*dt);
    const beforeX=g.x,beforeY=g.y;
    const moved=moveBody(g,Math.cos(desired)*speed*dt,Math.sin(desired)*speed*dt,C.guard.radius,blockers);
    if(g.contestTarget&&g.contestPath&&g.contestPath.length&&Math.hypot(moved.x,moved.y)<.01)g.contestPath.shift();
    const traveled=Math.hypot(g.x-beforeX,g.y-beforeY);
    if(advanced){
      g.stuckTime=traveled<C.hunt.stuckDistance*dt?(g.stuckTime||0)+dt:0;
      if(g.stuckTime>=C.hunt.stuckSeconds){
        g.stuckTime=0;g.chaseRepath=0;g.contestRepath=0;
        if(g.chasePath)g.chasePath.shift();
        if(g.contestPath)g.contestPath.shift();
        const side=(g.id.charCodeAt(1)||1)%2?1:-1;
        const escape=nearestWalkable(state,g.x+side*46,g.y+24,C.guard.radius);
        if(escape){
          const dx=escape.x-g.x,dy=escape.y-g.y,d=Math.hypot(dx,dy);
          if(d>1){const nudge=Math.min(20,d);moveBody(g,dx/d*nudge,dy/d*nudge,C.guard.radius,blockers);}
        }
        emit(state,'guard-unstuck',{guard:g.id,x:g.x,y:g.y});
      }
    }
    if(Math.abs(moved.x)+Math.abs(moved.y)<.01&&g.mode==='patrol')g.waypoint=(g.waypoint+1)%g.route.length;
  }

  function step(state,input,dt){
    input=input||{};
    const events=[];
    if(state.status!=='playing')return events;
    dt=Math.min(dt||C.step,.1);
    state.time+=dt;
    state.runTime=(state.runTime||0)+dt;
    if(state.arcade){state.arcade.roundTime+=dt;state.arcade.totalTime+=dt;}
    state.emp.cooldown=Math.max(0,state.emp.cooldown-dt);
    state.emp.flash=Math.max(0,state.emp.flash-dt);
    state.emp.lock=Math.max(0,(state.emp.lock||0)-dt);
    state.alertGrace=Math.max(0,(state.alertGrace||0)-dt);
    state.player.hitCooldown=Math.max(0,state.player.hitCooldown-dt);
    state.player.haste=Math.max(0,(state.player.haste||0)-dt);
    // 首层教学守卫只在前 N 秒出场，到时自动上线。
    for(const g of state.guards){
      if(g.mode!=='offline'||!Number.isFinite(g.activateAt))continue;
      if(state.time>=g.activateAt&&!state.powerOff){g.mode='patrol';g.stun=0;g.alert=0;}
    }
    if(state.tutorial&&!state.tutorial.done&&state.time>=state.tutorial.duration){
      state.tutorial.done=true;
      emit(state,'tutorial-complete',{duration:state.tutorial.duration});
    }

    const p=state.player;
    p.prevX=p.x;p.prevY=p.y;
    const cover=state.cover||(state.cover={status:null,id:null,sightedAt:0,lastSeen:null,toast:'',toastUntil:0,taunt:'',tauntUntil:0,tauntGuard:null});
    const wasHidden=!!p.hidden, wasVisible=!!p.visible;
    let ix=clamp(input.x||0,-1,1),iy=clamp(input.y||0,-1,1);
    const il=Math.hypot(ix,iy);if(il>1){ix/=il;iy/=il;}
    const moving=il>.08;
    const speed=C.player.speed*(p.haste>0?C.chips.hasteMultiplier:1);
    const targetVx=moving?ix*speed:0,targetVy=moving?iy*speed:0;
    const responsiveness=1-Math.exp(-C.player.accel*dt);
    p.vx+=(targetVx-p.vx)*responsiveness;p.vy+=(targetVy-p.vy)*responsiveness;
    if(!moving&&Math.hypot(p.vx,p.vy)<2){p.vx=0;p.vy=0;}
    const blockers=rects(state);
    const moved=moveBody(p,p.vx*dt,p.vy*dt,C.player.radius,blockers,movementBounds(state));
    if(Math.abs(moved.x)<Math.abs(p.vx*dt)*.25)p.vx=0;
    if(Math.abs(moved.y)<Math.abs(p.vy*dt)*.25)p.vy=0;
    if(moving)p.angle=Math.atan2(iy,ix);
    const hide=pointInHide(state);
    p.hidden=!!hide;
    if(!p.hidden){
      cover.status=null;cover.id=null;cover.lastSeen=null;
      for(const g of state.guards)g.sawEnterHide=false;
    }else{
      if(!wasHidden){
        cover.id=hide.id;cover.lastSeen=wasVisible?{x:p.x,y:p.y}:null;
        for(const g of state.guards)g.sawEnterHide=wasVisible&&g.mode==='chase';
        const alreadyHunting=state.guards.some(g=>g.mode==='chase'||g.mode==='search');
        if(wasVisible){
          cover.status='exposed';cover.sightedAt=state.time;
          cover.toast='你被盯着进入掩体了！守卫仍记得你的位置';cover.toastUntil=state.time+2.4;
          emit(state,'cover-exposed',{id:hide.id});
        }else if(alreadyHunting){
          cover.status='search';cover.sightedAt=0;
          cover.toast='已进入掩体 · 守卫正在搜索最后位置';cover.toastUntil=state.time+1.8;
          emit(state,'cover-search',{id:hide.id});
        }else{
          cover.status='safe';cover.sightedAt=0;
          cover.toast='隐蔽生效 · 保持静止，守卫会丢失目标';cover.toastUntil=state.time+1.8;
          emit(state,'cover-safe',{id:hide.id});
        }
      }else if(cover.id!==hide.id){
        cover.id=hide.id;cover.status=wasVisible?'exposed':'safe';cover.lastSeen=null;
      }
    }

    let visible=false,nearestThreat=Infinity,hitThisStep=false;
    const previousInteractionId=state.interaction.id;
    if(state.floor>=C.hunt.contestFloor){
      const chips=(currentLevel(state).chips||[]).filter(c=>!state.chips[c.id]);
      const current=state.guards.find(g=>g.contestTarget);
      if(!current||!chips.some(c=>c.id===current.contestTarget)||current.mode!=='patrol'||current.stun>0||current.lastSeen){
        for(const g of state.guards){
          if(g.mode!=='patrol'||g.stun>0||g.lastSeen||!chips.some(c=>c.id===g.contestTarget)){
            g.contestTarget=null;g.contestPath=null;
          }
        }
        const hunter=state.guards.find(g=>g.mode==='patrol'&&g.stun<=0&&!g.dormant&&!g.lastSeen&&!g.contestTarget&&
          chips.some(c=>dist(g,c)<=C.guard.vision*1.6));
        if(hunter&&chips.length){hunter.contestTarget=chips[0].id;hunter.contestPath=null;hunter.contestRepath=0;emit(state,'hunter-contest',{guard:hunter.id,chip:chips[0].id});}
      }
    }
    for(const g of state.guards){
      if(g.mode==='offline')continue;
      // 远处守卫休眠：不更新 AI、不做视线和寻路；玩家靠近到唤醒半径内再恢复巡逻。
      const sleepDistance=g.mode==='chase'?C.stream.guardSleepDistance*1.25:C.stream.guardSleepDistance;
      const wakeDistance=g.mode==='chase'?C.stream.guardWakeDistance*1.25:C.stream.guardWakeDistance;
      const guardDistance=dist(g,p);
      if(g.stun<=0&&guardDistance>(g.dormant?wakeDistance:sleepDistance)){
        if(!g.dormant){
          g.dormant=true;g.lastSeen=null;g.investigate=null;g.investigatePath=null;g.chasePath=null;g.alert=0;
          if(g.mode==='chase'||g.mode==='search')g.mode='patrol';
          g.waypoint=nearestRouteWaypoint(g);
        }
        g.prevX=g.x;g.prevY=g.y;
        continue;
      }
      g.dormant=false;
      g.prevX=g.x;g.prevY=g.y;
      g.attackCooldown=Math.max(0,g.attackCooldown-dt);
      const sees=canSee(state,g);
      if(sees){
        markSeen(state);
        visible=true;g.mode='chase';g.lastSeen={x:p.x,y:p.y};g.alert=100;g.investigate=null;g.investigateTime=0;g.investigatePath=null;g.pathDoorKey=null;
        state.lastSeer={id:g.id,x:g.x,y:g.y,angle:g.angle,at:state.time};
        if(p.hidden){cover.status='exposed';cover.sightedAt=state.time;cover.lastSeen={x:p.x,y:p.y};g.sawEnterHide=true;}
        nearestThreat=Math.min(nearestThreat,dist(g,p));
      }else if(g.mode==='chase'){
        g.alert=Math.max(0,g.alert-35*dt);
        // 保留 lastSeen 前往最后目击点；到达或搜索计时结束后再清理。
        if(g.alert===0){g.mode='search';g.searchTime=2.5;}
      }
      moveGuard(state,g,dt,blockers);
      const gd=dist(g,p);
      const nearLastSeen=!!g.lastSeen&&dist(g,g.lastSeen)<28;
      const grabEligible=g.mode==='chase'||(g.mode==='search'&&(nearLastSeen||g.sawEnterHide));
      if(grabEligible&&gd<C.guard.catchDistance&&g.attackCooldown<=0&&p.hitCooldown<=0&&!lineBlocked(state,g.x,g.y,p.x,p.y)){
        g.attackCooldown=1.05;p.hitCooldown=1;p.health--;hitThisStep=true;markHit(state);
        state.interaction.progress=0;
        let taunt='';
        if(g.sawEnterHide||p.hidden){
          taunt=COVER_TAUNTS[state.deaths%COVER_TAUNTS.length];
          const finalHit=p.health<=0;
          if(finalHit||state.time>=(cover.tauntUntil||0)){
            cover.taunt=taunt;cover.tauntUntil=state.time+3.2;cover.tauntGuard=g.id;
            emit(state,'guard-taunt',{guard:g.id,text:taunt,finalHit});
          }
        }
        emit(state,'hit',{health:p.health,taunt});
        if(p.health<=0)fail(state,'守卫抓住了你',{taunt,cause:'grab',guardId:g.id,guardX:g.x,guardY:g.y,guardAngle:g.angle});
      }
    }
    p.visible=visible;
    if(p.hidden){
      const exposed=visible||state.guards.some(g=>g.mode==='chase'&&g.sawEnterHide);
      const hunting=state.guards.some(g=>g.mode==='chase'||g.mode==='search');
      if(!visible)cover.status=exposed?'exposed':hunting?'search':'safe';
      p.coverState=cover.status;
    }else{
      p.coverState=null;
    }
    if(visible&&!(state.alertGrace>0))state.alert=Math.min(100,state.alert+C.guard.alertGain*dt);
    else state.alert=Math.max(0,state.alert-C.guard.alertDecay*(p.hidden?2.5:1)*dt);
    if(state.alert>=100&&state.status==='playing')softAlert(state);
    if(state.tutorial&&!state.tutorial.hintShown&&state.time>=state.tutorial.hintAt){
      state.tutorial.hintShown=true;
      emit(state,'tutorial-hint',{at:state.time,duration:state.tutorial.duration});
    }

    // 无限画布：断电后继续向南穿过闸门，不换画布，直接在同一坐标轴上推进深度。
    if(state.world&&state.powerOff&&state.level.gate&&p.y>=state.level.gate.exitY){
      advanceSector(state);
      events.push(...state.events.splice(0));
      return events;
    }
    if(state.status!=='playing'){events.push(...state.events.splice(0));return events;}

    const nearby=nearbyInteraction(state);
    state.lockReason=nearby&&nearby.locked?nearby.reason:'';
    for(const chip of currentLevel(state).chips||[]){
      if(!state.chips[chip.id]&&dist(p,chip)<=C.interaction.range)collectChip(state,chip.id);
    }
    // 所有任务目标均为自动读条：不依赖按住，角色必须停止输入且实际速度足够低。
    const actualSpeed=Math.hypot(p.vx,p.vy);
    const interactionMoving=moving||actualSpeed>8;
    const held=!!nearby&&!nearby.locked&&!interactionMoving&&state.alert<=72&&!hitThisStep&&state.status==='playing';
    if(hitThisStep&&previousInteractionId){state.interaction.id=previousInteractionId;state.interaction.progress=0;}
    state.interaction.held=held;
    let completedNode=null;
    if(!held){
      state.interaction.id=nearby&&!nearby.locked?nearby.id:null;
      state.interaction.progress=0;
    }else{
      if(state.interaction.id!==nearby.id){state.interaction.id=nearby.id;state.interaction.progress=0;}
      state.interaction.progress+=dt/(nearby.duration||C.interaction[nearby.kind]||2.2);
      if(state.interaction.progress>=1){
        state.interaction.progress=1;
        if(nearby.kind==='stabilizer'||(state.sequence&&nearby.kind==='terminal'))completedNode={...nearby};
        completeInteraction(state,nearby);
        state.interaction.progress=0;state.interaction.id=null;
      }
    }
    const stabilizing=held&&nearby&&state.interaction.progress>0&&
      (nearby.kind==='stabilizer'||(!!state.sequence&&nearby.kind==='terminal'));
    if(state.sequence&&state.sequence.activeId!==(stabilizing?nearby.id:null))state.sequence.activeId=stabilizing?nearby.id:null;
    if(completedNode)emitNoise(state,completedNode,true);
    updateNoiseClock(state,dt,stabilizing,nearby);
    events.push(...state.events.splice(0));
    return events;
  }

  function walkableAt(state,x,y,r){
    r=r||C.player.radius;
    const b=movementBounds(state);
    const minY=b?b.minY:-40,maxY=b?b.maxY:Infinity;
    if(x-r<38||x+r>1162||y-r<minY||y+r>maxY)return false;
    return !blockingRectsAt(state,y,C.stream.collisionWindow).some(w=>circleHits(x,y,r,w));
  }

  function nearestWalkable(state,x,y,radius){
    if(walkableAt(state,x,y,radius))return {x,y};
    for(let searchRadius=20;searchRadius<=180;searchRadius+=20){
      for(let a=0;a<Math.PI*2;a+=Math.PI/8){
        const nx=x+Math.cos(a)*searchRadius,ny=y+Math.sin(a)*searchRadius;
        if(walkableAt(state,nx,ny,radius))return {x:nx,y:ny};
      }
    }
    return null;
  }

  // 寻路只覆盖玩家附近窗口：网格随玩家分位重建，远处目标先夹到窗口边缘，下一步再续算。
  function findPathFrom(state,sx,sy,tx,ty,radius){
    radius=radius||C.player.radius;
    const cell=C.stream.pathCell||34;
    const half=(C.stream.pathWindowHeight||1900)/2;
    const quant=C.stream.pathQuantize||500;
    const anchorY=state.player?state.player.y:sy;
    const anchor=Math.round(anchorY/quant)*quant;
    const gridTop=anchor-half;
    const cols=Math.ceil(C.world.w/cell);
    const rows=Math.ceil((half*2)/cell);
    const key=`${gridTop}|${state.sector|0}|${state.powerOff?1:0}`;
    let pathing=state.pathing;
    if(!pathing)pathing=state.pathing={key:null,grid:null,cols:0,rows:0,gridTop:0,rebuilds:0,searches:0};
    if(pathing.key!==key||pathing.cols!==cols||pathing.rows!==rows){
      const list=blockingRectsAt(state,anchor,half+cell);
      const grid=new Uint8Array(cols*rows);
      // 玩家与守卫共用一张保守网格，避免因 1px 半径差在同一缓存上出现顺序依赖。
      const gridRadius=Math.max(radius,C.guard.radius);
      for(let gy=0;gy<rows;gy++){
        const cy=gridTop+gy*cell+cell/2;
        for(let gx=0;gx<cols;gx++){
          const cx=gx*cell+cell/2;
          let blocked=cx-gridRadius<38||cx+gridRadius>1162||cy-gridRadius<-40;
          if(!blocked)blocked=list.some(w=>circleHits(cx,cy,gridRadius,w));
          grid[gy*cols+gx]=blocked?1:0;
        }
      }
      pathing.key=key;pathing.grid=grid;pathing.cols=cols;pathing.rows=rows;pathing.gridTop=gridTop;pathing.rebuilds++;
    }
    pathing.searches++;
    const gridTopNow=pathing.gridTop,colsNow=pathing.cols,rowsNow=pathing.rows,blocked=pathing.grid;
    const minY=gridTopNow+cell*0.5,maxY=gridTopNow+rowsNow*cell-cell*0.5;
    const clampX=v=>Math.max(54,Math.min(1146,v)),clampY=v=>Math.max(minY,Math.min(maxY,v));
    const inside=(x,y)=>x>=38+radius&&x<=1162-radius&&y>=minY&&y<=maxY;
    function openCellNear(cx,cy){
      if(cx<0||cy<0||cx>=colsNow||cy>=rowsNow)return null;
      if(!blocked[cy*colsNow+cx])return {x:cx,y:cy};
      for(let search=1;search<=5;search++){
        let best=null,bestDistance=Infinity;
        for(let oy=-search;oy<=search;oy++)for(let ox=-search;ox<=search;ox++){
          if(Math.max(Math.abs(ox),Math.abs(oy))!==search)continue;
          const nx=cx+ox,ny=cy+oy;
          if(nx<0||ny<0||nx>=colsNow||ny>=rowsNow||blocked[ny*colsNow+nx])continue;
          const d=ox*ox+oy*oy;if(d<bestDistance){bestDistance=d;best={x:nx,y:ny};}
        }
        if(best)return best;
      }
      return null;
    }
    const startPoint=inside(sx,sy)?{x:sx,y:sy}:{x:clampX(sx),y:clampY(sy)};
    const goalPoint=inside(tx,ty)?{x:tx,y:ty}:{x:clampX(tx),y:clampY(ty)};
    const startCell=openCellNear(Math.floor(startPoint.x/cell),Math.floor((startPoint.y-gridTopNow)/cell));
    const goalCell=openCellNear(Math.floor(goalPoint.x/cell),Math.floor((goalPoint.y-gridTopNow)/cell));
    if(!startCell||!goalCell)return null;
    const startIdx=startCell.y*colsNow+startCell.x,goalIdx=goalCell.y*colsNow+goalCell.x;
    const total=colsNow*rowsNow;
    const gScore=new Float32Array(total),fScore=new Float32Array(total),closed=new Uint8Array(total),came=new Int32Array(total);
    gScore.fill(Infinity);fScore.fill(Infinity);came.fill(-1);
    const open=[startIdx];gScore[startIdx]=0;fScore[startIdx]=Math.hypot(goalCell.x-startCell.x,goalCell.y-startCell.y);
    const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    let found=-1;
    while(open.length){
      let bi=0;for(let i=1;i<open.length;i++)if(fScore[open[i]]<fScore[open[bi]])bi=i;
      const cur=open.splice(bi,1)[0];
      if(cur===goalIdx){found=cur;break;}
      if(closed[cur])continue;closed[cur]=1;
      const cx=cur%colsNow,cy=(cur/colsNow)|0;
      for(const [dx,dy] of dirs){
        const nx=cx+dx,ny=cy+dy;
        if(nx<0||ny<0||nx>=colsNow||ny>=rowsNow)continue;
        const ni=ny*colsNow+nx;
        if(blocked[ni])continue;
        if(dx&&dy&&(blocked[cy*colsNow+nx]||blocked[ny*colsNow+cx]))continue;
        const step=dx&&dy?1.414:1,ng=gScore[cur]+step;
        if(ng>=gScore[ni])continue;
        gScore[ni]=ng;came[ni]=cur;
        fScore[ni]=ng+Math.hypot(goalCell.x-nx,goalCell.y-ny);
        open.push(ni);
      }
    }
    if(found<0)return null;
    const indexes=[];let cursor=found;
    while(cursor!==-1){indexes.push(cursor);if(cursor===startIdx)break;cursor=came[cursor];}
    if(indexes[indexes.length-1]!==startIdx)return null;
    indexes.reverse();
    const points=indexes.map(index=>{
      const x=(index%colsNow)*cell+cell/2,y=gridTopNow+((index/colsNow)|0)*cell+cell/2;
      return {x,y};
    });
    points.push(goalPoint);
    return points;
  }

  function findPath(state,tx,ty,radius){
    return findPathFrom(state,state.player.x,state.player.y,tx,ty,radius);
  }

  return {createState,start,pause,resume,retry,restart,restoreProgress,step,useEmp,currentObjective,nearbyInteraction,nodeLock,
    rects,moveBody,moveGuard,lineBlocked,rayRectDistance,visionDistance,visionRays,canSee,pointInHide,walkableAt,nearestWalkable,findPath,findPathFrom,
    completeInteraction,fail,softAlert,advanceSector,applySectorRuntime,sequenceOrderForLevel,
    dist,C,L,syncSequenceIndex,emitNoise,collectChip,claimChip,comboMultiplier,settleRound,addScore,markSeen,markHit,moveGuard};
});
