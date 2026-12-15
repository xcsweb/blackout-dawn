(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory(require('./config.js'),require('./level.js'));
  else root.BlackoutGenerator=factory(root.BlackoutConfig,root.BlackoutLevel);
})(typeof globalThis!=='undefined'?globalThis:this,function(C,L){
  'use strict';

  const CHUNK=C.stream.chunkHeight;
  const SECTOR=C.stream.sectorHeight;
  const CHUNKS_PER_SECTOR=Math.round(SECTOR/CHUNK);
  const WORLD_W=C.world.w;
  const PLAY_LEFT=64,PLAY_RIGHT=1136;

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
  function shuffle(rng,list){
    const result=[...list];
    for(let i=result.length-1;i>0;i--){
      const j=Math.floor(rng()*(i+1));
      [result[i],result[j]]=[result[j],result[i]];
    }
    return result;
  }
  function overlaps(a,b,pad){
    pad=pad||0;
    return a.x-pad<b.x+b.w&&a.x+a.w+pad>b.x&&a.y-pad<b.y+b.h&&a.y+a.h+pad>b.y;
  }
  function circleHits(x,y,r,rect){
    const nx=Math.max(rect.x,Math.min(x,rect.x+rect.w));
    const ny=Math.max(rect.y,Math.min(y,rect.y+rect.h));
    return (x-nx)*(x-nx)+(y-ny)*(y-ny)<r*r;
  }

  // 只保留分区内的几何：墙必须完整落在某个块里，避免窗口查询漏掉跨块碰撞体。
  function splitIntoChunks(walls,sector,y0){
    const chunks=Array.from({length:CHUNKS_PER_SECTOR},()=>[]);
    for(const wall of walls){
      const top=Math.max(y0,wall.y),bottom=Math.min(y0+SECTOR,wall.y+wall.h);
      if(bottom<=top)continue;
      for(let local=0;local<CHUNKS_PER_SECTOR;local++){
        const cTop=y0+local*CHUNK,cBottom=cTop+CHUNK;
        const a=Math.max(top,cTop),b=Math.min(bottom,cBottom);
        if(b<=a)continue;
        chunks[local].push({...wall,id:`${wall.id}@${sector}.${local}`,y:a,h:b-a,chunkIndex:sector*CHUNKS_PER_SECTOR+local,sector});
      }
    }
    return chunks;
  }

  function createWorld(options){
    options=options||{};
    const seed=String(options.seed||'run-local');
    const sectorCache=new Map();
    const stats={sectorBuilds:0,chunkBuilds:0,rectsBuilds:0,cacheHits:0};
    let focusSector=0;

    function mirrorRect(rect){return {...rect,x:WORLD_W-rect.x-rect.w};}
    function mx(x,mirror){return mirror?WORLD_W-x:x;}

    function buildSector(s){
      stats.sectorBuilds++;
      const y0=s*SECTOR;
      const rng=rngFor(`${seed}:sector:${s}`);
      const mirror=rng()<.5;
      const tutorial=s===0;
      const walls=[],hides=[],terminals=[],guards=[],chips=[],lights=[],signs=[];
      let wallSeq=0,hideSeq=0;

      function addWall(x,y,w,h,kind,extra){
        walls.push({id:`s${s}-w${wallSeq++}`,x,y,w,h,kind:kind||'wall',...(extra||{})});
      }
      function addCover(x,y,w,h){
        const rect=mirrorRect({x,y,w,h});
        addWall(rect.x,rect.y,rect.w,rect.h,'cover');
        const hide=mirrorRect({x,y:y+h+4,w,h:52});
        hides.push({id:`s${s}-hide-${hideSeq++}`,x:hide.x,y:hide.y,w:hide.w,h:hide.h});
        return rect;
      }
      function addNook(side,topY,height){
        // 凹室上下各留 54–66px 缺口，保证目标至少有两条进入/脱离路线。
        height=height||280;
        if(side==='left'){
          addWall(150,topY,246,36,'cover');
          addWall(96,topY+height,234,36,'cover');
        }else{
          addWall(804,topY,246,36,'cover');
          addWall(870,topY+height,234,36,'cover');
        }
      }
      function point(x,y){return {x:mx(x,mirror),y};}

      if(tutorial)addWall(20,0,1160,44,'gate');
      addCover(150,y0+60,170,40);
      addCover(880,y0+60,170,40);
      addWall(330,y0+260,72,72,'pillar');
      addWall(798,y0+260,72,72,'pillar');
      addCover(150,y0+520,180,44);
      addCover(870,y0+520,180,44);
      addCover(150,y0+720,150,40);
      addCover(900,y0+720,150,40);

      const accessSlots=[[600,y0+600],[460,y0+600],[740,y0+600]];
      const accessSlot=accessSlots[Math.floor(rng()*accessSlots.length)%accessSlots.length];
      const access={id:'access',kind:'access',x:accessSlot[0],y:accessSlot[1],r:30,label:'安检接入点',duration:1.4};
      terminals.push(access);
      lights.push({x:access.x,y:access.y,r:300,color:'80,210,255'});

      // 中段：左右数据库凹室，任何深度都保留至少两条进入路线。
      addNook('left',y0+900,280);
      addNook('right',y0+900,280);
      addWall(560,y0+960,80,80,'pillar');
      addWall(560,y0+1160,80,80,'pillar');
      addCover(150,y0+1240,170,40);
      addCover(880,y0+1240,170,40);

      const aPoint=point(250,y0+1040);
      const bPoint=point(950,y0+1040);
      const terminalA={id:'a',kind:'terminal',x:aPoint.x,y:aPoint.y,r:29,label:'终端 A · 数据库',duration:2.2};
      const terminalB={id:'b',kind:'terminal',x:bPoint.x,y:bPoint.y,r:29,label:'终端 B · 数据库',duration:2.2};
      terminals.push(terminalA,terminalB);
      lights.push({x:terminalA.x,y:terminalA.y,r:230,color:'80,210,255'});
      lights.push({x:terminalB.x,y:terminalB.y,r:230,color:'80,210,255'});

      let stabilizer=null;
      if(!tutorial){
        const cSide=rng()<.5?'left':'right';
        const cx=cSide==='left'?250:950;
        addNook(cSide,y0+1360,180);
        const cp=point(cx,y0+1450);
        stabilizer={...L.createStabilizer('c',cp.x,cp.y)};
        lights.push({x:cp.x,y:cp.y,r:190,color:'255,211,106'});
      }else{
        addCover(150,y0+1420,170,40);
      }

      // 电源核心与安全闸门；闸门缺口固定为中央 212px，断电后才从碰撞中移除。
      addCover(170,y0+1680,180,44);
      addCover(850,y0+1680,180,44);
      addWall(400,y0+1840,75,220,'machine');
      addWall(725,y0+1840,75,220,'machine');
      addCover(170,y0+2120,150,40);
      addCover(880,y0+2120,150,40);
      const powerPoint=point(600,y0+1950);
      const power={id:'power',kind:'power',x:powerPoint.x,y:powerPoint.y,r:38,label:'AI 总电源',duration:4};
      terminals.push(power);
      lights.push({x:power.x,y:power.y,r:330,color:'255,95,104'});

      const gate={
        sector:s,y0,y:y0+2240,exitY:y0+2320,centerX:600,
        segments:[{x:64,y:y0+2240,w:430,h:54,side:'left'},{x:706,y:y0+2240,w:430,h:54,side:'right'}],
        door:{x:494,y:y0+2232,w:212,h:70}
      };
      addWall(64,y0+2240,430,54,'gate',{gate:true});
      addWall(706,y0+2240,430,54,'gate',{gate:true});
      walls.push({id:`s${s}-gate-door`,x:494,y:y0+2232,w:212,h:70,kind:'gateDoor',gateDoor:true,sector:s,gate:true});

      const routes=[
        {id:'entry-loop',group:0,route:[[450,y0+360],[750,y0+360],[750,y0+700],[450,y0+700]],speed:94},
        {id:'top-sweep',group:0,route:[[150,y0+190],[1050,y0+190]],speed:92},
        {id:'left-nook',group:1,route:[[190,y0+960],[320,y0+960],[320,y0+1120],[190,y0+1120]],speed:90},
        {id:'right-nook',group:1,route:[[880,y0+960],[1010,y0+960],[1010,y0+1120],[880,y0+1120]],speed:90},
        {id:'mid-left-lane',group:1,route:[[520,y0+880],[520,y0+1520]],speed:96},
        {id:'mid-right-lane',group:1,route:[[680,y0+880],[680,y0+1520]],speed:96},
        {id:'mid-cross',group:1,route:[[440,y0+1560],[760,y0+1560]],speed:88},
        {id:'machine-flank',group:2,route:[[500,y0+1780],[500,y0+2100]],speed:98},
        {id:'power-loop',group:2,route:[[520,y0+2090],[680,y0+2090],[680,y0+2170],[520,y0+2170]],speed:100},
        {id:'gate-sweep',group:2,route:[[260,y0+2180],[940,y0+2180]],speed:92}
      ];
      if(stabilizer){
        const cx=stabilizer.x<600?360:840;
        routes.push({id:'c-flank',group:1,route:[[cx,y0+1415],[cx,y0+1520]],speed:90});
      }
      const routeDefs=routes.map(route=>{
        const pts=route.route.map(([x,y])=>point(x,y));
        return {...route,route:pts.map(p=>[p.x,p.y]),x:pts[0].x,y:pts[0].y,angle:0};
      });
      const validRoutes=routeDefs.filter(route=>routeWalkable(route,walls,16));
      const wanted=tutorial?5:Math.min(C.arcade.maxGuards,4+Math.ceil(s/2));
      const byGroup=[0,1,2].map(group=>shuffle(rng,validRoutes.filter(route=>route.group===group)));
      const chosen=[];
      // 每个 800px 块至少保留一条巡逻线；教学首层固定用入口环线做视线演示。
      if(tutorial){
        const demo=validRoutes.find(route=>route.id==='entry-loop');
        if(demo)chosen.push(demo);
      }
      for(const list of byGroup)if(list.length&&!chosen.includes(list[0]))chosen.push(list[0]);
      for(const route of shuffle(rng,validRoutes)){
        if(chosen.length>=wanted)break;
        if(!chosen.includes(route))chosen.push(route);
      }
      const speedScale=1+Math.min(C.arcade.maxSpeedBonus,Math.max(0,s)*.035);
      chosen.slice(0,wanted).forEach((route,index)=>{
        guards.push({id:`g${index+1}`,x:route.route[0][0],y:route.route[0][1],angle:0,
          route:route.route.map(p=>[p[0],p[1]]),speed:route.speed*speedScale,_routeId:route.id});
      });

      const chipSlots=[
        [600,y0+1080],[360,y0+1600],[840,y0+1600],
        [600,y0+1300],[520,y0+2060],[680,y0+2060],[600,y0+1500]
      ].map(([x,y])=>point(x,y));
      const chipTypes=['score',rng()<.5?'emp':'haste'];
      const allNodes=[...terminals,...(stabilizer?[stabilizer]:[])];
      for(const slot of chipSlots){
        if(chips.length>=2)break;
        if(!walkablePoint(slot.x,slot.y,walls,15))continue;
        if(hides.some(h=>slot.x>h.x-22&&slot.x<h.x+h.w+22&&slot.y>h.y-22&&slot.y<h.y+h.h+22))continue;
        if(allNodes.some(t=>Math.hypot(t.x-slot.x,t.y-slot.y)<130))continue;
        if(chips.some(c=>Math.hypot(c.x-slot.x,c.y-slot.y)<220))continue;
        chips.push({id:`s${s}-chip-${chips.length+1}`,kind:'chip',type:chipTypes[chips.length]||'score',x:slot.x,y:slot.y,r:15});
      }
      if(chips.length<2){
        // 凹槽全部不可用时，退到主通道上的两个固定点，保证每段仍有 2 枚芯片。
        for(const y of [y0+1140,y0+2000]){
          if(chips.length>=2)break;
          if(chips.some(c=>Math.abs(c.y-y)<60))continue;
          chips.push({id:`s${s}-chip-${chips.length+1}`,kind:'chip',type:chipTypes[chips.length]||'score',x:600,y,r:15});
        }
      }
      if(chips.length===2&&chips.every(c=>c.type==='score'))chips[1].type=rng()<.5?'emp':'haste';

      const checkpoints=[
        {id:'entry',x:600,y:y0+200,stage:0},
        {id:'access',x:access.x,y:access.y,stage:1},
        {id:'terminal-a',x:terminalA.x,y:terminalA.y,stage:2},
        {id:'terminal-b',x:terminalB.x,y:terminalB.y,stage:2},
        {id:'power',x:power.x,y:power.y,stage:3}
      ];
      if(stabilizer)checkpoints.push({id:'stabilizer-c',x:stabilizer.x,y:stabilizer.y+44,stage:2});

      const order=s>=1?(s===1?['a','c','b']:shuffle(rng,['a','b','c'])):null;
      const mechanics=order?{type:'sequence',order:[...order],noiseRadius:C.stabilizer.noiseRadius,pulseInterval:C.stabilizer.pulseInterval}:null;

      const zones=L.ZONE_NAMES.map((name,index)=>({
        id:index+1,name,top:y0+index*CHUNK,bottom:y0+(index+1)*CHUNK
      }));

      signs.push({text:`DEPTH ${String(s+1).padStart(2,'0')}`,x:600,y:y0+150});
      signs.push({text:'双数据库',x:600,y:y0+880});
      signs.push({text:'区域电源',x:600,y:y0+1660});

      const chunkWalls=splitIntoChunks(walls,s,y0);
      const data={
        sector:s,y0,seed:`${seed}:sector:${s}`,mirror,tutorial,
        walls,chunks:chunkWalls,hides,terminals,stabilizer,guards,chips,lights,checkpoints,gate,
        mechanics,order,zones,signs,spawn:{x:600,y:y0+200},
        access,terminalA,terminalB,power,
        routeErrors:routeDefs.filter(route=>!routeWalkable(route,walls,16)).map(route=>route.id)
      };
      data.signature=hashString(JSON.stringify({
        t:terminals.map(t=>[t.id,t.x,t.y]),
        h:hides.map(h=>[h.id,h.x,h.y]),
        g:guards.map(g=>[g.id,g.route]),
        c:chips.map(c=>[c.id,c.type,c.x,c.y]),
        m:mechanics&&mechanics.order,
        gate:[gate.y,gate.door.x]
      })).toString(36);
      data.level=null;
      return data;
    }

    function sectorData(s){
      if(sectorCache.has(s)){stats.cacheHits++;return sectorCache.get(s);}
      const data=buildSector(s);
      sectorCache.set(s,data);
      while(sectorCache.size>C.stream.sectorCacheCap){
        let farthest=null,farDistance=-1;
        for(const key of sectorCache.keys()){
          const d=Math.abs(key-focusSector);
          if(d>farDistance){farDistance=d;farthest=key;}
        }
        if(farthest==null||farthest===focusSector)break;
        sectorCache.delete(farthest);
      }
      return data;
    }

    function outerWalls(i){
      const top=i*CHUNK;
      return [
        {id:`outer-left-${i}`,x:20,y:top,w:44,h:CHUNK,kind:'wall',chunkIndex:i},
        {id:`outer-right-${i}`,x:PLAY_RIGHT,y:top,w:44,h:CHUNK,kind:'wall',chunkIndex:i}
      ];
    }

    function chunk(i){
      stats.chunkBuilds++;
      if(!Number.isFinite(i))i=0;
      const s=Math.floor(i/CHUNKS_PER_SECTOR);
      if(s<0)return {index:i,top:i*CHUNK,walls:outerWalls(i)};
      const data=sectorData(s),local=i-s*CHUNKS_PER_SECTOR;
      return {index:i,top:i*CHUNK,walls:[...data.chunks[local],...outerWalls(i)]};
    }

    function rectsNear(y,pad){
      stats.rectsBuilds++;
      const half=Math.max(0,pad||0);
      const from=Math.floor((y-half)/CHUNK),to=Math.floor((y+half)/CHUNK);
      const out=[];
      for(let i=from;i<=to;i++){
        const c=chunk(i);
        for(const wall of c.walls)out.push(wall);
      }
      return out;
    }

    function sectorLevel(s){
      const data=sectorData(s);
      if(data.level)return data.level;
      const level={
        id:`depth-${s+1}`,floor:s+1,depth:s+1,sector:s,seed:data.seed,runSeed:seed,
        walls:data.walls,checkpoints:data.checkpoints.map(c=>({...c})),
        terminals:data.terminals.map(t=>({...t})),
        stabilizers:data.stabilizer?[{...data.stabilizer}]:[],
        chips:data.chips.map(c=>({...c})),hides:data.hides.map(h=>({...h})),
        guards:data.guards.map(g=>({...g,route:g.route.map(p=>[p[0],p[1]])})),
        pods:[],lights:data.lights.map(l=>({...l})),
        gate:{...data.gate,segments:data.gate.segments.map(sg=>({...sg})),door:{...data.gate.door}},
        doors:{},spawn:{...data.spawn},zones:data.zones.map(z=>({...z})),
        mechanics:data.mechanics?{...data.mechanics,order:[...data.mechanics.order]}:null,
        signs:data.signs.map(sg=>({...sg})),
        pathAnchors:{
          spawn:[data.spawn.x,data.spawn.y],
          access:[data.access.x,data.access.y],
          terminalA:[data.terminalA.x,data.terminalA.y],
          terminalB:[data.terminalB.x,data.terminalB.y],
          power:[data.power.x,data.power.y]
        }
      };
      if(data.stabilizer)level.pathAnchors.stabilizerC=[data.stabilizer.x,data.stabilizer.y];
      if(data.tutorial){
        const cfg=C.tutorial;
        const demo=level.guards[cfg.demoGuardIndex]||level.guards[0];
        level.tutorial={duration:cfg.durationSeconds,activeGuards:cfg.activeGuards,hintAt:cfg.hintAt,
          demoGuardId:demo?demo.id:null,demoBlindSeconds:cfg.demoBlindSeconds};
        const defer=new Set(Array.isArray(cfg.deferIndexes)?cfg.deferIndexes:[]);
        level.guards.forEach((g,index)=>{
          if(defer.has(index))g.activateAt=cfg.durationSeconds;
          if(g===demo)g.demo=true;
        });
      }
      data.level=level;
      return level;
    }

    function signature(s){return sectorData(s).signature;}
    function setFocus(s){focusSector=Math.max(0,Math.floor(s));}
    function cacheSize(){return sectorCache.size;}

    return {seed,chunkHeight:CHUNK,sectorHeight:SECTOR,chunksPerSector:CHUNKS_PER_SECTOR,
      chunk,rectsNear,sectorData,sectorLevel,signature,setFocus,cacheSize,stats};
  }

  function routeWalkable(route,walls,radius){
    for(let index=0;index<route.route.length;index++){
      const a=route.route[index],b=route.route[(index+1)%route.route.length];
      const steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/8));
      for(let k=0;k<=steps;k++){
        const x=a[0]+(b[0]-a[0])*k/steps,y=a[1]+(b[1]-a[1])*k/steps;
        if(!walkablePoint(x,y,walls,radius))return false;
      }
    }
    return true;
  }
  function walkablePoint(x,y,walls,radius){
    if(x-radius<38||x+radius>1162)return false;
    return !walls.some(wall=>circleHits(x,y,radius,wall));
  }

  return {createWorld,hashString,rngFor,walkablePoint};
});
