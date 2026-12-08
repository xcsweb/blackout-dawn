(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory();
  else root.BlackoutConfig=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  return {
    step:1/30,
    world:{w:1200,h:3100},
    player:{radius:15,speed:205,accel:12},
    interaction:{access:1.4,terminal:2.2,power:4.0,range:78},
    guard:{radius:16,speed:105,chaseSpeed:158,vision:285,cosHalf:Math.cos(Math.PI/4),turnRate:2.4,alertGain:34,alertDecay:23,catchDistance:29},
    emp:{charges:2,radius:205,duration:4.2,cooldown:7},
    storage:'blackout-protocol-v1',
    colors:{mint:'#72f6d2',cyan:'#62d9ff',amber:'#ffd36a',danger:'#ff5f68'}
  };
});
