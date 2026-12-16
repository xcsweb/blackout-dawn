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

  // 12 个平面组合循环：任意连续 12 段恰好覆盖 12 个不同的入口/中段/电源模块组合。
  const PLAN_CYCLE=[
    [0,0,0],[1,2,1],[2,1,2],[3,3,0],
    [0,2,2],[1,0,1],[2,3,0],[3,1,2],
    [2,2,1],[0,1,0],[3,2,2],[1,3,1]
  ];
  const LANDMARKS=['双数据库','稳压阵列','数据井','冷却回路','伺服层','黑匣室','隔离舱','维护梯','信标井','残响舱'];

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
  function pick(rng,list){return list[Math.floor(rng()*list.length)%list.length];}
  function overlaps(a,b,pad){
    pad=pad||0;
    return a.x-pad<b.x+b.w&&a.x+a.w+pad>b.x&&a.y-pad<b.y+b.h&&a.y+a.h+pad>b.y;
  }
  function circleHits(x,y,r,rect){
    const nx=Math.max(rect.x,Math.min(x,rect.x+rect.w));
    const ny=Math.max(rect.y,Math.min(y,rect.y+rect.h));
    return (x-nx)*(x-nx)+(y-ny)*(y-ny)<r*r;
  }
  function pointSegment(px,py,ax,ay,bx,by){
    const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy;
    let t=len?((px-ax)*dx+(py-ay)*dy)/len:0;
    t=Math.max(0,Math.min(1,t));
    return Math.hypot(px-(ax+dx*t),py-(ay+dy*t));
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
    const planOrder=shuffle(rngFor(`${seed}:plan-order`),[0,1,2,3,4,5,6,7,8,9,10,11]);
    const stats={sectorBuilds:0,chunkBuilds:0,rectsBuilds:0,cacheHits:0};
    let focusSector=0;

    function buildSector(s){
      stats.sectorBuilds++;
      const y0=s*SECTOR;
      const rng=rngFor(`${seed}:sector:${s}`);
      const tutorial=s===0;
      const offset=hashString(`${seed}:plan-offset`)%PLAN_CYCLE.length;
      const planIndex=planOrder[(s+offset)%PLAN_CYCLE.length];
      const [entryStyle,midStyle,powerStyle]=PLAN_CYCLE[planIndex];
      const mirror=tutorial?false:rng()<.5;
      const walls=[],hides=[],terminals=[],guards=[],chips=[],lights=[],signs=[],nodes=[];
      let wallSeq=0,hideSeq=0;

      const mirrorRect=rect=>({...rect,x:WORLD_W-rect.x-rect.w});
      const mx=x=>mirror?WORLD_W-x:x;
      const point=(x,y)=>({x:mx(x),y});

      function addWall(x,y,w,h,kind,extra){
        const rect=mirrorRect({x,y,w,h});
        walls.push({id:`s${s}-w${wallSeq++}`,x:rect.x,y:rect.y,w:rect.w,h:rect.h,kind:kind||'wall',...(extra||{})});
        return rect;
      }
      function cover(x,y,w,h){
        const rect=addWall(x,y,w,h,'cover');
        hides.push({id:`s${s}-hide-${hideSeq++}`,x:rect.x,y:rect.y+h+4,w:rect.w,h:52});
        return rect;
      }
      function tryCover(x,y,w,h){
        const rect=mirrorRect({x,y,w,h});
        if(walls.some(wall=>overlaps(rect,wall,20)))return false;
        if(hides.some(hide=>overlaps(rect,hide,8)))return false;
        addWall(x,y,w,h,'cover');
        hides.push({id:`s${s}-hide-${hideSeq++}`,x:rect.x,y:rect.y+h+4,w:rect.w,h:52});
        return true;
      }
      function tryPillar(x,y,w,h){
        const rect=mirrorRect({x,y,w,h});
        if(walls.some(wall=>overlaps(rect,wall,18)))return false;
        if(hides.some(hide=>overlaps(rect,hide,6)))return false;
        addWall(x,y,w,h,'pillar');
        return true;
      }
      function nook(side,topY,height){
        height=height||280;
        if(side==='left'){
          addWall(150,topY,246,36,'cover');
          addWall(96,topY+height,234,36,'cover');
        }else{
          addWall(804,topY,246,36,'cover');
          addWall(870,topY+height,234,36,'cover');
        }
      }

      if(tutorial)addWall(20,0,1160,44,'gate');

      // —— 入口模块：4 种房间语法 ——
      if(entryStyle===0){
        cover(150,y0+60,170,40);cover(880,y0+60,170,40);
        addWall(330,y0+260,72,72,'pillar');addWall(798,y0+260,72,72,'pillar');
        cover(150,y0+520,180,44);cover(870,y0+520,180,44);
        cover(150,y0+720,150,40);cover(900,y0+720,150,40);
      }else if(entryStyle===1){
        cover(120,y0+60,200,44);cover(880,y0+60,200,44);
        addWall(360,y0+180,36,220,'wall');addWall(804,y0+180,36,220,'wall');
        cover(150,y0+560,180,44);cover(870,y0+560,180,44);
        addWall(250,y0+700,70,70,'pillar');addWall(880,y0+700,70,70,'pillar');
      }else if(entryStyle===2){
        cover(150,y0+60,170,40);cover(880,y0+60,170,40);
        addWall(96,y0+280,260,44,'cover');addWall(844,y0+280,260,44,'cover');
        addWall(96,y0+420,260,36,'cover');addWall(844,y0+420,260,36,'cover');
        cover(150,y0+600,160,44);cover(890,y0+600,160,44);
        addWall(420,y0+680,72,72,'pillar');addWall(708,y0+680,72,72,'pillar');
      }else{
        cover(120,y0+60,190,44);cover(890,y0+60,190,44);
        addWall(420,y0+140,32,220,'wall');addWall(748,y0+140,32,220,'wall');
        addWall(420,y0+360,360,32,'wall');
        cover(150,y0+560,180,44);cover(870,y0+560,180,44);
        cover(300,y0+710,150,40);cover(750,y0+710,150,40);
      }

      // —— 中段模块：4 种凹室/机柜/回廊语法 ——
      if(midStyle===0){
        nook('left',y0+900,280);nook('right',y0+900,280);
        addWall(560,y0+960,80,80,'pillar');addWall(560,y0+1160,80,80,'pillar');
        cover(150,y0+1240,170,40);cover(880,y0+1240,170,40);
      }else if(midStyle===1){
        addWall(200,y0+940,260,60,'machine');addWall(740,y0+940,260,60,'machine');
        addWall(200,y0+1120,260,60,'machine');addWall(740,y0+1120,260,60,'machine');
        cover(150,y0+1300,180,44);cover(870,y0+1300,180,44);
        addWall(560,y0+1460,80,80,'pillar');
      }else if(midStyle===2){
        nook('left',y0+860,260);nook('right',y0+1080,240);
        addWall(560,y0+1080,80,80,'pillar');
        cover(150,y0+1320,170,40);cover(880,y0+1400,170,40);
      }else{
        addWall(330,y0+900,32,260,'wall');addWall(838,y0+900,32,260,'wall');
        addWall(330,y0+900,180,32,'wall');addWall(690,y0+900,180,32,'wall');
        cover(150,y0+1220,160,40);cover(890,y0+1220,160,40);
        addWall(560,y0+1100,80,80,'pillar');
      }

      // 稳压节点所在的下段：按中段语法变化，不再每段固定一个凹室。
      if(!tutorial){
        if(midStyle===0){
          nook(rng()<.5?'left':'right',y0+1360,180);
        }else if(midStyle===1){
          cover(150,y0+1360,170,40);cover(880,y0+1360,170,40);
        }else if(midStyle===2){
          addWall(400,y0+1360,220,32,'wall');
          addWall(580,y0+1540,220,32,'wall');
        }else{
          nook('left',y0+1360,180);
          cover(880,y0+1360,170,40);
        }
      }else{
        cover(150,y0+1420,170,40);
      }

      // —— 电源模块：4 种机房/核心笼/横梁语法 ——
      if(powerStyle===0){
        cover(170,y0+1680,180,44);cover(850,y0+1680,180,44);
        addWall(400,y0+1840,75,220,'machine');addWall(725,y0+1840,75,220,'machine');
        cover(170,y0+2120,150,40);cover(880,y0+2120,150,40);
      }else if(powerStyle===1){
        cover(150,y0+1680,180,44);cover(870,y0+1680,180,44);
        addWall(180,y0+1820,260,80,'machine');addWall(760,y0+1820,260,80,'machine');
        addWall(180,y0+1970,260,80,'machine');addWall(760,y0+1970,260,80,'machine');
        cover(150,y0+2120,160,40);cover(890,y0+2120,160,40);
      }else if(powerStyle===2){
        cover(150,y0+1680,180,44);cover(870,y0+1680,180,44);
        addWall(470,y0+1800,80,230,'machine');addWall(650,y0+1800,80,230,'machine');
        addWall(470,y0+2030,80,32,'wall');addWall(650,y0+2030,80,32,'wall');
        cover(150,y0+2120,150,40);cover(880,y0+2120,150,40);
      }else{
        cover(150,y0+1680,180,44);cover(870,y0+1680,180,44);
        addWall(96,y0+1860,320,36,'cover');addWall(784,y0+1860,320,36,'cover');
        addWall(420,y0+2010,90,130,'machine');addWall(690,y0+2010,90,130,'machine');
        cover(150,y0+2120,150,40);cover(880,y0+2120,150,40);
      }

      // 种子化附加掩体/散柱：同一平面在不同种子下也不会完全一样。
      const extraEntry=[[120,y0+180],[900,y0+180],[250,y0+400],[760,y0+400],[120,y0+660],[900,y0+660]];
      const extraMid=[[120,y0+860],[880,y0+860],[380,y0+1280],[620,y0+1280],[120,y0+1580],[880,y0+1580]];
      const extraPower=[[120,y0+1720],[880,y0+1720],[300,y0+2100],[760,y0+2100]];
      const extraPool=shuffle(rng,[...extraEntry,...extraMid,...extraPower]);
      let extras=0;
      for(const [x,y] of extraPool){
        if(extras>=2+Math.floor(rng()*2))break;
        if(tryCover(x,y,170,40))extras++;
      }
      const pillarSlots=shuffle(rng,[[300,y0+240],[830,y0+240],[300,y0+1520],[830,y0+1520],[300,y0+1760],[830,y0+1760]]);
      for(const [x,y] of pillarSlots)if(rng()<.65&&tryPillar(x,y,70,70))break;

      // 清掉被后建墙体压住或中心不可站立的掩体点，保证每个保留的掩体都能真正进入。
      for(let index=hides.length-1;index>=0;index--){
        const hide=hides[index],cx=hide.x+hide.w/2,cy=hide.y+hide.h/2;
        const blocked=!walkablePoint(cx,cy,walls,12)||walls.some(wall=>overlaps(hide,wall,-6));
        if(blocked)hides.splice(index,1);
      }

      // —— 节点槽位：多候选 + 可行走扫描，不再只有固定三点 ——
      const gate={
        sector:s,y0,y:y0+2240,exitY:y0+2320,centerX:600,
        segments:[{x:64,y:y0+2240,w:430,h:54,side:'left'},{x:706,y:y0+2240,w:430,h:54,side:'right'}],
        door:{x:494,y:y0+2232,w:212,h:70}
      };
      addWall(64,y0+2240,430,54,'gate',{gate:true});
      addWall(706,y0+2240,430,54,'gate',{gate:true});
      walls.push({id:`s${s}-gate-door`,x:494,y:y0+2232,w:212,h:70,kind:'gateDoor',gateDoor:true,sector:s,gate:true});

      function nodeFree(x,y,radius){
        if(!walkablePoint(x,y,walls,radius+6))return false;
        if(hides.some(hide=>x+radius>hide.x-4&&x-radius<hide.x+hide.w+4&&y+radius>hide.y-4&&y-radius<hide.y+hide.h+4))return false;
        return !nodes.some(node=>Math.hypot(node.x-x,node.y-y)<node.r+radius+42);
      }
      function placeNode(candidates,radius,region,fallback){
        for(const [cx,cy] of candidates){
          const p=point(cx,cy);
          if(nodeFree(p.x,p.y,radius))return p;
        }
        for(let y=region.y0;y<=region.y1;y+=24){
          for(let x=region.x0;x<=region.x1;x+=24){
            const p=point(x,y);
            if(nodeFree(p.x,p.y,radius))return p;
          }
        }
        return point(fallback[0],fallback[1]);
      }

      const accessPoint=placeNode(
        shuffle(rng,[[600,y0+600],[460,y0+600],[740,y0+600],[520,y0+640],[680,y0+560],[600,y0+540]]),
        30,{x0:180,x1:1020,y0:y0+520,y1:y0+700},[600,y0+600]);
      const access={id:'access',kind:'access',x:accessPoint.x,y:accessPoint.y,r:30,label:'安检接入点',duration:1.4};
      terminals.push(access);nodes.push(access);

      const aPoint=placeNode(shuffle(rng,[[250,y0+1040],[230,y0+1000],[270,y0+1100],[180,y0+1060],[310,y0+1040]]),
        29,{x0:120,x1:380,y0:y0+900,y1:y0+1200},[250,y0+1040]);
      const bPoint=placeNode(shuffle(rng,[[950,y0+1040],[970,y0+1000],[930,y0+1100],[1020,y0+1060],[890,y0+1040]]),
        29,{x0:820,x1:1080,y0:y0+900,y1:y0+1200},[950,y0+1040]);
      const terminalA={id:'a',kind:'terminal',x:aPoint.x,y:aPoint.y,r:29,label:'终端 A · 数据库',duration:2.2};
      const terminalB={id:'b',kind:'terminal',x:bPoint.x,y:bPoint.y,r:29,label:'终端 B · 数据库',duration:2.2};
      terminals.push(terminalA,terminalB);nodes.push(terminalA,terminalB);

      let stabilizer=null;
      if(!tutorial){
        const cPoint=placeNode(shuffle(rng,[[250,y0+1450],[950,y0+1450],[600,y0+1450],[360,y0+1480],[840,y0+1480],[220,y0+1500],[980,y0+1500]]),
          32,{x0:150,x1:1050,y0:y0+1360,y1:y0+1580},[600,y0+1450]);
        stabilizer={...L.createStabilizer('c',cPoint.x,cPoint.y)};
        nodes.push(stabilizer);
      }

      const powerPoint=placeNode(shuffle(rng,[[600,y0+1930],[600,y0+1970],[520,y0+1940],[680,y0+1940],[560,y0+1990],[640,y0+1990]]),
        38,{x0:460,x1:740,y0:y0+1860,y1:y0+2060},[600,y0+1950]);
      const power={id:'power',kind:'power',x:powerPoint.x,y:powerPoint.y,r:38,label:'AI 总电源',duration:4};
      terminals.push(power);nodes.push(power);

      lights.push({x:access.x,y:access.y,r:300,color:'80,210,255'});
      lights.push({x:terminalA.x,y:terminalA.y,r:230,color:'80,210,255'});
      lights.push({x:terminalB.x,y:terminalB.y,r:230,color:'80,210,255'});
      if(stabilizer)lights.push({x:stabilizer.x,y:stabilizer.y,r:190,color:'120,210,220'});
      lights.push({x:power.x,y:power.y,r:330,color:C.colors.powerLightRgb});

      // —— 芯片：多候选 + 全段扫描兜底 ——
      const chipTypes=['score',rng()<.5?'emp':'haste'];
      function chipFree(x,y){
        if(!walkablePoint(x,y,walls,15))return false;
        if(hides.some(h=>x>h.x-24&&x<h.x+h.w+24&&y>h.y-24&&y<h.y+h.h+24))return false;
        if(nodes.some(node=>Math.hypot(node.x-x,node.y-y)<130))return false;
        return !chips.some(chip=>Math.hypot(chip.x-x,chip.y-y)<220);
      }
      const chipCandidates=[[600,y0+1080],[360,y0+1600],[840,y0+1600],[600,y0+1300],[520,y0+2060],[680,y0+2060],[600,y0+1500],[250,y0+1700],[950,y0+1700]];
      for(const [x,y] of shuffle(rng,chipCandidates)){
        if(chips.length>=2)break;
        const p=point(x,y);
        if(!chipFree(p.x,p.y))continue;
        chips.push({id:`s${s}-chip-${chips.length+1}`,kind:'chip',type:chipTypes[chips.length]||'score',x:p.x,y:p.y,r:15});
      }
      if(chips.length<2){
        for(let y=y0+900;y<y0+2160&&chips.length<2;y+=60){
          for(let x=150;x<=1050&&chips.length<2;x+=60){
            const p=point(x,y);
            if(chipFree(p.x,p.y))chips.push({id:`s${s}-chip-${chips.length+1}`,kind:'chip',type:chipTypes[chips.length]||'score',x:p.x,y:p.y,r:15});
          }
        }
      }
      if(chips.length===2&&chips.every(chip=>chip.type==='score'))chips[1].type=rng()<.5?'emp':'haste';

      // —— 守卫路线：模板 + 起点旋转/反向/种子偏移，生成多种巡逻序列 ——
      const routeBases=[
        {id:'entry-loop',group:0,pts:[[450,y0+360],[750,y0+360],[750,y0+700],[450,y0+700]]},
        {id:'entry-sweep',group:0,pts:[[150,y0+190],[1050,y0+190]]},
        {id:'entry-left-lane',group:0,pts:[[220,y0+90],[220,y0+760]]},
        {id:'entry-right-lane',group:0,pts:[[980,y0+90],[980,y0+760]]},
        {id:'mid-nook-left',group:1,pts:[[190,y0+960],[320,y0+960],[320,y0+1120],[190,y0+1120]]},
        {id:'mid-nook-right',group:1,pts:[[880,y0+960],[1010,y0+960],[1010,y0+1120],[880,y0+1120]]},
        {id:'mid-centre',group:1,pts:[[520,y0+880],[520,y0+1520]]},
        {id:'mid-offset',group:1,pts:[[680,y0+880],[680,y0+1520]]},
        {id:'mid-cross',group:1,pts:[[440,y0+1560],[760,y0+1560]]},
        {id:'mid-left-corridor',group:1,pts:[[180,y0+900],[180,y0+1520]]},
        {id:'mid-right-corridor',group:1,pts:[[1020,y0+900],[1020,y0+1520]]},
        {id:'power-loop',group:2,pts:[[520,y0+2090],[680,y0+2090],[680,y0+2170],[520,y0+2170]]},
        {id:'power-sweep',group:2,pts:[[260,y0+2180],[940,y0+2180]]},
        {id:'power-lane',group:2,pts:[[500,y0+1780],[500,y0+2100]]},
        {id:'power-top',group:2,pts:[[150,y0+1780],[1050,y0+1780]]}
      ];
      const candidateRoutes=[];
      const seenRoutes=new Set();
      const fallbackBases=[
        {id:'entry-fallback',group:0,pts:[[470,y0+775],[730,y0+775]]},
        {id:'mid-fallback',group:1,pts:[[440,y0+1560],[560,y0+1560]]},
        {id:'power-fallback',group:2,pts:[[150,y0+1780],[1050,y0+1780]]}
      ];
      for(const base of fallbackBases){
        const mapped=base.pts.map(([x,y])=>point(x,y)).map(p=>({x:p.x,y:p.y}));
        const key=mapped.map(p=>`${Math.round(p.x)},${Math.round(p.y)}`).join('|');
        if(seenRoutes.has(key))continue;
        seenRoutes.add(key);
        candidateRoutes.push({base:base.id,group:base.group,route:mapped,speed:92});
      }
      for(const base of routeBases){
        const rotations=base.pts.length>2?[0,1,2]:[0];
        for(const rotation of rotations){
          for(const reverse of [false,true]){
            const offsetX=pick(rng,[-30,0,30]),offsetY=pick(rng,[-40,0,40]);
            const points=base.pts.map((_,index)=>base.pts[(index+rotation)%base.pts.length]);
            const ordered=reverse?[...points].reverse():points;
            const mapped=ordered.map(([x,y])=>point(x+offsetX,y+offsetY)).map(p=>({x:p.x,y:p.y}));
            const key=mapped.map(p=>`${Math.round(p.x)},${Math.round(p.y)}`).join('|');
            if(seenRoutes.has(key))continue;
            seenRoutes.add(key);
            candidateRoutes.push({base:base.id,group:base.group,route:mapped,speed:88+Math.floor(rng()*16)});
          }
        }
      }
      const routeCamps=route=>nodes.some(node=>{
        for(let i=0;i<route.length;i++){
          const a=route[i],b=route[(i+1)%route.length];
          if(pointSegment(node.x,node.y,a.x,a.y,b.x,b.y)<(C.interaction.range+16))return true;
        }
        return false;
      });
      const validRoutes=candidateRoutes.filter(route=>route.route.length>=2&&
        routeWalkable({route:route.route.map(p=>[p.x,p.y])},walls,16)&&!routeCamps(route.route));
      // 极端平面下固定锚点可能全部被墙挡住：在对应 800px 块里扫描一条可用横向巡逻带兜底。
      function laneRoute(group,yFrom,yTo){
        for(let y=yFrom;y<=yTo;y+=20){
          let start=null;
          for(let x=100;x<=1100;x+=10){
            const open=walkablePoint(x,y,walls,16);
            if(open&&start==null)start=x;
            if((!open||x>=1100)&&start!=null){
              const end=open?x:x-10;
              if(end-start>=140){
                const route=[{x:start+20,y},{x:end-20,y}];
                if(!routeCamps(route))return {base:`auto-lane-${group}`,group,route,speed:90};
              }
              start=null;
            }
            if(!open)start=null;
          }
        }
        return null;
      }
      const laneRanges=[[0,y0+100,y0+760],[1,y0+820,y0+1580],[2,y0+1640,y0+2200]];
      for(const [group,yFrom,yTo] of laneRanges){
        if(validRoutes.some(route=>route.group===group))continue;
        const lane=laneRoute(group,yFrom,yTo);
        if(lane)validRoutes.push(lane);
      }
      const wanted=tutorial?5:Math.min(C.arcade.maxGuards,4+Math.ceil(s/2));
      const byGroup=[0,1,2].map(group=>shuffle(rng,validRoutes.filter(route=>route.group===group)));
      const chosen=[];
      if(tutorial){const demo=validRoutes.find(route=>route.base==='entry-loop');if(demo)chosen.push(demo);}
      for(const list of byGroup)if(list.length&&!chosen.includes(list[0]))chosen.push(list[0]);
      for(const route of shuffle(rng,validRoutes)){
        if(chosen.length>=wanted)break;
        if(!chosen.includes(route))chosen.push(route);
      }
      const speedScale=1+Math.min(C.arcade.maxSpeedBonus,Math.max(0,s)*.035);
      chosen.slice(0,wanted).forEach((route,index)=>{
        guards.push({id:`g${index+1}`,x:route.route[0].x,y:route.route[0].y,angle:0,
          route:route.route.map(p=>[p.x,p.y]),speed:route.speed*speedScale,_routeId:route.base});
      });

      const checkpoints=[
        {id:'entry',x:mx(600),y:y0+180,stage:0},
        {id:'access',x:access.x,y:access.y,stage:1},
        {id:'terminal-a',x:terminalA.x,y:terminalA.y,stage:2},
        {id:'terminal-b',x:terminalB.x,y:terminalB.y,stage:2},
        {id:'power',x:power.x,y:power.y,stage:3}
      ];
      if(stabilizer)checkpoints.push({id:'stabilizer-c',x:stabilizer.x,y:stabilizer.y+44,stage:2});

      const order=s>=1?(s===1?['a','c','b']:shuffle(rng,['a','b','c'])):null;
      const mechanics=order?{type:'sequence',order:[...order],noiseRadius:C.stabilizer.noiseRadius,pulseInterval:C.stabilizer.pulseInterval}:null;

      const zones=L.ZONE_NAMES.map((name,index)=>({id:index+1,name,top:y0+index*CHUNK,bottom:y0+(index+1)*CHUNK}));
      signs.push({text:`DEPTH ${String(s+1).padStart(2,'0')}`,x:600,y:y0+150});
      const landmarks=shuffle(rng,LANDMARKS);
      signs.push({text:landmarks[0],x:pick(rng,[420,600,780]),y:y0+pick(rng,[860,900,940])});
      signs.push({text:landmarks[1],x:pick(rng,[420,600,780]),y:y0+pick(rng,[1640,1680,1720])});

      const chunkWalls=splitIntoChunks(walls,s,y0);
      const layoutKey=hashString(walls.map(wall=>[wall.x,wall.y,wall.w,wall.h,wall.kind].join(',')).sort().join('|')).toString(36);
      const data={
        sector:s,y0,seed:`${seed}:sector:${s}`,mirror,tutorial,plan:{entry:entryStyle,mid:midStyle,power:powerStyle},slot:planIndex,
        walls,chunks:chunkWalls,hides,terminals,stabilizer,guards,chips,lights,checkpoints,gate,
        mechanics,order,zones,signs,spawn:{x:mx(600),y:y0+180},
        access,terminalA,terminalB,power,layoutKey,
        routeErrors:candidateRoutes.filter(route=>!routeWalkable({route:route.route.map(p=>[p.x,p.y])},walls,16)).length
      };
      data.signature=hashString(JSON.stringify({
        l:layoutKey,t:terminals.map(t=>[t.id,t.x,t.y]),
        h:hides.map(h=>[h.id,h.x,h.y]),g:guards.map(g=>[g.id,g.route]),
        c:chips.map(c=>[c.id,c.type,c.x,c.y]),m:mechanics&&mechanics.order,gate:[gate.y,gate.door.x]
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
        for(const wall of chunk(i).walls)out.push(wall);
      }
      return out;
    }

    function sectorLevel(s){
      const data=sectorData(s);
      if(data.level)return data.level;
      const level={
        id:`depth-${s+1}`,floor:s+1,depth:s+1,sector:s,seed:data.seed,runSeed:seed,
        plan:data.plan,layoutKey:data.layoutKey,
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
          spawn:[data.spawn.x,data.spawn.y],access:[data.access.x,data.access.y],
          terminalA:[data.terminalA.x,data.terminalA.y],terminalB:[data.terminalB.x,data.terminalB.y],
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
        level.guards.forEach((guard,index)=>{
          if(defer.has(index))guard.activateAt=cfg.durationSeconds;
          if(guard===demo)guard.demo=true;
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
