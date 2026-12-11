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
    return level.walls.filter(w=>{
      if(w.id===level.doors.a) return !state.access;
      if(w.id===level.doors.b) return !state.terminals.a||!state.terminals.b;
      return true;
    });
  }

  function circleHits(x,y,r,rect){
    const nx=clamp(x,rect.x,rect.x+rect.w), ny=clamp(y,rect.y,rect.y+rect.h);
    return (x-nx)**2+(y-ny)**2 < r*r;
  }

  function moveBody(body,dx,dy,r,blockers){
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/7));
    const sx=dx/steps, sy=dy/steps;
    let movedX=0,movedY=0;
    for(let i=0;i<steps;i++){
      const nx=body.x+sx;
      if(nx-r>=38&&nx+r<=1162&&!blockers.some(w=>circleHits(nx,body.y,r,w))){ body.x=nx; movedX+=sx; }
      const ny=body.y+sy;
      if(ny-r>=38&&ny+r<=3062&&!blockers.some(w=>circleHits(body.x,ny,r,w))){ body.y=ny; movedY+=sy; }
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

  function lineBlocked(state,x1,y1,x2,y2){
    return rects(state).some(w=>segmentRect(x1,y1,x2,y2,w));
  }

  function pointInHide(state){
    const p=state.player;
    return currentLevel(state).hides.find(h=>p.x>=h.x&&p.x<=h.x+h.w&&p.y>=h.y&&p.y<=h.y+h.h)||null;
  }

  function canSee(state,g){
    if(g.mode==='offline'||g.stun>0)return false;
    const p=state.player, d=dist(g,p);
    if(d>C.guard.vision*(g.mode==='chase'?1.18:1)) return false;
    const hidden=pointInHide(state);
    if(hidden&&d>88) return false;
    if(g.mode!=='chase'){
      const angle=Math.atan2(p.y-g.y,p.x-g.x);
      let diff=Math.atan2(Math.sin(angle-g.angle),Math.cos(angle-g.angle));
      if(Math.abs(diff)>C.guard.cosHalf && d>55) return false;
    }
    return !lineBlocked(state,g.x,g.y,p.x,p.y);
  }

  function createState(options){
    options=options||{};
    const level=options.level||L;
    return {
      status:'playing', time:options.time||0, runTime:options.runTime||0, deaths:options.deaths||0, empUsed:options.empUsed||0,
      floor:options.floor||level.floor||1, seed:options.seed||level.seed||'fixed-1', runSeed:options.runSeed||options.seed||'run-1',
      level,
      access:false, terminals:{a:false,b:false}, powerOff:false, won:false,
      phase:1, checkpoint:'entry', alert:0, detection:0,
      interaction:{id:null,progress:0,held:false}, lockReason:'',
      emp:{charges:Number.isFinite(options.empCharges)?options.empCharges:C.emp.charges,cooldown:0,flash:0},
      player:{x:level.spawn.x,y:level.spawn.y,prevX:level.spawn.x,prevY:level.spawn.y,vx:0,vy:0,angle:-Math.PI/2,health:3,hitCooldown:0,hidden:false,visible:false,coverState:null},
      cover:{status:null,id:null,sightedAt:0,lastSeen:null,toast:'',toastUntil:0,taunt:'',tauntUntil:0,tauntGuard:null},
      guards:level.guards.map(g=>({...g,prevX:g.x,prevY:g.y,route:g.route.map(p=>({x:p[0],y:p[1]})),waypoint:1,angle:g.angle||0,mode:'patrol',alert:0,stun:0,attackCooldown:0,lastSeen:null,sawEnterHide:false})),
      pods:level.pods.map(p=>({...p})), particles:[], powerOffAt:null, events:[]
    };
  }

  function resetPlayerAtCheckpoint(state){
    const cp=currentLevel(state).checkpoints.find(c=>c.id===state.checkpoint)||currentLevel(state).checkpoints[0];
    const p=state.player;
    p.x=cp.x; p.y=cp.y; p.prevX=p.x;p.prevY=p.y;p.vx=0;p.vy=0;p.health=3;p.hitCooldown=1.2;p.hidden=false;p.visible=false;p.coverState=null;
    state.alert=0;state.detection=0;state.interaction={id:null,progress:0,held:false};state.lockReason='';
    state.cover={status:null,id:null,sightedAt:0,lastSeen:null,toast:'',toastUntil:0,taunt:'',tauntUntil:0,tauntGuard:null};
    state.emp={charges:state.emp.charges,cooldown:0,flash:0};
    state.guards=currentLevel(state).guards.map(g=>({...g,prevX:g.x,prevY:g.y,route:g.route.map(q=>({x:q[0],y:q[1]})),waypoint:1,mode:'patrol',stun:0,attackCooldown:0,lastSeen:null,sawEnterHide:false}));
  }

  function start(options){ return createState(options); }
  function pause(state){ if(state.status==='playing')state.status='paused'; }
  function resume(state){ if(state.status==='paused')state.status='playing'; }

  function retry(state){
    if(state.status!=='failed')return false;
    resetPlayerAtCheckpoint(state); state.status='playing'; return true;
  }

  function restart(){ return createState(); }

  function restoreProgress(data,level){
    if(!data||(data.version!==1&&data.version!==2)||typeof data.access!=='boolean')return null;
    const a=data.terminals&&data.terminals.a,b=data.terminals&&data.terminals.b;
    if(typeof a!=='boolean'||typeof b!=='boolean')return null;
    if(!data.access&&(a||b))return null;
    const validCheckpoints=new Set(['entry','access','terminal-a','terminal-b']);
    if(!validCheckpoints.has(data.checkpoint))return null;
    if(data.checkpoint==='access'&&!data.access)return null;
    if(data.checkpoint==='terminal-a'&&!a)return null;
    if(data.checkpoint==='terminal-b'&&!b)return null;
    if(a&&b&&!data.access)return null;
    if(data.version===2&&level){
      if(data.floor&&level.floor!==data.floor)return null;
      if(data.seed&&level.seed&&data.seed!==level.seed)return null;
    }
    const time=Number.isFinite(data.time)?Math.max(0,data.time):0;
    const runTime=Number.isFinite(data.runTime)?Math.max(0,data.runTime):time;
    const s=createState({level:level||L,floor:data.floor||1,seed:data.seed,runSeed:data.runSeed,
      time:data.time,runTime:data.runTime,deaths:data.deaths,empUsed:data.empUsed,empCharges:data.empCharges});
    s.access=data.access;s.terminals={a,b};
    s.phase=a&&b?3:data.access?2:1;
    s.checkpoint=data.checkpoint;
    s.time=Math.min(time,30*60);s.runTime=Math.min(runTime,30*60*1000);
    s.deaths=Number.isFinite(data.deaths)?Math.max(0,Math.floor(data.deaths)):0;
    s.empUsed=Number.isFinite(data.empUsed)?Math.max(0,Math.floor(data.empUsed)):0;
    s.emp.charges=Number.isFinite(data.empCharges)?clamp(Math.floor(data.empCharges),0,C.emp.charges):C.emp.charges;
    resetPlayerAtCheckpoint(s);
    return s;
  }

  function currentObjective(state){
    const terminals=currentLevel(state).terminals;
    if(!state.access)return {id:'access',...terminals[0],stage:1,title:'前往安检接入点',detail:'站定后自动接入，离开范围将重新计时'};
    if(!state.terminals.a||!state.terminals.b){
      const missing=!state.terminals.a&&!state.terminals.b?'A 与 B':!state.terminals.a?'A':'B';
      const target=!state.terminals.a&&!state.terminals.b?terminals[1]:!state.terminals.a?terminals[1]:terminals[2];
      return {id:target.id,...target,stage:2,title:`启动终端 ${missing}`,detail:'站定自动破解，两个终端可按任意顺序激活'};
    }
    return {id:'power',...terminals[3],stage:3,title:'关闭区域电源',detail:'进入核心并站定，自动断电；移动或离开将重置'};
  }

  function nearbyInteraction(state){
    const p=state.player;
    const candidates=currentLevel(state).terminals;
    let nearest=null,best=Infinity;
    for(const t of candidates){
      if(t.kind==='access'&&state.access)continue;
      if(t.kind==='terminal'&&state.terminals[t.id])continue;
      if(t.kind==='power'&&state.powerOff)continue;
      const d=dist(p,t);
      if(d<=C.interaction.range&&d<best){nearest=t;best=d;}
    }
    if(!nearest)return null;
    let locked=false,reason='';
    if(nearest.kind==='terminal'&&!state.access){locked=true;reason='请先完成安检接入';}
    if(nearest.kind==='power'&&(!state.terminals.a||!state.terminals.b)){
      locked=true; reason=`主电源室锁定：还需终端 ${!state.terminals.a?'A ':''}${!state.terminals.b?'B':''}`.trim();
    }
    return {...nearest,locked,reason,distance:best};
  }

  function emit(state,type,data){ const event={type,time:state.time,...data}; state.events.push(event); return event; }

  function fail(state,reason,data){
    if(state.status!=='playing')return false;
    state.status='failed';state.deaths++;state.alert=100;
    state.interaction.held=false;
    emit(state,'failed',Object.assign({reason},data||{}));
    return true;
  }

  function completeInteraction(state,target){
    if(!target)return false;
    if(target.kind==='access'){
      if(state.access)return false;
      state.access=true;state.phase=2;state.checkpoint='access';
      emit(state,'access-complete',{});
    }else if(target.kind==='terminal'){
      if(state.terminals[target.id])return false;
      state.terminals[target.id]=true;
      state.checkpoint=target.id==='a'?'terminal-a':'terminal-b';
      if(state.terminals.a&&state.terminals.b)state.phase=3;
      emit(state,'terminal-complete',{id:target.id});
    }else if(target.kind==='power'){
      if(state.powerOff||state.won)return false;
      state.powerOff=true;state.won=true;state.status='won';state.phase=3;state.powerOffAt=state.time;
      state.alert=0;
      for(const pod of state.pods)pod.open=true;
      for(const g of state.guards){g.mode='offline';g.stun=9999;}
      emit(state,'power-off',{});
      emit(state,'floor-complete',{floor:state.floor,time:state.time});
      emit(state,'won',{time:state.time,floor:state.floor});
    }else{
      return false;
    }
    return true;
  }

  function useEmp(state){
    if(state.status!=='playing')return {ok:false,reason:'当前无法使用'};
    if(state.emp.cooldown>0)return {ok:false,reason:'EMP 冷却中'};
    if(state.emp.charges<=0)return {ok:false,reason:'EMP 次数已用完'};
    state.emp.charges--;state.emp.cooldown=C.emp.cooldown;state.emp.flash=.55;state.empUsed++;
    let hit=0;
    for(const g of state.guards){
      if(dist(g,state.player)<=C.emp.radius){g.stun=C.emp.duration;g.mode='stunned';g.lastSeen=null;hit++;}
    }
    state.alert=Math.max(0,state.alert-22);
    emit(state,'emp',{hit});
    return {ok:true,hit};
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
    let target=null,speed=g.speed;
    if(!Array.isArray(g.route)||!g.route.length)g.route=[{x:g.x,y:g.y}];
    if(!Number.isInteger(g.waypoint)||g.waypoint<0||g.waypoint>=g.route.length)g.waypoint=0;
    if(g.mode==='search'){
      g.searchTime=Math.max(0,(g.searchTime||0)-dt);
      if(g.searchTime<=0){
        g.mode='patrol';g.lastSeen=null;g.alert=0;
        g.waypoint=nearestRouteWaypoint(g);
        target=g.route[g.waypoint];
      }
    }
    if(g.mode==='chase'&&g.lastSeen){target=g.lastSeen;speed=C.guard.chaseSpeed;}
    else if(g.mode==='search'&&g.lastSeen){target=g.lastSeen;}
    else {target=g.route[g.waypoint];}
    if(!target)return;
    const dx=target.x-g.x,dy=target.y-g.y,d=Math.hypot(dx,dy);
    if(d<12){
      if(g.mode==='chase'){g.mode='search';g.searchTime=2.5;g.waypoint=nearestRouteWaypoint(g);}
      else if(g.mode==='search'){g.lastSeen=null;g.waypoint=nearestRouteWaypoint(g);}
      else if(g.mode==='patrol')g.waypoint=(g.waypoint+1)%g.route.length;
      return;
    }
    const desired=Math.atan2(dy,dx);
    let diff=Math.atan2(Math.sin(desired-g.angle),Math.cos(desired-g.angle));
    g.angle+=clamp(diff,-C.guard.turnRate*dt,C.guard.turnRate*dt);
    const moved=moveBody(g,Math.cos(desired)*speed*dt,Math.sin(desired)*speed*dt,C.guard.radius,blockers);
    if(Math.abs(moved.x)+Math.abs(moved.y)<.01&&g.mode==='patrol')g.waypoint=(g.waypoint+1)%g.route.length;
  }

  function step(state,input,dt){
    input=input||{};
    const events=[];
    if(state.status!=='playing')return events;
    dt=Math.min(dt||C.step,.1);
    state.time+=dt;
    state.runTime=(state.runTime||0)+dt;
    state.emp.cooldown=Math.max(0,state.emp.cooldown-dt);
    state.emp.flash=Math.max(0,state.emp.flash-dt);
    state.player.hitCooldown=Math.max(0,state.player.hitCooldown-dt);

    const p=state.player;
    p.prevX=p.x;p.prevY=p.y;
    const cover=state.cover||(state.cover={status:null,id:null,sightedAt:0,lastSeen:null,toast:'',toastUntil:0,taunt:'',tauntUntil:0,tauntGuard:null});
    const wasHidden=!!p.hidden, wasVisible=!!p.visible;
    let ix=clamp(input.x||0,-1,1),iy=clamp(input.y||0,-1,1);
    const il=Math.hypot(ix,iy);if(il>1){ix/=il;iy/=il;}
    const moving=il>.08;
    const targetVx=moving?ix*C.player.speed:0,targetVy=moving?iy*C.player.speed:0;
    const responsiveness=1-Math.exp(-C.player.accel*dt);
    p.vx+=(targetVx-p.vx)*responsiveness;p.vy+=(targetVy-p.vy)*responsiveness;
    if(!moving&&Math.hypot(p.vx,p.vy)<2){p.vx=0;p.vy=0;}
    const blockers=rects(state);
    const moved=moveBody(p,p.vx*dt,p.vy*dt,C.player.radius,blockers);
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

    let visible=false,nearestThreat=Infinity;
    for(const g of state.guards){
      if(g.mode==='offline')continue;
      g.prevX=g.x;g.prevY=g.y;
      g.attackCooldown=Math.max(0,g.attackCooldown-dt);
      const sees=canSee(state,g);
      if(sees){
        visible=true;g.mode='chase';g.lastSeen={x:p.x,y:p.y};g.alert=100;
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
        g.attackCooldown=1.05;p.hitCooldown=1;p.health--;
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
        if(p.health<=0){fail(state,'守卫抓住了你',{taunt});}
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
    if(visible)state.alert=Math.min(100,state.alert+C.guard.alertGain*dt);
    else state.alert=Math.max(0,state.alert-C.guard.alertDecay*(p.hidden?2.5:1)*dt);
    if(state.alert>=100&&state.status==='playing')fail(state,'警戒已满，设施封锁了出口');

    const nearby=nearbyInteraction(state);
    state.lockReason=nearby&&nearby.locked?nearby.reason:'';
    // 所有任务目标均为自动读条：不依赖按住，角色必须停止输入且实际速度足够低。
    const actualSpeed=Math.hypot(p.vx,p.vy);
    const interactionMoving=moving||actualSpeed>8;
    const held=!!nearby&&!nearby.locked&&!interactionMoving&&state.alert<=72;
    state.interaction.held=held;
    if(!held){
      state.interaction.id=nearby&&!nearby.locked?nearby.id:null;
      state.interaction.progress=0;
    }else{
      if(state.interaction.id!==nearby.id){state.interaction.id=nearby.id;state.interaction.progress=0;}
      state.interaction.progress+=dt/nearby.duration;
      if(state.interaction.progress>=1){
        state.interaction.progress=1;
        completeInteraction(state,nearby);
        state.interaction.progress=0;state.interaction.id=null;
      }
    }
    if(state.time>30*60)fail(state,'行动超时');
    events.push(...state.events.splice(0));
    return events;
  }

  function walkableAt(state,x,y,r){
    r=r||C.player.radius;
    return x-r>=38&&x+r<=1162&&y-r>=38&&y+r<=3062&&!rects(state).some(w=>circleHits(x,y,r,w));
  }

  function nearestWalkable(state,x,y){
    if(walkableAt(state,x,y))return {x,y};
    for(let radius=20;radius<=180;radius+=20){
      for(let a=0;a<Math.PI*2;a+=Math.PI/8){
        const nx=x+Math.cos(a)*radius,ny=y+Math.sin(a)*radius;
        if(walkableAt(state,nx,ny))return {x:nx,y:ny};
      }
    }
    return null;
  }

  function findPath(state,tx,ty){
    const cell=34,cols=Math.ceil(C.world.w/cell),rows=Math.ceil(C.world.h/cell);
    const start=nearestWalkable(state,state.player.x,state.player.y),goal=nearestWalkable(state,tx,ty);
    if(!start||!goal)return null;
    const sx=clamp(Math.floor(start.x/cell),0,cols-1),sy=clamp(Math.floor(start.y/cell),0,rows-1);
    const gx=clamp(Math.floor(goal.x/cell),0,cols-1),gy=clamp(Math.floor(goal.y/cell),0,rows-1);
    const blocked=new Uint8Array(cols*rows);
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)blocked[y*cols+x]=walkableAt(state,x*cell+cell/2,y*cell+cell/2)?0:1;
    if(blocked[gy*cols+gx])return null;
    const open=[{x:sx,y:sy,f:0,g:0}],came=new Map(),gScore=new Map([[`${sx},${sy}`,0]]),closed=new Set();
    const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    let found=null;
    while(open.length){
      let bi=0;for(let i=1;i<open.length;i++)if(open[i].f<open[bi].f)bi=i;
      const cur=open.splice(bi,1)[0],key=`${cur.x},${cur.y}`;
      if(cur.x===gx&&cur.y===gy){found=cur;break;}
      if(closed.has(key))continue;closed.add(key);
      for(const [dx,dy] of dirs){
        const nx=cur.x+dx,ny=cur.y+dy;
        if(nx<0||ny<0||nx>=cols||ny>=rows)continue;
        if(blocked[ny*cols+nx])continue;
        if(dx&&dy&&(blocked[cur.y*cols+nx]||blocked[ny*cols+cur.x]))continue;
        const nk=`${nx},${ny}`,cost=(dx&&dy?1.414:1),ng=cur.g+cost;
        if(ng>=(gScore.get(nk)??Infinity))continue;
        gScore.set(nk,ng);came.set(nk,key);
        const h=Math.hypot(gx-nx,gy-ny);
        open.push({x:nx,y:ny,g:ng,f:ng+h});
      }
    }
    if(!found)return null;
    const keys=[];let key=`${gx},${gy}`;
    while(key){keys.push(key);if(key===`${sx},${sy}`)break;key=came.get(key);}
    keys.reverse();
    const points=keys.map(k=>{const [x,y]=k.split(',').map(Number);return {x:x*cell+cell/2,y:y*cell+cell/2};});
    points.push({x:tx,y:ty});
    return points;
  }

  return {createState,start,pause,resume,retry,restart,restoreProgress,step,useEmp,currentObjective,nearbyInteraction,
    rects,moveBody,moveGuard,lineBlocked,canSee,pointInHide,walkableAt,nearestWalkable,findPath,completeInteraction,fail,
    dist,C,L};
});
