(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory();
  else root.BlackoutLevel=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function createFixedLevel(){
  // 所有坐标均为世界坐标。矩形墙同时用于渲染、碰撞和视线遮挡。
  const walls=[];
  function wall(id,x,y,w,h,kind='wall'){ walls.push({id,x,y,w,h,kind}); }
  wall('outer-left',20,20,44,3060); wall('outer-right',1136,20,44,3060);
  wall('outer-top',20,20,1160,44); wall('outer-bottom',20,3036,1160,44);
  // 北侧密封门厅与南侧观察廊防线，把可达角色限制在 HUD 与操作区之间。
  wall('north-airlock',20,160,1160,44,'gate'); wall('south-rail',20,2860,1160,28,'gate');

  // 区域一：入口与安检。少量隔离柱，保证初始移动不会立刻被巡逻发现。
  wall('a-pillar-1',270,720,74,74,'pillar'); wall('a-pillar-2',856,720,74,74,'pillar');
  wall('a-pillar-3',270,1110,74,74,'pillar'); wall('a-pillar-4',856,1110,74,74,'pillar');
  wall('a-block-left',110,900,190,46,'cover'); wall('a-block-right',900,900,190,46,'cover');

  // 第一道门：完成安检接入后开启。
  wall('gate-a-left',64,1370,430,54,'gate'); wall('gate-a-right',706,1370,430,54,'gate');
  wall('gate-a-door',494,1362,212,70,'door-a');

  // 区域二：双终端。左右房间各有一条绕行路径，掩体可切断视线。
  wall('b-core-top',470,1540,260,46); wall('b-core-bottom',470,2180,260,46);
  wall('b-left-divider',380,1650,42,210); wall('b-right-divider',778,1880,42,210);
  wall('b-cover-1',180,1640,180,44,'cover'); wall('b-cover-2',840,2050,180,44,'cover');
  wall('b-cover-3',180,2070,150,44,'cover'); wall('b-cover-4',870,1630,150,44,'cover');
  wall('b-pillar-1',560,1780,80,80,'pillar'); wall('b-pillar-2',560,1970,80,80,'pillar');

  // 第二道门：两个终端均完成后开启。
  wall('gate-b-left',64,2300,430,54,'gate'); wall('gate-b-right',706,2300,430,54,'gate');
  wall('gate-b-door',494,2292,212,70,'door-b');

  // 区域三：主电源核心。宽阔对称空间，便于最终潜行与撤离演出。
  wall('c-left-1',210,2480,150,44,'cover'); wall('c-right-1',840,2480,150,44,'cover');
  wall('c-left-2',210,2730,150,44,'cover'); wall('c-right-2',840,2730,150,44,'cover');
  wall('c-core-left',420,2600,70,210,'machine'); wall('c-core-right',710,2600,70,210,'machine');

  const checkpoints=[
    {id:'entry',x:600,y:240,stage:0},
    {id:'access',x:600,y:1270,stage:1},
    {id:'terminal-a',x:260,y:1810,stage:2},
    {id:'terminal-b',x:940,y:1810,stage:2},
    {id:'core',x:600,y:2420,stage:3}
  ];
  const terminals=[
    {id:'access',kind:'access',x:600,y:1270,r:30,label:'安检接入点',duration:1.4},
    {id:'a',kind:'terminal',x:260,y:1810,r:29,label:'终端 A · 左侧数据库',duration:2.2},
    {id:'b',kind:'terminal',x:940,y:2020,r:29,label:'终端 B · 右侧数据库',duration:2.2},
    {id:'power',kind:'power',x:600,y:2700,r:38,label:'AI 总电源',duration:4}
  ];
  // 躲藏区位于对应掩体墙的南侧，避免与墙体碰撞矩形重叠；中心和下缘均可站立。
  const hides=[
    {id:'h1',x:110,y:946,w:190,h:56}, {id:'h2',x:900,y:946,w:190,h:56},
    {id:'h3',x:180,y:2114,w:150,h:56}, {id:'h4',x:870,y:1674,w:150,h:56},
    {id:'h5',x:210,y:2774,w:150,h:56}, {id:'h6',x:840,y:2774,w:150,h:56}
  ];
  const guards=[
    {id:'g1',x:470,y:570,angle:0,route:[[470,570],[730,570],[730,820],[470,820]],speed:92},
    {id:'g2',x:740,y:1120,angle:Math.PI,route:[[740,1120],[470,1120]],speed:86},
    {id:'g3',x:470,y:1610,angle:Math.PI/2,route:[[470,1610],[470,2140]],speed:96},
    {id:'g4',x:740,y:2140,angle:-Math.PI/2,route:[[740,2140],[740,1600]],speed:96},
    {id:'g5',x:600,y:2490,angle:Math.PI/2,route:[[430,2490],[810,2490],[810,2835],[390,2835],[390,2490]],speed:104}
  ];
  const pods=[];
  for(let row=0;row<3;row++) for(let col=0;col<6;col++) pods.push({id:`pod-${row}-${col}`,x:170+col*172,y:2924+row*42,row,open:false});
  const lights=[
    {x:600,y:180,r:280,color:'114,238,220'}, {x:600,y:1240,r:300,color:'80,210,255'},
    {x:260,y:1810,r:230,color:'80,210,255'}, {x:940,y:2020,r:230,color:'80,210,255'},
    {x:600,y:2700,r:330,color:'255,95,104'}
  ];

  const level={
    id:'fixed',floor:1,seed:'fixed-1',fallback:false,
    walls,checkpoints,terminals,hides,guards,pods,lights,
    connector:{id:'south-rail',x:494,y:2852,w:212,h:44,exitY:3090,enterY:3300+250},
    doors:{a:'gate-a-door',b:'gate-b-door'},
    spawn:{x:600,y:250},
    zones:[
      {id:1,name:'区域 01 · 突破封锁',top:64,bottom:1362},
      {id:2,name:'区域 02 · 双重解锁',top:1434,bottom:2292},
      {id:3,name:'区域 03 · 最后断电',top:2362,bottom:3036}
    ],
    // 测试与小地图使用的目标锚点；不作为瞬间移动点。
    pathAnchors:{
      spawn:[600,250],access:[600,1270],
      terminalA:[260,1810],terminalB:[940,2020],
      power:[600,2700]
    }
  };
  return level;
  }
  const fixedLevel=createFixedLevel();
  function createStabilizer(){
    return {id:'c',kind:'stabilizer',x:600,y:2075,r:32,label:'稳压节点 C',duration:2.6};
  }
  function cloneLevel(level){
    const source=level||fixedLevel;
    return {
      ...source,
      walls:source.walls.map(w=>({...w})),
      checkpoints:source.checkpoints.map(c=>({...c})),
      terminals:source.terminals.map(t=>({...t})),
      stabilizers:(source.stabilizers||[]).map(t=>({...t})),
      chips:(source.chips||[]).map(t=>({...t})),
      mechanics:source.mechanics?JSON.parse(JSON.stringify(source.mechanics)):null,
      hides:source.hides.map(h=>({...h})),
      guards:source.guards.map(g=>({...g,route:g.route.map(p=>Array.isArray(p)?[p[0],p[1]]:[p.x,p.y])})),
      pods:source.pods.map(p=>({...p})),
      lights:source.lights.map(l=>({...l})),
      connector:source.connector?{...source.connector}:null,
      doors:{...source.doors},spawn:{...source.spawn},zones:source.zones.map(z=>({...z})),
      pathAnchors:Object.fromEntries(Object.entries(source.pathAnchors||{}).map(([k,v])=>[k,[...v]]))
    };
  }
  return Object.assign(fixedLevel,{createFixedLevel,createStabilizer,cloneLevel});
});
