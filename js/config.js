(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory();
  else root.BlackoutConfig=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  return {
    step:1/30,
    world:{w:1200,h:3100,grid:48},
    player:{radius:15,speed:205,accel:12},
    interaction:{access:1.4,terminal:2.2,stabilizer:2.6,power:4.0,range:78},
    stabilizer:{noiseRadius:255,firstPulse:.18,pulseInterval:1.15,investigateTime:5.5},
    arcade:{base:{access:100,node:250,power:800,chip:200},comboStep:2,comboBonus:.5,maxMultiplier:3,
      parSeconds:115,parPerRound:4,timeBonusPerSecond:10,ghostBase:500,ghostPerRound:100,
      maxGuards:8,maxSpeedBonus:.35,roundIntroSeconds:2.4},
    continuous:{segmentSpacing:3090,segmentHeight:3100,crossingY:3120,returnY:-220,connectorTop:-280,restoreBehind:300},
    deck:{top:64,bottom:3036,left:64,right:1136,gridOrigin:64,
      gradient:[[0,'#0d1c25'],[.74,'#0f1b23'],[.87,'#111820']],
      threshold:{x:494,y:2888,w:212,h:44,fill:'#0a151d',stroke:'rgba(126,224,226,.22)',openStroke:'rgba(114,246,210,.5)'},
      shaft:{x:500,y:2932,w:200,h:104,continuousBottom:3280,grid:24,fill:'#081319',gridColor:'rgba(98,217,255,.07)',edge:'rgba(98,217,255,.2)'},
      cable:{y:2950,h:22,left:[96,470],right:[730,1104],fill:'rgba(6,16,22,.4)',edge:'rgba(106,222,222,.14)'},
      lamps:{points:[[300,2962],[900,2962]],r:150,color:'80,210,255',alpha:.055},
      arrows:{x:600,ys:[2952,2974,2996],alphas:[.28,.2,.13],half:40,depth:14},
      cryo:{x:600,y:2910,cols:6,rows:3,cell:9,gap:3,start:.35,rowGap:.42},
      gate:{leftStart:20,leftEnd:494,rightStart:706,rightEnd:1180,postW:10,postH:32,postFill:'#253c47'}},
    chips:{empAmount:1,empOverflowScore:100,hasteMultiplier:1.25,hasteSeconds:5},
    hunt:{pathingFloor:3,contestFloor:5,maxContesters:1,aiSpeedMultiplier:1.18,aiHasteSeconds:4,
      repathSeconds:1.1,stuckSeconds:1.25,stuckDistance:8,repathCooldown:1.6,contestRepathSeconds:1.4},
    guard:{radius:16,speed:105,chaseSpeed:158,vision:285,chaseVision:1.18,cosHalf:Math.cos(Math.PI/4),turnRate:2.4,alertGain:34,alertDecay:23,catchDistance:29,visionRays:36},
    emp:{charges:2,radius:205,duration:4.2,cooldown:7},
    camera:{minZoom:.5,maxZoom:1.05,visionPadding:40,follow:10,focusRatio:.42,hudGap:110,failMinZoom:.48,failCardFallbackRatio:.55,
      failMargin:22,failTopPad:12,failFramePad:34,threatMargin:14,threatFramePad:26,threatMinZoom:.34,
      patrolViewPad:12,patrolFramePad:22,patrolMinZoom:.28,edgeFade:18,
      centerLock:true,playBottomRatio:.8,playAreaPad:8,centerMargin:12,centerBodyPad:24,
      centerMinZoom:.48,centerChaseMinZoom:.45,coneEdgeFade:28,sceneLabelMinPx:10,
      failShortHeight:700,failShortMinZoom:.4,failCorePad:40,failBottomGap:6},
    alertSoft:{resetMin:70,resetMax:80,graceSeconds:2.2,invulnSeconds:1,empLockSeconds:1.2,
      firstHealthCost:1,secondHealthCost:2,exposeRadius:560,exposeSearchSeconds:5.5},
    tutorial:{enabled:true,durationSeconds:20,activeGuards:3,demoGuardIndex:0,deferIndexes:[1,4],hintAt:3.8,demoBlindSeconds:2.2},
    storage:'blackout-protocol-v1',
    colors:{mint:'#72f6d2',cyan:'#62d9ff',amber:'#ffd36a',danger:'#ff5f68'}
  };
});
