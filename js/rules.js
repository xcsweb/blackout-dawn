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
  function rects(state){
    const level=currentLevel(state);
    const continuous=!!state.continuous;
    const out=level.walls.filter(w=>{
      if(w.id===level.doors.a)return !state.access;
      if(w.id===level.doors.b)return !allSequenceDone(state);
      if(continuous&&w.id==='south-rail')return !state.powerOff;
      if(continuous&&w.id==='outer-bottom')return false;
      if(continuous&&state.floor>1&&(w.id==='outer-top'||w.id==='north-airlock'))return false;
      return true;
    });
    if(continuous){
      out.push({id:'bottom-left',x:20,y:3036,w:450,h:44,kind:'wall'});
      out.push({id:'bottom-right',x:730,y:3036,w:450,h:44,kind:'wall'});
      out.push({id:'shaft-left-south',x:470,y:3036,w:30,h:250,kind:'wall'});
      out.push({id:'shaft-right-south',x:700,y:3036,w:30,h:250,kind:'wall'});
      if(state.floor>1){
        for(const [id,y,h] of [['outer-top',20,44],['north-airlock',160,44]]){
          out.push({id:`${id}-left`,x:20,y,w:450,h,kind:'wall'});
          out.push({id:`${id}-right`,x:730,y,w:450,h,kind:'wall'});
        }
        out.push({id:'shaft-left-north',x:470,y:-280,w:30,h:324,kind:'wall'});
        out.push({id:'shaft-right-north',x:700,y:-280,w:30,h:324,kind:'wall'});
      }
    }
    return out;
  }
  function movementBounds(state){
    if(!state.continuous)return null;
    return {minX:38,maxX:1162,minY:-260,maxY:3280};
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

  function doorCacheKey(state,radius){return `${!!state.access}:${allSequenceDone(state)}:${!!state.powerOff}:${state.continuous?1:0}:${Math.round((radius||C.player.radius)*10)}`;}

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
    const lateChip=kind==='chip'&&state.continuous&&state.powerOff;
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
    if(!state.arcade||state.arcade.gameOver||(state.arcade.settled&&!(state.continuous&&state.powerOff))||state.status!=='playing')return 0;
    const points=Math.max(0,Math.round(amount));
    state.arcade.score+=points;
    // 结算后 EMP 芯片满仓转成的额外分数，同样计入“结算后芯片”明细。
    if(state.arcade.settled&&state.continuous&&state.powerOff)state.arcade.lateChipScore=(state.arcade.lateChipScore||0)+points;
    return amount;
  }
  function collectChip(state,id){
    if(state.status!=='playing'||dist(state.player,currentLevel(state).chips.find(c=>c.id===id))>C.interaction.range)return false;
    return claimChip(state,id,'player');
  }

  function createState(options){
    options=options||{};
    const level=options.level||L;
    const order=options.legacySequence?null:sequenceOrderForLevel(level);
    const arcade=createArcade(options);arcade.multiplier=comboMultiplier(arcade.combo);
    const elapsed=options.time||0;
    const tutorial=level.tutorial?{duration:level.tutorial.duration||C.tutorial.durationSeconds,
      hintAt:Number.isFinite(level.tutorial.hintAt)?level.tutorial.hintAt:C.tutorial.hintAt,
      demoGuardId:level.tutorial.demoGuardId||null,demoBlindUntil:Number.isFinite(level.tutorial.demoBlindSeconds)?level.tutorial.demoBlindSeconds:C.tutorial.demoBlindSeconds,
      hintShown:elapsed>=(Number.isFinite(level.tutorial.hintAt)?level.tutorial.hintAt:C.tutorial.hintAt)}:null;
    return {
      status:'playing', time:options.time||0, runTime:options.runTime||0, deaths:options.deaths||0, empUsed:options.empUsed||0,
      continuous:!!options.continuous, segmentEnteredAt:options.time||0,
      floor:options.floor||level.floor||1, deepestFloor:Math.max(options.floor||level.floor||1,options.deepestFloor||1),
      seed:options.seed||level.seed||'fixed-1', runSeed:options.runSeed||options.seed||'run-1',
      level,tutorial,
      access:false, terminals:{a:false,b:false}, stabilizers:{c:false}, chips:{}, powerOff:false, won:false,
      arcade,
      sequence:order?{order,index:0,completed:{a:false,b:false,c:false},activeId:null}:null,
      noise:{pulses:[],channelId:null,elapsed:0,nextPulse:C.stabilizer.firstPulse,serial:0},
      pathing:{doorKey:'',grid:null,cols:0,rows:0,rebuilds:0,searches:0},
      phase:1, checkpoint:'entry', alert:0, detection:0, alertGrace:0, alertSpikes:0, lastSeer:null, failInfo:null,
      interaction:{id:null,progress:0,held:false}, lockReason:'',
      emp:{charges:Number.isFinite(options.empCharges)?options.empCharges:C.emp.charges,cooldown:0,lock:0,flash:0},
      player:{x:level.spawn.x,y:level.spawn.y,prevX:level.spawn.x,prevY:level.spawn.y,vx:0,vy:0,angle:-Math.PI/2,health:3,hitCooldown:0,hidden:false,visible:false,coverState:null,
        haste:Number.isFinite(options.haste)?clamp(options.haste,0,C.chips.hasteSeconds):0},
      cover:{status:null,id:null,sightedAt:0,lastSeen:null,toast:'',toastUntil:0,taunt:'',tauntUntil:0,tauntGuard:null},
      guards:level.guards.map(g=>({...g,prevX:g.x,prevY:g.y,route:g.route.map(p=>({x:p[0],y:p[1]})),waypoint:1,angle:g.angle||0,
        mode:g.activateAt!=null&&elapsed<g.activateAt?'offline':'patrol',alert:0,stun:0,attackCooldown:0,lastSeen:null,sawEnterHide:false,investigate:null,investigateTime:0,investigatePath:null,pathDoorKey:null})),
      pods:level.pods.map(p=>({...p})), particles:[], powerOffAt:null, events:[]
    };
  }

  function resetPlayerAtCheckpoint(state){
    const cp=currentLevel(state).checkpoints.find(c=>c.id===state.checkpoint)||currentLevel(state).checkpoints[0];
    const p=state.player;
    p.x=cp.x; p.y=cp.y; p.prevX=p.x;p.prevY=p.y;p.vx=0;p.vy=0;p.health=3;p.hitCooldown=1.2;p.hidden=false;p.visible=false;p.coverState=null;
    state.alert=0;state.detection=0;state.alertGrace=0;state.alertSpikes=0;state.lastSeer=null;state.failInfo=null;
    state.interaction={id:null,progress:0,held:false};state.lockReason='';
    syncSequenceIndex(state);
    if(state.sequence)state.sequence.activeId=null;
    resetNoise(state);
    state.cover={status:null,id:null,sightedAt:0,lastSeen:null,toast:'',toastUntil:0,taunt:'',tauntUntil:0,tauntGuard:null};
    state.emp={charges:state.emp.charges,cooldown:0,lock:0,flash:0};
    state.guards=currentLevel(state).guards.map(g=>({...g,prevX:g.x,prevY:g.y,route:g.route.map(q=>({x:q[0],y:q[1]})),waypoint:1,
      mode:g.activateAt!=null&&state.time<g.activateAt?'offline':'patrol',alert:0,stun:0,attackCooldown:0,lastSeen:null,sawEnterHide:false,investigate:null,investigateTime:0,investigatePath:null,pathDoorKey:null}));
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
    const a=data.arcade,floor=Math.max(1,data.floor||1);
    if(!Number.isSafeInteger(floor)||floor>1000000)return false;
    const numericFields=['score','combo','maxCombo','chips','roundChips','ghostRounds','totalTime','roundTime'];
    if(numericFields.some(key=>!Number.isFinite(a[key])||a[key]<0))return false;
    const integerFields=['score','combo','maxCombo','chips','roundChips','ghostRounds'];
    if(integerFields.some(key=>!Number.isInteger(a[key])))return false;
    const booleanFields=['ghost','seen','hit','settled','gameOver'];
    if(booleanFields.some(key=>typeof a[key]!=='boolean'))return false;
    if(a.bestAtStart!=null&&(typeof a.bestAtStart!=='object'||
      !['score','round','combo'].every(key=>Number.isFinite(a.bestAtStart[key])&&a.bestAtStart[key]>=0)))return false;
    const completed=!!data.completed;
    // 返回已完成浅段时，floor 是当前段；最高到达深度才约束整局累计。
    const progressFloor=data.version>=5&&data.continuous===true
      ? Math.max(floor,Number.isInteger(data.deepestFloor)?data.deepestFloor:floor):floor;
    if(a.roundChips>2||a.chips>progressFloor*2)return false;
    if(a.maxCombo>progressFloor*7||a.combo>a.maxCombo)return false;
    if(a.ghostRounds>progressFloor-(completed?0:1))return false;
    if(!Number.isFinite(a.totalTime)||a.totalTime<0||a.totalTime>1800*progressFloor+10)return false;
    if(a.score>arcadeScoreCeiling(progressFloor,completed))return false;
    return true;
  }

  function restoreProgress(data,level){
    if(!data||![1,2,3,4,5].includes(data.version)||typeof data.access!=='boolean')return null;
    const a=data.terminals&&data.terminals.a,b=data.terminals&&data.terminals.b;
    if(typeof a!=='boolean'||typeof b!=='boolean')return null;
    if(!data.access&&(a||b))return null;
    const levelHasSequence=!!sequenceOrderForLevel(level||L);
    const legacy=data.version>=4?!levelHasSequence:(data.version<3||data.mechanics==='legacy');
    const continuous=data.version>=5&&data.continuous===true;
    const continuousPowerOff=continuous&&(data.powerOff===true||data.completed===true);
    const floorForSave=Math.max(1,Math.floor(data.floor||1));
    if(continuous&&data.deepestFloor!=null&&
      (!Number.isInteger(data.deepestFloor)||data.deepestFloor<floorForSave||data.deepestFloor>1000000))return null;
    const order=!legacy&&sequenceOrderForLevel(level||L);
    const c=!!(data.stabilizers&&data.stabilizers.c);
    const validCheckpoints=new Set(['entry','access','terminal-a','terminal-b','stabilizer-c']);
    if(!validCheckpoints.has(data.checkpoint))return null;
    if(data.checkpoint==='access'&&!data.access)return null;
    if(data.checkpoint==='terminal-a'&&!a)return null;
    if(data.checkpoint==='terminal-b'&&!b)return null;
    if(data.checkpoint==='stabilizer-c'&&(!order||!c))return null;
    if((a||b||c)&&!data.access)return null;
    if(!legacy&&!order&&c)return null;
    if(data.version>=2&&level){
      if(data.floor&&level.floor!==data.floor)return null;
      if(data.seed&&level.seed&&data.seed!==level.seed)return null;
    }
    const time=Number.isFinite(data.time)?Math.max(0,data.time):0;
    const runTime=Number.isFinite(data.runTime)?Math.max(0,data.runTime):time;
    const s=createState({level:level||L,floor:data.floor||1,deepestFloor:data.deepestFloor,seed:data.seed,runSeed:data.runSeed,legacySequence:legacy,
      time:data.time,runTime:data.runTime,deaths:data.deaths,empUsed:data.empUsed,empCharges:data.empCharges,arcade:data.arcade,
      continuous,haste:data.haste});
    s.access=data.access;s.terminals={a,b};s.stabilizers={c:order?c:false};
    const chipIds=new Set((level&&level.chips||[]).map(c=>c.id));
    s.chips={};
    if(data.chips&&typeof data.chips==='object')for(const [id,taken] of Object.entries(data.chips))if(chipIds.has(id)&&(taken===true||taken==='ai'||taken==='player'))s.chips[id]=taken===true?'player':taken;
    const savedChipCount=Object.values(s.chips).filter(value=>value!=='ai').length;
    if(data.version>=4){
      if(!data.arcade||typeof data.arcade!=='object'||!validArcadeBounds(data))return null;
      if(!continuous&&data.completed&&!data.arcade.settled)return null;
      if(!continuous&&!data.completed&&data.arcade.settled)return null;
      if(continuous&&data.completed&&data.powerOff===false)return null;
      if(continuous&&data.powerOff===true&&data.completed!==true)return null;
      if(continuous&&data.segmentSettled===true&&!continuousPowerOff)return null;
      if(continuous&&!continuousPowerOff&&data.arcade.settled===true)return null;
      if(continuous&&continuousPowerOff&&data.arcade.settled!==true)return null;
      if(data.arcade.ghost===true&&(data.arcade.seen===true||data.arcade.hit===true))return null;
      if(s.arcade.roundChips!==savedChipCount)return null;
      if(s.arcade.combo>s.arcade.maxCombo)return null;
      if(s.arcade.gameOver)return null;
      if(s.arcade.seen||s.arcade.hit){if(s.arcade.ghost)return null;}
      else if(!s.arcade.ghost)return null;
      if(s.arcade.chips<savedChipCount)return null;
    }else{
      // 旧存档没有可靠的街机累计/无痕证据，只保留当前轮已验证的芯片计数。
      s.arcade.score=0;s.arcade.combo=0;s.arcade.multiplier=1;s.arcade.maxCombo=0;
      s.arcade.chips=savedChipCount;s.arcade.roundChips=savedChipCount;
      s.arcade.ghost=false;s.arcade.seen=true;s.arcade.hit=false;
      s.arcade.roundTime=0;s.arcade.ghostRounds=0;s.arcade.totalTime=runTime;
    }
    if(s.sequence){
      const savedOrder=data.sequence&&data.sequence.order;
      if(savedOrder&&JSON.stringify(savedOrder)!==JSON.stringify(s.sequence.order))return null;
      let seenPending=false;
      for(const id of s.sequence.order){
        const done=id==='c'?c:!!data.terminals[id];
        if(done&&seenPending)return null;
        if(!done)seenPending=true;
        // 保存的顺序必须与实际完成集合一致，不能用索引跳过任何节点。
        if(data.sequence&&data.sequence.completed&&!!data.sequence.completed[id]!==done)return null;
      }
    }
    const allDone=allSequenceDone(s);
    if(data.completed&&!allDone)return null;
    if(continuous&&continuousPowerOff&&(!data.access||!allDone))return null;
    if(continuous&&continuousPowerOff&&!['terminal-a','terminal-b','stabilizer-c'].includes(data.checkpoint))return null;
    s.phase=allDone?3:data.access?2:1;
    s.checkpoint=data.checkpoint;
    s.time=Math.min(time,30*60);s.runTime=Math.min(runTime,3600*24);
    s.arcade.roundTime=Math.min(s.arcade.roundTime,30*60);
    s.deaths=Number.isFinite(data.deaths)?Math.max(0,Math.floor(data.deaths)):0;
    s.empUsed=Number.isFinite(data.empUsed)?Math.max(0,Math.floor(data.empUsed)):0;
    s.emp.charges=Number.isFinite(data.empCharges)?clamp(Math.floor(data.empCharges),0,C.emp.charges):C.emp.charges;
    const savedEmpCooldown=data.version>=5&&Number.isFinite(data.empCooldown)?clamp(data.empCooldown,0,C.emp.cooldown):0;
    syncSequenceIndex(s);
    resetPlayerAtCheckpoint(s);
    s.emp.cooldown=savedEmpCooldown;
    if(data.completed||continuousPowerOff){
      s.powerOff=true;s.won=!continuous&&!!data.completed;s.status=continuous?'playing':'won';s.phase=3;
      for(const pod of s.pods)pod.open=true;
    }
    if(data.completed||data.powerOff||continuousPowerOff)for(const g of s.guards){g.mode='offline';g.stun=9999;}
    if(continuous){
      const px=data.player&&data.player.x,py=data.player&&data.player.y;
      if(!Number.isFinite(px)||!Number.isFinite(py)||!walkableAt(s,px,py))return null;
      // 主设施 y>=38；南段只允许中央连接井，北段仅第 2 段起可进入。
      const southShaft=py>3036&&py<=3280&&px>=500&&px<=700;
      const northShaft=s.floor>1&&py<38&&py>=-260&&px>=500&&px<=700;
      if(py>3036?!southShaft:(py<38?!northShaft:false))return null;
      if(py>2888&&!continuousPowerOff)return null;
      s.player.x=px;s.player.y=py;s.player.prevX=px;s.player.prevY=py;
    }
    s.segmentSettled=!!data.segmentSettled||(continuous&&continuousPowerOff&&data.arcade.settled===true);
    if(data.version>=4&&data.arcade)s.arcade.settled=data.arcade.settled===true;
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
    if(state.powerOff&&state.continuous)return {id:'exit',x:600,y:3120,stage:3,title:'进入南侧连接通道',detail:'继续向南，深入下一段设施；无需停留或点击'};
    if(!allSequenceDone(state)){
      let id;
      if(state.sequence)id=state.sequence.order[state.sequence.index];
      else id=!state.terminals.a?'a':'b';
      const target=interactionNodes(state).find(t=>t.id===id)||terminals[1];
      if(state.sequence){
        const number=state.sequence.index+1;
        const title=id==='c'?`${number}/3 · 稳压节点 C`:`${number}/3 · 终端 ${id.toUpperCase()}`;
        return {id,...target,stage:2,title,detail:`按 1→2→3 顺序站定稳压 · 当前 ${id.toUpperCase()} · 噪声会吸引守卫`};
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
    let locked=false,reason='';
    if((nearest.kind==='terminal'||nearest.kind==='stabilizer')&&!state.access){locked=true;reason='请先完成安检接入';}
    if(state.sequence&&(nearest.kind==='terminal'||nearest.kind==='stabilizer')){
      const expected=state.sequence.order[state.sequence.index];
      if(nearest.id!==expected){
        locked=true;
        reason=`顺序锁定：请先前往节点 ${String(expected).toUpperCase()}（${state.sequence.index+1}/3）`;
      }
    }
    if(nearest.kind==='power'&&!allSequenceDone(state)){
      locked=true;
      const next=state.sequence?state.sequence.order[state.sequence.index]:(!state.terminals.a?'a':'b');
      reason=state.sequence?`主电源室锁定：请先完成节点 ${String(next).toUpperCase()}（${state.sequence.index+1}/3）`:`主电源室锁定：还需终端 ${!state.terminals.a?'A ':''}${!state.terminals.b?'B':''}`.trim();
    }
    return {...nearest,locked,reason,distance:best};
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
      if(state.powerOff||state.won||!state.access||!allSequenceDone(state))return false;
      state.powerOff=true;state.won=!state.continuous;state.status=state.continuous?'playing':'won';state.phase=3;state.powerOffAt=state.time;
      state.alert=0;
      for(const pod of state.pods)pod.open=true;
      for(const g of state.guards){g.mode='offline';g.stun=9999;}
      addScore(state,'power',target,'区域断电');
      settleRound(state);
      state.status=state.continuous?'playing':'won';
      emit(state,'power-off',{});
      emit(state,'floor-complete',{floor:state.floor,time:state.time});
      if(!state.continuous)emit(state,'won',{time:state.time,floor:state.floor});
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
    const p=state.player,original={x:p.x,y:p.y};
    try{p.x=g.x;p.y=g.y;return findPath(state,x,y,C.guard.radius);}finally{p.x=original.x;p.y=original.y;}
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
    const moved=moveBody(p,p.vx*dt,p.vy*dt,C.player.radius,blockers,state.continuous?movementBounds(state):null);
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
        const hunter=state.guards.find(g=>g.mode==='patrol'&&g.stun<=0&&!g.lastSeen&&!g.contestTarget&&
          chips.some(c=>dist(g,c)<=C.guard.vision*1.6));
        if(hunter&&chips.length){hunter.contestTarget=chips[0].id;hunter.contestPath=null;hunter.contestRepath=0;emit(state,'hunter-contest',{guard:hunter.id,chip:chips[0].id});}
      }
    }
    for(const g of state.guards){
      if(g.mode==='offline')continue;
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

    if(state.continuous&&state.status==='playing'){
      if(state.powerOff&&p.y>=C.continuous.crossingY){emit(state,'segment-cross',{direction:'next',from:state.floor});state.status='transition';}
      else if(state.floor>1&&p.y<=C.continuous.returnY){emit(state,'segment-cross',{direction:'previous',from:state.floor});state.status='transition';}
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
    if((state.continuous?state.runTime:state.time)>30*60)fail(state,'行动超时',{cause:'timeout'});
    events.push(...state.events.splice(0));
    return events;
  }

  function walkableAt(state,x,y,r){
    r=r||C.player.radius;
    const b=movementBounds(state);
    const minY=b?b.minY:38,maxY=b?b.maxY:3062;
    return x-r>=38&&x+r<=1162&&y-r>=minY&&y+r<=maxY&&!rects(state).some(w=>circleHits(x,y,r,w));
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

  function findPath(state,tx,ty,radius){
    radius=radius||C.player.radius;
    const cell=34,cols=Math.ceil(C.world.w/cell),gridTop=state.continuous?-300:0;
    const rows=Math.ceil(((state.continuous?3300:C.world.h)-gridTop)/cell);
    const start=nearestWalkable(state,state.player.x,state.player.y,radius),goal=nearestWalkable(state,tx,ty,radius);
    if(!start||!goal)return null;
    const sx=clamp(Math.floor(start.x/cell),0,cols-1),sy=clamp(Math.floor((start.y-gridTop)/cell),0,rows-1);
    const gx=clamp(Math.floor(goal.x/cell),0,cols-1),gy=clamp(Math.floor((goal.y-gridTop)/cell),0,rows-1);
    const cacheKey=doorCacheKey(state,radius),pathing=state.pathing;
    let blocked;
    if(pathing&&pathing.grid&&pathing.doorKey===cacheKey&&pathing.cols===cols&&pathing.rows===rows){
      blocked=pathing.grid;
    }else{
      blocked=new Uint8Array(cols*rows);
      for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)blocked[y*cols+x]=walkableAt(state,x*cell+cell/2,gridTop+y*cell+cell/2,radius)?0:1;
      if(pathing){pathing.grid=blocked;pathing.doorKey=cacheKey;pathing.cols=cols;pathing.rows=rows;pathing.rebuilds++;}
    }
    if(pathing)pathing.searches++;
    function openCellNear(cx,cy){
      if(!blocked[cy*cols+cx])return {x:cx,y:cy};
      for(let radius=1;radius<=5;radius++){
        let best=null,bestDistance=Infinity;
        for(let oy=-radius;oy<=radius;oy++)for(let ox=-radius;ox<=radius;ox++){
          if(Math.max(Math.abs(ox),Math.abs(oy))!==radius)continue;
          const nx=cx+ox,ny=cy+oy;
          if(nx<0||ny<0||nx>=cols||ny>=rows||blocked[ny*cols+nx])continue;
          const d=ox*ox+oy*oy;if(d<bestDistance){bestDistance=d;best={x:nx,y:ny};}
        }
        if(best)return best;
      }
      return null;
    }
    const startCell=openCellNear(sx,sy),goalCell=openCellNear(gx,gy);
    if(!startCell||!goalCell)return null;
    const startX=startCell.x,startY=startCell.y,goalX=goalCell.x,goalY=goalCell.y;
    const open=[{x:startX,y:startY,f:0,g:0}],came=new Map(),gScore=new Map([[`${startX},${startY}`,0]]),closed=new Set();
    const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    let found=null;
    while(open.length){
      let bi=0;for(let i=1;i<open.length;i++)if(open[i].f<open[bi].f)bi=i;
      const cur=open.splice(bi,1)[0],key=`${cur.x},${cur.y}`;
      if(cur.x===goalX&&cur.y===goalY){found=cur;break;}
      if(closed.has(key))continue;closed.add(key);
      for(const [dx,dy] of dirs){
        const nx=cur.x+dx,ny=cur.y+dy;
        if(nx<0||ny<0||nx>=cols||ny>=rows)continue;
        if(blocked[ny*cols+nx])continue;
        if(dx&&dy&&(blocked[cur.y*cols+nx]||blocked[ny*cols+cur.x]))continue;
        const nk=`${nx},${ny}`,cost=(dx&&dy?1.414:1),ng=cur.g+cost;
        if(ng>=(gScore.get(nk)??Infinity))continue;
        gScore.set(nk,ng);came.set(nk,key);
        const h=Math.hypot(goalX-nx,goalY-ny);
        open.push({x:nx,y:ny,g:ng,f:ng+h});
      }
    }
    if(!found)return null;
    const keys=[];let key=`${goalX},${goalY}`;
    while(key){keys.push(key);if(key===`${startX},${startY}`)break;key=came.get(key);}
    keys.reverse();
    const points=keys.map(k=>{const [x,y]=k.split(',').map(Number);return {x:x*cell+cell/2,y:gridTop+y*cell+cell/2};});
    points.push({x:tx,y:ty});
    return points;
  }

  return {createState,start,pause,resume,retry,restart,restoreProgress,step,useEmp,currentObjective,nearbyInteraction,
    rects,moveBody,moveGuard,lineBlocked,rayRectDistance,visionDistance,visionRays,canSee,pointInHide,walkableAt,nearestWalkable,findPath,completeInteraction,fail,softAlert,
    dist,C,L,syncSequenceIndex,emitNoise,collectChip,claimChip,comboMultiplier,settleRound,addScore,markSeen,markHit,moveGuard};
});
