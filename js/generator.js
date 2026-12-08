(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory(require('./config.js'),require('./level.js'),require('./rules.js'));
  else root.BlackoutGenerator=factory(root.BlackoutConfig,root.BlackoutLevel,root.BlackoutRules);
})(typeof globalThis!=='undefined'?globalThis:this,function(C,L,R){
  'use strict';

  // 候选点都位于三区域的可行走槽位；最终仍由 A* 与碰撞采样兜底。
  const ACCESS_SLOTS=[
    [600,1270],[450,1270],[760,1270],[960,1260],[240,1260]
  ];
  const TERMINAL_A_SLOTS=[
    [260,1810],[150,1810],[330,1940],[250,2190],[145,1980]
  ];
  const TERMINAL_B_SLOTS=[
    [940,2020],[1040,1790],[940,1760],[1040,2200],[1040,1980]
  ];
  const POWER_SLOTS=[[600,2700],[535,2745],[665,2745]];

  // 额外掩体墙与其南侧躲藏区；和固定墙重叠时直接跳过。
  const COVER_SLOTS=[
    {x:150,y:760,w:150,h:40},{x:900,y:760,w:150,h:40},
    {x:420,y:1030,w:150,h:40},{x:660,y:1030,w:150,h:40},
    {x:120,y:1530,w:150,h:40},{x:930,y:1510,w:140,h:40},
    {x:120,y:1900,w:140,h:40},{x:960,y:1900,w:140,h:40},
    {x:300,y:2220,w:130,h:36},{x:780,y:2220,w:130,h:36},
    {x:300,y:2540,w:130,h:40},{x:770,y:2540,w:130,h:40}
  ];
  const EXTRA_ROUTES=[
    [[180,600],[360,600],[360,840],[180,840]],
    [[840,600],[1020,600],[1020,840],[840,840]],
    [[180,1450],[360,1450],[360,1580],[180,1580]],
    [[840,1450],[1020,1450],[1020,1580],[840,1580]],
    [[150,2380],[360,2380],[360,2520],[150,2520]],
    [[840,2380],[1050,2380],[1050,2520],[840,2520]],
    [[480,2390],[720,2390],[720,2550],[480,2550]]
  ];

  function hashString(text){
    let h=2166136261>>>0;
    for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}
    return h>>>0;
  }
  function rngFor(seed){
    let a=hashString(String(seed));
    return function(){
      a|=0;a=a+0x6D2B79F5|0;
      let t=Math.imul(a^a>>>15,1|a);
      t=t+Math.imul(t^t>>>7,61|t)^t;
      return ((t^t>>>14)>>>0)/4294967296;
    };
  }
  function pick(rng,list){return list[Math.floor(rng()*list.length)%list.length];}
  function overlaps(a,b,pad){
    pad=pad||0;
    return a.x-pad<b.x+b.w&&a.x+a.w+pad>b.x&&a.y-pad<b.y+b.h&&a.y+a.h+pad>b.y;
  }
  function signature(level){
    return JSON.stringify({
      t:level.terminals.map(t=>[t.id,t.x,t.y]),
      w:level.walls.filter(w=>String(w.id).startsWith('gen-')).map(w=>[w.id,w.x,w.y,w.w,w.h]),
      g:level.guards.map(g=>[g.id,g.route]),
      h:level.hides.filter(h=>String(h.id).startsWith('gen-hide-')).map(h=>[h.id,h.x,h.y])
    });
  }

  function applyTargets(level,rng,floor){
    const access=pick(rng,ACCESS_SLOTS),a=pick(rng,TERMINAL_A_SLOTS),b=pick(rng,TERMINAL_B_SLOTS);
    // 电源按楼层在中央/左侧/右侧轮换；同层不同种子保持一致，便于玩家学习核心区。
    const power=POWER_SLOTS[(Math.max(1,floor)-1)%POWER_SLOTS.length];
    const positions={access,a,b,power};
    for(const t of level.terminals){
      const p=positions[t.id];if(p){t.x=p[0];t.y=p[1];}
    }
    const byId=Object.fromEntries(level.terminals.map(t=>[t.id,t]));
    const cps={access:byId.access,a:byId.a,b:byId.b};
    for(const cp of level.checkpoints){
      if(cp.id==='access'){cp.x=cps.access.x;cp.y=cps.access.y;}
      if(cp.id==='terminal-a'){cp.x=cps.a.x;cp.y=cps.a.y;}
      if(cp.id==='terminal-b'){cp.x=cps.b.x;cp.y=cps.b.y;}
    }
    level.lights[1].x=byId.access.x;level.lights[1].y=byId.access.y;
    level.lights[2].x=byId.a.x;level.lights[2].y=byId.a.y;
    level.lights[3].x=byId.b.x;level.lights[3].y=byId.b.y;
    level.lights[4].x=byId.power.x;level.lights[4].y=byId.power.y;
    level.pathAnchors.access=[byId.access.x,byId.access.y];
    level.pathAnchors.terminalA=[byId.a.x,byId.a.y];
    level.pathAnchors.terminalB=[byId.b.x,byId.b.y];
    level.pathAnchors.power=[byId.power.x,byId.power.y];
  }

  function applyCovers(level,rng){
    const slots=COVER_SLOTS.map((s,i)=>({...s,i})).sort(()=>rng()-.5);
    let added=0;
    for(const s of slots){
      if(added>=3+Math.floor(rng()*3))break;
      const wall={x:s.x,y:s.y,w:s.w,h:s.h};
      const hideRect={x:s.x,y:s.y+s.h+4,w:s.w,h:52};
      if(level.walls.some(w=>overlaps(wall,w,26)||overlaps(hideRect,w,10)))continue;
      if(level.hides.some(h=>overlaps(hideRect,{x:h.x,y:h.y,w:h.w,h:h.h},8)))continue;
      if(level.checkpoints.some(c=>Math.hypot(c.x-(s.x+s.w/2),c.y-(s.y+s.h/2))<120))continue;
      if(level.terminals.some(t=>Math.hypot(t.x-(s.x+s.w/2),t.y-(s.y+s.h/2))<125))continue;
      const id=`gen-cover-${s.i}`;
      level.walls.push({id,x:s.x,y:s.y,w:s.w,h:s.h,kind:'cover'});
      const hide={id:`gen-hide-${s.i}`,x:s.x,y:s.y+s.h+4,w:s.w,h:52};
      level.hides.push(hide);added++;
    }
    return added;
  }

  function applyGuards(level,floor,rng){
    const speedScale=1+Math.min(.35,Math.max(0,floor-1)*.035);
    level.guards.forEach((g,i)=>{g.id=`g${i+1}`;g.speed=(g.speed||96)*speedScale;});
    const targetCount=Math.min(8,5+Math.floor((Math.max(1,floor)-1)/2));
    let extra=0;
    for(let i=0;i<EXTRA_ROUTES.length&&level.guards.length<targetCount;i++){
      if(rng()<.35&&floor<4)continue;
      const route=EXTRA_ROUTES[(i+Math.floor(rng()*EXTRA_ROUTES.length))%EXTRA_ROUTES.length];
      if(level.guards.some(g=>JSON.stringify(g.route)===JSON.stringify(route)))continue;
      const candidate={id:`g${level.guards.length+1}`,x:route[0][0],y:route[0][1],angle:0,
        route:route.map(p=>[p[0],p[1]]),speed:92*speedScale};
      // 额外路线必须在当前掩体组合下仍然合法。
      const probe={...candidate};
      const temp=[...level.guards,candidate];
      const before=level.guards;level.guards=temp;
      const routeErrors=validate(level).filter(e=>e.startsWith(`${candidate.id} `));
      level.guards=before;
      if(routeErrors.length)continue;
      level.guards.push(probe);
      extra++;
    }
    return extra;
  }

  function validationState(level,access,terminals){
    const s=R.start({level});
    s.access=!!access;s.terminals=terminals||{a:false,b:false};
    return s;
  }
  function pathExists(state,from,to){
    state.player.x=from[0];state.player.y=from[1];
    const path=R.findPath(state,to[0],to[1]);
    return !!(path&&path.length>1);
  }
  function validate(level){
    const errors=[];
    const open=validationState(level,true,{a:true,b:true});
    for(const t of level.terminals){
      if(!R.walkableAt(open,t.x,t.y,C.player.radius))errors.push(`terminal ${t.id} blocked`);
    }
    for(const cp of level.checkpoints){
      if(!R.walkableAt(open,cp.x,cp.y,C.player.radius))errors.push(`checkpoint ${cp.id} blocked`);
    }
    for(const h of level.hides){
      if(!R.walkableAt(open,h.x+h.w/2,h.y+h.h/2,C.player.radius))errors.push(`hide ${h.id} blocked`);
    }
    const seq=[
      ['spawn','access',false,{a:false,b:false}],
      ['access','terminalA',true,{a:false,b:false}],
      ['terminalA','terminalB',true,{a:false,b:false}],
      ['terminalB','power',true,{a:true,b:true}]
    ];
    for(const [from,to,access,terms] of seq){
      const s=validationState(level,access,terms);
      if(!pathExists(s,level.pathAnchors[from],level.pathAnchors[to]))errors.push(`no path ${from}->${to}`);
    }
    for(const g of level.guards){
      if(!R.walkableAt(open,g.x,g.y,C.guard.radius)){errors.push(`${g.id} spawn blocked`);continue;}
      for(let i=0;i<g.route.length;i++){
        const a=g.route[i],b=g.route[(i+1)%g.route.length];
        const ax=Array.isArray(a)?a[0]:a.x,ay=Array.isArray(a)?a[1]:a.y;
        const bx=Array.isArray(b)?b[0]:b.x,by=Array.isArray(b)?b[1]:b.y;
        const steps=Math.ceil(Math.hypot(bx-ax,by-ay)/6);
        for(let k=0;k<=steps;k++){
          const x=ax+(bx-ax)*k/steps,y=ay+(by-ay)*k/steps;
          if(!R.walkableAt(open,x,y,C.guard.radius)){errors.push(`${g.id} route segment ${i} blocked`);break;}
        }
      }
    }
    return errors;
  }

  // 用真实碰撞、加减速、门锁和自动读条跑完整任务链；隔离守卫伤害，只验证地图可通关性。
  function simulateMission(level){
    const state=R.start({level});
    state.guards.forEach(g=>{g.mode='offline';g.stun=9999;});
    const legs=[];
    const result={ok:false,errors:[],legs};
    const objectives=[
      {id:'access',done:()=>state.access},
      {id:'a',done:()=>state.terminals.a},
      {id:'b',done:()=>state.terminals.b},
      {id:'power',done:()=>state.powerOff}
    ];
    function tick(input){
      R.step(state,input||{},1/30);
      return state.status!=='failed';
    }
    for(const objective of objectives){
      const target=level.terminals.find(t=>t.id===objective.id);
      if(!target){result.errors.push(`missing objective ${objective.id}`);return result;}
      let path=null,repath=0,lastX=state.player.x,lastY=state.player.y,stuckSeconds=0;
      let moved=false,braking=false;
      // 每段最多 40 秒游戏时间；正常完整任务通常只需十几秒。
      for(let i=0;i<1200;i++){
        const p=state.player,d=Math.hypot(target.x-p.x,target.y-p.y),speed=Math.hypot(p.vx,p.vy);
        if(braking||d<=58){
          braking=true;
          if(!tick({})){result.errors.push(`mission failed while stopping ${objective.id}`);return result;}
          if(speed<8){
            if(d<=72){moved=true;break;}
            braking=false;path=null;
          }
          continue;
        }
        if(i%6===0||!path){path=R.findPath(state,target.x,target.y);repath=0;}
        if(!path||path.length<2){result.errors.push(`mission no path ${objective.id} at ${p.x.toFixed(0)},${p.y.toFixed(0)}`);return result;}
        let waypoint=path[path.length-1];
        for(const node of path){if(Math.hypot(node.x-p.x,node.y-p.y)>28){waypoint=node;break;}}
        const dx=waypoint.x-p.x,dy=waypoint.y-p.y,length=Math.max(1,Math.hypot(dx,dy));
        if(!tick({x:dx/length,y:dy/length})){result.errors.push(`mission failed while moving ${objective.id}`);return result;}
        repath++;
        if(i%60===0){
          const traveled=Math.hypot(p.x-lastX,p.y-lastY);
          if(traveled<3&&i>0)stuckSeconds+=2;else stuckSeconds=0;
          if(stuckSeconds>=4){result.errors.push(`mission stuck ${objective.id} at ${p.x.toFixed(0)},${p.y.toFixed(0)}`);return result;}
          lastX=p.x;lastY=p.y;
        }
      }
      if(!moved){result.errors.push(`mission move timeout ${objective.id}`);return result;}
      state.player.vx=0;state.player.vy=0;
      const duration=target.duration||2.2;
      let completed=false;
      for(let i=0;i<Math.ceil((duration+3)*30);i++){
        tick({});
        if(objective.done()){completed=true;break;}
        if(state.status==='failed')break;
      }
      if(!completed){
        const near=R.nearbyInteraction(state),p=state.player;
        result.errors.push(`mission interaction ${objective.id} at ${p.x.toFixed(0)},${p.y.toFixed(0)}, near=${near&&near.id}, progress=${state.interaction.progress.toFixed(2)}`);
        return result;
      }
      legs.push({id:objective.id,time:Number(state.time.toFixed(2))});
    }
    result.ok=state.powerOff&&state.won&&state.status==='won';
    if(!result.ok)result.errors.push('mission did not reach won state');
    return result;
  }

  function finalize(level,floor,seed,runSeed,meta){
    level.floor=floor;level.seed=seed;level.runSeed=runSeed;
    level.id=`floor-${floor}-${hashString(String(seed)).toString(36)}`;
    level.generation={...meta,signature:signature(level)};
    level.pathAnchors.spawn=[level.spawn.x,level.spawn.y];
    return level;
  }

  function generateFloor(options){
    options=options||{};
    const floor=Math.max(1,Math.floor(options.floor||1));
    const runSeed=options.runSeed||'run-local';
    const seed=options.seed||`${runSeed}:${floor}`;
    if(floor===1&&!options.force){
      const first=L.cloneLevel(L.createFixedLevel());
      return finalize(first,1,seed,runSeed,{attempts:0,fallback:false,fixed:true,errors:[]});
    }
    const errorsByAttempt=[];
    const maxAttempts=Number.isInteger(options.maxAttempts)?Math.max(0,options.maxAttempts):12;
    for(let attempt=1;attempt<=maxAttempts;attempt++){
      const level=L.cloneLevel(L.createFixedLevel());
      const rng=rngFor(`${seed}:${attempt}`);
      applyTargets(level,rng,floor);
      applyCovers(level,rng);
      applyGuards(level,floor,rng);
      const errors=validate(level);
      let missionTime=null;
      if(!errors.length){
        const mission=simulateMission(level);
        if(mission.ok){
          missionTime=mission.legs.length?mission.legs[mission.legs.length-1].time:null;
          return finalize(level,floor,seed,runSeed,{attempts:attempt,fallback:false,fixed:false,errors:[],missionValidated:true,missionTime});
        }
        errors.push(...mission.errors);
      }
      errorsByAttempt.push({attempt,errors:errors.slice(0,8)});
    }
    const fallback=L.cloneLevel(L.createFixedLevel());
    applyGuards(fallback,floor,()=>0);
    const errors=validate(fallback);
    if(errors.length)throw new Error(`Fixed fallback invalid: ${errors.join(';')}`);
    return finalize(fallback,floor,seed,runSeed,{attempts:maxAttempts,fallback:true,fixed:true,errors:errorsByAttempt.slice(-3)});
  }

  return {generateFloor,validate,simulateMission,signature,hashString,rngFor};
});
