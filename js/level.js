(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory();
  else root.BlackoutLevel=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  // 三个纵向节拍共用同一套区域名；真正的几何与目标由 generator.js 按深度生成。
  const ZONE_NAMES=['突破封锁','双重解锁','最后断电'];

  function createStabilizer(id,x,y){
    return {id:id||'c',kind:'stabilizer',x:x||600,y:y||0,r:32,label:'稳压节点 C',duration:2.6};
  }

  // 仅作为 rules 在缺少世界时的兜底关卡；正式对局始终使用 generator 的分区关卡。
  function createEmptyLevel(){
    return {
      id:'empty',floor:1,depth:1,sector:0,seed:'empty',runSeed:'empty',
      walls:[{id:'run-ceiling',x:20,y:0,w:1160,h:44,kind:'gate'}],
      checkpoints:[{id:'entry',x:600,y:220,stage:0}],
      terminals:[{id:'access',kind:'access',x:600,y:620,r:30,label:'安检接入点',duration:1.4}],
      stabilizers:[],chips:[],hides:[],guards:[],pods:[],lights:[],
      doors:{},spawn:{x:600,y:220},zones:ZONE_NAMES.map((name,index)=>({id:index+1,name,top:index*800,bottom:(index+1)*800})),
      pathAnchors:{spawn:[600,220]},mechanics:null,tutorial:null
    };
  }

  function cloneLevel(level){
    const source=level||createEmptyLevel();
    return {
      ...source,
      walls:source.walls.map(w=>({...w})),
      checkpoints:source.checkpoints.map(c=>({...c})),
      terminals:source.terminals.map(t=>({...t})),
      stabilizers:(source.stabilizers||[]).map(t=>({...t})),
      chips:(source.chips||[]).map(t=>({...t})),
      hides:(source.hides||[]).map(h=>({...h})),
      guards:(source.guards||[]).map(g=>({...g,route:g.route.map(p=>[p[0],p[1]])})),
      pods:(source.pods||[]).map(p=>({...p})),
      lights:(source.lights||[]).map(l=>({...l})),
      gate:source.gate?{...source.gate}:null,
      mechanics:source.mechanics?JSON.parse(JSON.stringify(source.mechanics)):null,
      doors:{...source.doors},spawn:{...source.spawn},zones:source.zones.map(z=>({...z})),
      pathAnchors:Object.fromEntries(Object.entries(source.pathAnchors||{}).map(([k,v])=>[k,[...v]]))
    };
  }

  return {ZONE_NAMES,createStabilizer,createEmptyLevel,cloneLevel};
});
