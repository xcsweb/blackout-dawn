(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory(require('./config.js'),require('./level.js'),require('./rules.js'));
  else root.BlackoutRenderer=factory(root.BlackoutConfig,root.BlackoutLevel,root.BlackoutRules);
})(typeof globalThis!=='undefined'?globalThis:this,function(C,L,R){
  'use strict';
  const TAU=Math.PI*2;
  function rr(ctx,x,y,w,h,r){r=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
  function circle(ctx,x,y,r){ctx.beginPath();ctx.arc(x,y,r,0,TAU);}
  function hexA(hex,a){const n=parseInt(hex.slice(1),16);return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`;}

  class Renderer{
    constructor(canvas){
      this.canvas=canvas;this.ctx=canvas.getContext('2d');this.W=390;this.H=844;this.dpr=1;this.time=0;
      this.camera={x:600,y:420,zoom:1};this.focusY=null;this.particles=[];this.floatingTexts=[];this.shake=0;this.terrain=null;this.terrainKey='';this.cinematicTime=0;this.worldBounds=null;
      this.renderTime=0;this.interpolation=1;this.playerRender={x:600,y:250,angle:-Math.PI/2};this.guardRender=new Map();this.lastState=null;
      this.lightingMode='warning';this.powerCenter={x:600,y:2700};this.podRows=[0,1,2].map(()=>({open:false,waking:false}));
      this.resize();
    }
    resize(){
      const vw=globalThis.innerWidth||390,vh=globalThis.innerHeight||844;
      this.W=Math.min(vw,520);this.H=vh;this.dpr=Math.min(globalThis.devicePixelRatio||1,2);
      const stage=globalThis.document&&globalThis.document.getElementById('stage');
      if(stage){stage.style.width=this.W+'px';stage.style.height=this.H+'px';}
      this.canvas.width=Math.round(this.W*this.dpr);this.canvas.height=Math.round(this.H*this.dpr);
      this.canvas.style.width=this.W+'px';this.canvas.style.height=this.H+'px';
      this.ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
      // 视野锥必须整段落在屏幕内：按画布宽度和守卫视距反推缩放，避免屏外发现。
      this.baseZoom=this.fitZoom();
      this.camera.zoom=this.baseZoom;
      this.clampCamera();
    }
    fitZoom(){
      const cfg=C.camera||{},span=C.guard.vision*(C.guard.chaseVision||1)+(cfg.visionPadding||0);
      const fit=this.W/Math.max(1,span*2);
      return Math.max(cfg.minZoom||.5,Math.min(cfg.maxZoom||1,fit));
    }
    playArea(hudBottom){
      // 可视游玩区域：HUD 下沿到摇杆/EMP 所在底部操作区之间，玩家固定在其中点。
      const cfg=C.camera||{};
      let controlTop=0;
      if(globalThis.document){
        for(const selector of ['.joystick','.action-cluster']){
          const el=globalThis.document.querySelector(selector);
          if(!el||el.classList.contains('hidden'))continue;
          const rect=el.getBoundingClientRect();
          if(rect.height>0&&rect.top>hudBottom+40)controlTop=controlTop?Math.min(controlTop,rect.top):rect.top;
        }
      }
      if(!controlTop||controlTop<=hudBottom+80)controlTop=this.H*(cfg.playBottomRatio||.8);
      const pad=cfg.playAreaPad||8;
      return {bottom:controlTop-pad,center:(hudBottom+controlTop)/2};
    }
    focus(x,y,snap){if(snap){this.camera.x=x;this.camera.y=y;this.camera.zoom=this.baseZoom||this.fitZoom();this.playerRender={x,y};this.guardRender.clear();this.lastState=null;}this.clampCamera();}
    interpolatePosition(entity,alpha){
      const x=Number.isFinite(entity.prevX)?entity.prevX:entity.x,y=Number.isFinite(entity.prevY)?entity.prevY:entity.y;
      // 瞬移、检查点重置或加载新楼层时不做跨地图补间。
      if(Math.hypot(entity.x-x,entity.y-y)>180)return {x:entity.x,y:entity.y};
      return {x:x+(entity.x-x)*alpha,y:y+(entity.y-y)*alpha};
    }
    updateRenderTransform(state,dt,alpha){
      const p=state.player,sameState=this.lastState===state;
      this.playerRender=sameState?this.interpolatePosition(p,alpha):{x:p.x,y:p.y};
      const positions=new Map();
      for(const g of state.guards){
        const pos=sameState?this.interpolatePosition(g,alpha):{x:g.x,y:g.y};
        positions.set(g.id,pos);
      }
      this.guardRender=positions;this.lastState=state;
      return this.playerRender;
    }
    clampCamera(state){
      // camera.x/y 是世界坐标；focusY 是屏幕像素。两者不能直接相减。
      const failed=!!(state&&state.status==='failed');
      let z=this.camera.zoom||1;
      let hudBottom=0;
      if(globalThis.document){
        const hud=globalThis.document.querySelector('.top-hud');
        if(hud&&hud.getBoundingClientRect().height>0)hudBottom=hud.getBoundingClientRect().bottom;
      }
      let focusY;
      if(failed){
        // 失败复盘：以玩家、发现者和它画出来的视野锥为一个整体取景，卡片上方完整展示。
        const cfg=C.camera||{},margin=cfg.failMargin||14,topPad=cfg.failTopPad||12,gap=cfg.failBottomGap||6;
        let cardTop=this.H*(cfg.failCardFallbackRatio||.55);
        if(globalThis.document){
          const card=globalThis.document.querySelector('#fail-screen:not(.hidden) .modal-card');
          if(card&&card.getBoundingClientRect().height>0)cardTop=card.getBoundingClientRect().top;
        }
        const available=Math.max(140,cardTop-hudBottom-topPad);
        const info=state.failInfo||{},p=state.player;
        const guard=info.guardId?state.guards.find(g=>g.id===info.guardId):null;
        const core=[{x:p.x,y:p.y}];
        if(guard){
          core.push({x:guard.x,y:guard.y});
        }else if(Number.isFinite(info.guardX)&&Number.isFinite(info.guardY)){
          core.push({x:info.guardX,y:info.guardY});
        }
        const pts=[...core];
        if(guard)for(const ray of R.visionRays(state,guard,32))pts.push({x:ray.x,y:ray.y});
        const framePad=cfg.failFramePad||34,corePad=cfg.failCorePad||40,short=this.H<=(cfg.failShortHeight||700);
        const minZoom=short?(cfg.failShortMinZoom||.4):(cfg.failMinZoom||.48);
        const boundsOf=list=>{let a=Infinity,b=-Infinity,c=Infinity,d=-Infinity;for(const pt of list){a=Math.min(a,pt.x);b=Math.max(b,pt.x);c=Math.min(c,pt.y);d=Math.max(d,pt.y);}return {minX:a,maxX:b,minY:c,maxY:d};};
        const union=boundsOf(pts),center=boundsOf(core);
        union.minX-=framePad;union.maxX+=framePad;union.minY-=framePad;union.maxY+=framePad;
        center.minX-=corePad;center.maxX+=corePad;center.minY-=corePad;center.maxY+=corePad;
        const unionW=Math.max(1,union.maxX-union.minX),unionH=Math.max(1,union.maxY-union.minY);
        const coreW=Math.max(1,center.maxX-center.minX),coreH=Math.max(1,center.maxY-center.minY);
        const fitUnion=Math.min((this.W-margin*2)/unionW,(available-margin*2)/unionH);
        const fitCore=Math.min((this.W-margin*2)/coreW,(available-gap*2)/coreH);
        z=Math.max(minZoom,Math.min(this.baseZoom||z,fitUnion));
        // 视野锥放不下时，优先保证玩家标记和发现者本体完整落在卡片上方。
        if(fitUnion<z-1e-9&&fitCore<z)z=Math.max(minZoom,fitCore);
        const useCore=fitUnion<z-1e-9;
        const box=useCore?center:union;
        const boxH=(box.maxY-box.minY)*z,boxCenterY=(box.minY+box.maxY)/2;
        const topLimit=hudBottom+topPad,bottomLimit=cardTop-gap;
        let centerScreen;
        if(useCore){
          centerScreen=topLimit+boxH/2;
          if(centerScreen>bottomLimit-boxH/2)centerScreen=(topLimit+bottomLimit)/2;
        }else{
          centerScreen=Math.max(topLimit+boxH/2,Math.min(bottomLimit-boxH/2,(topLimit+bottomLimit)/2));
        }
        // 无论整体锥体怎么摆，都再夹一次玩家/发现者核心区，保证玩家标记顶部和发现者本体不被切。
        const coreTop=(center.minY-boxCenterY)*z,coreBottom=(center.maxY-boxCenterY)*z;
        const minCenter=topLimit-coreTop,maxCenter=bottomLimit-coreBottom;
        centerScreen=minCenter<=maxCenter?Math.max(minCenter,Math.min(maxCenter,centerScreen)):(topLimit+bottomLimit)/2;
        focusY=hudBottom+topPad+available*.5;
        this.camera.zoom=z;
        this.camera.x=(box.minX+box.maxX)/2;
        this.camera.y=boxCenterY-(centerScreen-focusY)/z;
      }else{
        // 正常游戏时缩放由 draw 里的威胁取景平滑给出，这里不再强制回到基础缩放。
        z=this.camera.zoom||this.baseZoom||1;
        const area=this.playArea(hudBottom);
        this.playBottom=area.bottom;
        focusY=area.center;
      }
      focusY=failed?Math.max(hudBottom+20,Math.min(this.H*.6,focusY)):Math.max(this.H*.3,Math.min(this.H*.62,focusY));
      this.focusY=focusY;this.hudBottom=hudBottom;
      if(failed)return;
      if(C.camera.centerLock!==false&&state&&!state.won){
        // 常态镜头锁定玩家：不再为锥体或包围盒做任何横向/纵向平移。
        const anchor=this.playerRender||state.player;
        this.camera.x=anchor.x;this.camera.y=anchor.y;
        return;
      }
      const halfW=this.W/(2*z),bottom=(this.H-focusY)/z;
      const bounds=this.worldBounds||{top:0,bottom:C.world.h};
      // 顶部允许镜头多走一点，让世界顶端停在 HUD 下沿而不是屏幕顶端，避免玩家贴墙时被 HUD 盖住。
      const hudInset=Math.max(0,focusY-hudBottom)/z;
      const minX=halfW,maxX=C.world.w-halfW;
      this.camera.x=minX>maxX?C.world.w/2:Math.max(minX,Math.min(maxX,this.camera.x));
      let minY=bounds.top+hudInset;
      // 玩家在正常楼层时不要把镜头拉出世界顶端，避免 HUD 下方露出黑边。
      if(!failed&&state&&state.player.y>=0)minY=Math.max(minY,(focusY-hudBottom)/z);
      const maxY=bounds.bottom-bottom;
      this.camera.y=minY>maxY?(bounds.top+bounds.bottom)/2:Math.max(minY,Math.min(maxY,this.camera.y));
    }
    threatFrame(state,p){
      // 玩家锁定中心后，只用缩放把视野内守卫本体与锥体纳入画面，不再平移镜头找包围盒。
      const cfg=C.camera||{};
      const z=this.camera.zoom||this.baseZoom||1,focus=this.focusY||this.H*(cfg.focusRatio||.42);
      const viewPad=cfg.patrolViewPad||12;
      const view={
        left:p.x-this.W/(2*z)-viewPad,right:p.x+this.W/(2*z)+viewPad,
        top:p.y-focus/z-viewPad,bottom:p.y+(this.H-focus)/z+viewPad
      };
      const bodyPad=cfg.centerBodyPad||24;
      let minX=p.x,maxX=p.x,minY=p.y,maxY=p.y,count=0,hasChaser=false,hasSeen=false;
      for(const g of state.guards){
        if(g.mode==='offline'||g.stun>0)continue;
        const isChaser=g.mode==='chase';
        const seen=R.canSee(state,g);
        const gp=this.guardRender.get(g.id)||g;
        const rays=R.visionRays(state,{...g,x:gp.x,y:gp.y},C.guard.visionRays);
        let gMinX=gp.x-bodyPad,gMaxX=gp.x+bodyPad,gMinY=gp.y-bodyPad,gMaxY=gp.y+bodyPad;
        for(const ray of rays){gMinX=Math.min(gMinX,ray.x);gMaxX=Math.max(gMaxX,ray.x);gMinY=Math.min(gMinY,ray.y);gMaxY=Math.max(gMaxY,ray.y);}
        const intersects=gMaxX>view.left&&gMinX<view.right&&gMaxY>view.top&&gMinY<view.bottom;
        // 能看见玩家的守卫必须纳入取景；其余只纳入画面中已出现的锥体，避免为屏外巡逻锥持续缩小。
        if(!seen&&!intersects)continue;
        count++;hasChaser=hasChaser||isChaser;hasSeen=hasSeen||seen;
        minX=Math.min(minX,gMinX);maxX=Math.max(maxX,gMaxX);
        minY=Math.min(minY,gMinY);maxY=Math.max(maxY,gMaxY);
      }
      if(!count)return null;
      const margin=cfg.centerMargin||12;
      const top=this.hudBottom||0,bottom=this.playBottom||this.H;
      const halfW=Math.max(1,this.W/2-margin);
      const topAvail=Math.max(24,focus-top-margin),bottomAvail=Math.max(24,bottom-focus-margin);
      // 四向分别按玩家到包围盒边缘的距离计算上限，取最紧的一侧，保证玩家仍居中。
      const fit=Math.min(halfW/Math.max(1,p.x-minX),halfW/Math.max(1,maxX-p.x),
        topAvail/Math.max(1,p.y-minY),bottomAvail/Math.max(1,maxY-p.y));
      const minZoom=hasChaser?(cfg.centerChaseMinZoom||.45):(cfg.centerMinZoom||.48);
      const zoom=Math.max(minZoom,Math.min(this.baseZoom||1,fit));
      return {zoom,hasChaser,seen:hasSeen};
    }
    worldToScreen(x,y){return {x:(x-this.camera.x)*this.camera.zoom+this.W/2,y:(y-this.camera.y)*this.camera.zoom+(this.focusY||this.H*.42)};}
    screenToWorld(x,y){return {x:(x-this.W/2)/this.camera.zoom+this.camera.x,y:(y-(this.focusY||this.H*.42))/this.camera.zoom+this.camera.y};}
    addFloatingText(x,y,text,color='#ffd36a'){
      this.floatingTexts.push({x,y,text,color,life:1.05,max:1.05});
      if(this.floatingTexts.length>24)this.floatingTexts.shift();
    }
    addBurst(x,y,color,count=18,speed=120){
      for(let i=0;i<count;i++){const a=Math.random()*TAU,s=speed*(.3+Math.random()*.7);this.particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:.45+Math.random()*.45,max:1,color});}
      if(this.particles.length>240)this.particles.splice(0,this.particles.length-240);
    }
    buildTerrain(state){
      if(!globalThis.document||!globalThis.document.createElement)return;
      const level=state.level||L;this.level=level;
      this.worldBounds=state.continuous?{top:-800,bottom:state.powerOff?3500:3300}:{top:0,bottom:C.world.h};
      const canvas=globalThis.document.createElement('canvas');canvas.width=C.world.w;canvas.height=state.continuous?3300:C.world.h;
      const ctx=canvas.getContext('2d');
      const bg=ctx.createLinearGradient(0,0,0,C.world.h);bg.addColorStop(0,'#07131c');bg.addColorStop(.5,'#0a1821');bg.addColorStop(1,'#071118');ctx.fillStyle=bg;ctx.fillRect(0,0,C.world.w,C.world.h);
      const deck=C.deck||{},grid=C.world.grid||48;
      // 三段地面统一为纵向渐变，消除旧分区之间的暗缝。
      const floorGrad=ctx.createLinearGradient(0,deck.top||64,0,deck.bottom||3036);
      for(const [at,color] of (deck.gradient||[[0,'#0d1c25']]))floorGrad.addColorStop(at,color);
      ctx.fillStyle=floorGrad;ctx.fillRect(deck.left||64,deck.top||64,(deck.right||1136)-(deck.left||64),(deck.bottom||3036)-(deck.top||64));
      // 跨段网格相位随楼层补偿，进入下一段时横向网格不与上一段错位。
      const floor=state.floor||1,spacing=(C.continuous&&C.continuous.segmentSpacing)||3090;
      this.gridOriginY=(deck.gridOrigin||64)-(((floor-1)*spacing)%grid);
      ctx.strokeStyle='rgba(103,205,211,.055)';ctx.lineWidth=1;
      for(let x=80;x<1140;x+=grid){ctx.beginPath();ctx.moveTo(x,deck.top||64);ctx.lineTo(x,deck.bottom||3036);ctx.stroke();}
      const gridStart=this.gridOriginY+grid*Math.ceil(((deck.top||64)-this.gridOriginY)/grid);
      for(let y=gridStart;y<(deck.bottom||3036);y+=grid){ctx.beginPath();ctx.moveTo(deck.left||64,y);ctx.lineTo(deck.right||1136,y);ctx.stroke();}
      // 主通道强化线
      ctx.strokeStyle='rgba(106,222,222,.11)';ctx.lineWidth=3;ctx.setLineDash([16,20]);
      ctx.beginPath();ctx.moveTo(600,260);ctx.lineTo(600,1270);ctx.moveTo(600,1460);ctx.lineTo(600,2280);ctx.moveTo(600,2380);ctx.lineTo(600,2820);ctx.stroke();ctx.setLineDash([]);
      // 总电源的红色警示灯由 drawCoreWarningLighting 动态绘制，断电后才能完全转为青色。
      for(const light of level.lights){if(light.color==='255,95,104')continue;const g=ctx.createRadialGradient(light.x,light.y,10,light.x,light.y,light.r);g.addColorStop(0,`rgba(${light.color},.10)`);g.addColorStop(1,`rgba(${light.color},0)`);ctx.fillStyle=g;circle(ctx,light.x,light.y,light.r);ctx.fill();}
      // 区域编号和地面标识
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='900 92px Arial';ctx.fillStyle='rgba(130,225,225,.035)';
      ctx.fillText('01',600,420);ctx.fillText('02',600,1530);ctx.fillText('03',600,2420);
      this.drawDeckTerrain(ctx,state);
      this.terrain=canvas;
    }
    drawDeckTerrain(ctx,state){
      const deck=C.deck||{};
      // 门槛板
      const th=deck.threshold;
      if(th){
        ctx.fillStyle=th.fill;ctx.fillRect(th.x,th.y,th.w,th.h);
        ctx.strokeStyle=th.stroke;ctx.lineWidth=2;ctx.strokeRect(th.x+1,th.y+1,th.w-2,th.h-2);
      }
      // 线缆槽，在门槛处断开
      const cable=deck.cable;
      if(cable){
        for(const span of [cable.left,cable.right]){
          if(!span)continue;
          ctx.fillStyle=cable.fill;ctx.fillRect(span[0],cable.y,span[1]-span[0],cable.h);
          ctx.strokeStyle=cable.edge;ctx.lineWidth=1;
          ctx.beginPath();ctx.moveTo(span[0],cable.y+.5);ctx.lineTo(span[1],cable.y+.5);ctx.moveTo(span[0],cable.y+cable.h-.5);ctx.lineTo(span[1],cable.y+cable.h-.5);ctx.stroke();
        }
      }
      // 井道进深：静态烘焙到下一段，断电后由动态青色箭头覆盖延伸。
      const shaft=deck.shaft;
      if(shaft){
        const bottom=state.continuous?(shaft.continuousBottom||3280):(deck.bottom||3036);
        ctx.save();ctx.beginPath();ctx.rect(shaft.x,shaft.y,shaft.w,bottom-shaft.y);ctx.clip();
        ctx.fillStyle=shaft.fill;ctx.fillRect(shaft.x,shaft.y,shaft.w,bottom-shaft.y);
        ctx.strokeStyle=shaft.gridColor;ctx.lineWidth=1;
        for(let x=shaft.x;x<=shaft.x+shaft.w;x+=shaft.grid){ctx.beginPath();ctx.moveTo(x,shaft.y);ctx.lineTo(x,bottom);ctx.stroke();}
        for(let y=shaft.y;y<bottom;y+=shaft.grid){ctx.beginPath();ctx.moveTo(shaft.x,y);ctx.lineTo(shaft.x+shaft.w,y);ctx.stroke();}
        ctx.restore();
        ctx.strokeStyle=shaft.edge;ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(shaft.x+1,shaft.y);ctx.lineTo(shaft.x+1,bottom);ctx.moveTo(shaft.x+shaft.w-1,shaft.y);ctx.lineTo(shaft.x+shaft.w-1,bottom);ctx.stroke();
      }
      // 检修灯池
      const lamps=deck.lamps;
      if(lamps&&lamps.points){
        for(const [lx,ly] of lamps.points){
          const g=ctx.createRadialGradient(lx,ly,4,lx,ly,lamps.r||150);
          g.addColorStop(0,`rgba(${lamps.color||'80,210,255'},${lamps.alpha||.055})`);g.addColorStop(1,`rgba(${lamps.color||'80,210,255'},0)`);
          ctx.fillStyle=g;circle(ctx,lx,ly,lamps.r||150);ctx.fill();
        }
      }
      // 南向箭头（断电后由动态箭头覆盖）
      const arrows=deck.arrows;
      if(arrows){
        const ys=arrows.ys||[],alphas=arrows.alphas||[],half=arrows.half||40,depth=arrows.depth||14;
        ys.forEach((y,i)=>{ctx.fillStyle=`rgba(126,228,255,${alphas[i]??.2})`;ctx.beginPath();ctx.moveTo((arrows.x||600)-half,y);ctx.lineTo((arrows.x||600)+half,y);ctx.lineTo(arrows.x||600,y+depth);ctx.closePath();ctx.fill();});
      }
    }
    draw(state,dt,alpha){
      const delta=Number.isFinite(dt)?dt:0;
      const ctx=this.ctx;ctx.setTransform(this.dpr,0,0,this.dpr,0,0);ctx.clearRect(0,0,this.W,this.H);
      ctx.fillStyle='#040a10';ctx.fillRect(0,0,this.W,this.H);
      this.time+=delta;
      if(state.won)this.cinematicTime+=delta;else this.cinematicTime=0;
      this.podRows=[0,1,2].map(row=>this.getPodCinematic(row));
      const p=state.player;
      const renderPlayer=this.updateRenderTransform(state,delta,Number.isFinite(alpha)?Math.max(0,Math.min(1,alpha)):1);
      const cinematic=state.powerOff&&state.powerOffAt!=null&&!state.continuous;
      const power=(state.level||L).terminals.find(t=>t.kind==='power')||{x:600,y:2700};
      const threat=!cinematic&&state.status!=='failed'?this.threatFrame(state,renderPlayer):null;
      if(state.status!=='failed'){
        if(cinematic){
          this.camera.x+=(power.x-this.camera.x)*Math.min(1,delta*(C.camera.follow||7));
          this.camera.y+=(2880-this.camera.y)*Math.min(1,delta*(C.camera.follow||7));
        }else{
          // 玩家固定在可视区域中心，镜头不做任何取景平移。
          this.camera.x=renderPlayer.x;this.camera.y=renderPlayer.y;
        }
        const targetZoom=threat?threat.zoom:this.baseZoom||this.camera.zoom;
        this.camera.zoom+=(targetZoom-this.camera.zoom)*Math.min(1,delta*5);
      }
      this.clampCamera(state);
      if(this.shake>0){this.shake=Math.max(0,this.shake-delta*22);}
      ctx.save();
      const sx=this.shake?(Math.random()-.5)*this.shake:0,sy=this.shake?(Math.random()-.5)*this.shake:0;
      ctx.translate(this.W/2+sx,(this.focusY||this.H*.42)+sy);ctx.scale(this.camera.zoom,this.camera.zoom);ctx.translate(-this.camera.x,-this.camera.y);
      this.drawOuterFloor(ctx);
      if(this.terrain)ctx.drawImage(this.terrain,0,0);else this.drawFallbackFloor(ctx);
      if(state.powerOff)this.drawSafeLighting(ctx,power);else this.drawWarningLighting(ctx,power);
      this.drawDoors(ctx,state);
      this.drawCryoPanel(ctx,state);
      this.drawSceneLabels(ctx,state);
      this.drawTerminals(ctx,state);
      this.drawHides(ctx,state);
      this.drawNoise(ctx,state);
      this.drawChips(ctx,state);
      this.drawVisionCones(ctx,state,sx,sy);
      this.drawGuards(ctx,state);
      this.drawPlayer(ctx,state);
      this.drawParticles(ctx,delta);
      this.drawFloatingTexts(ctx,delta);
      ctx.restore();
      if(state.powerOff){ctx.fillStyle='rgba(74,255,211,.045)';ctx.fillRect(0,0,this.W,this.H);}
      if(state.won)this.drawVictoryCinematic(ctx,state);
      if(!state.won&&state.status!=='failed')this.drawObjectiveArrow(ctx,state);
      if(state.status==='failed')this.drawFailMarkers(ctx,state);
      else{
        this.drawTutorialMarker(ctx,state);
        // 常态不使用暗边压暗贴边守卫和终端；只在追捕这种极端画幅下做轻微过渡。
        if(state.guards.some(g=>g.mode==='chase'&&g.stun<=0))this.drawScreenEdgeFade(ctx);
      }
      if(state.emp.flash>0){ctx.fillStyle=`rgba(104,225,255,${state.emp.flash*.2})`;ctx.fillRect(0,0,this.W,this.H);}
      if(state.alert>65){const a=(state.alert-65)/35*(.12+.04*Math.sin(this.time*8));const g=ctx.createRadialGradient(this.W/2,this.H/2,this.H*.25,this.W/2,this.H/2,this.H*.7);g.addColorStop(0,'rgba(255,40,50,0)');g.addColorStop(1,`rgba(255,40,50,${a})`);ctx.fillStyle=g;ctx.fillRect(0,0,this.W,this.H);}
    }
    drawOuterFloor(ctx){
      // 镜头锁定玩家后会在地图上下边界外露出画面，用同风格地板延伸填满，避免出现黑边。
      const z=this.camera.zoom||1,focus=this.focusY||this.H*.42;
      const top=this.camera.y-focus/z-40,bottom=this.camera.y+(this.H-focus)/z+40;
      const left=this.camera.x-this.W/(2*z)-60,right=this.camera.x+this.W/(2*z)+60;
      ctx.save();
      ctx.fillStyle='#0b1a23';ctx.fillRect(left,top,right-left,bottom-top);
      ctx.strokeStyle='rgba(103,205,211,.08)';ctx.lineWidth=1;ctx.beginPath();
      const grid=C.world.grid||48,origin=Number.isFinite(this.gridOriginY)?this.gridOriginY:64;
      const startX=80+grid*Math.floor((left-80)/grid);
      for(let x=startX;x<right;x+=grid){ctx.moveTo(x,top);ctx.lineTo(x,bottom);}
      const startY=origin+grid*Math.floor((top-origin)/grid);
      for(let y=startY;y<bottom;y+=grid){ctx.moveTo(left,y);ctx.lineTo(right,y);}
      ctx.stroke();ctx.restore();
    }
    drawSceneLabels(ctx,state){
      // 场景地标文字按屏幕像素反向补偿，并避开玩家、终端标签和底部操作区。
      if(!state||state.status==='failed')return;
      const cfg=C.camera||{},minPx=cfg.sceneLabelMinPx||10;
      const zoom=this.camera.zoom||1,size=Math.max(18,minPx/zoom);
      const player=this.playerRender||state.player,ps=this.worldToScreen(player.x,player.y);
      const nodes=[...(state.level||L).terminals,...((state.level&&state.level.stabilizers)||[])];
      const labels=[['CHECKPOINT // ACCESS',820,1320],['DUAL DATABASE',600,2230],['MAIN POWER CORE',600,2560]];
      ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font=`700 ${size.toFixed(2)}px "Microsoft YaHei",sans-serif`;ctx.fillStyle='rgba(176,226,233,.8)';
      for(const [text,x,y] of labels){
        const s=this.worldToScreen(x,y),halfW=ctx.measureText(text).width*zoom/2;
        // 落进 HUD、底部操作区或左右出屏的地标文字直接不画。
        if(s.y<this.hudBottom+6||s.y>this.playBottom-6)continue;
        if(s.x-halfW<4||s.x+halfW>this.W-4)continue;
        // 避让玩家与终端标签所在位置。
        if(Math.hypot(s.x-ps.x,s.y-ps.y)<70)continue;
        let blocked=false;
        for(const node of nodes){
          const ns=this.worldToScreen(node.x,node.y);
          if(Math.hypot(ns.x-s.x,ns.y-s.y)<18){blocked=true;break;}
        }
        if(blocked)continue;
        ctx.fillText(text,x,y);
      }
      ctx.restore();
    }
    drawFallbackFloor(ctx){
      const grid=C.world.grid||48,origin=Number.isFinite(this.gridOriginY)?this.gridOriginY:64;
      ctx.fillStyle='#0b1a23';ctx.fillRect(64,64,1072,2972);ctx.strokeStyle='#6ae6dd11';
      for(let x=80;x<1140;x+=grid){ctx.beginPath();ctx.moveTo(x,64);ctx.lineTo(x,3036);ctx.stroke();}
      const start=origin+grid*Math.ceil((64-origin)/grid);
      for(let y=start;y<3036;y+=grid){ctx.beginPath();ctx.moveTo(64,y);ctx.lineTo(1136,y);ctx.stroke();}
    }
    drawWarningLighting(ctx,power){
      this.lightingMode='warning';
      const x=power.x,y=power.y,pulse=.105+Math.sin(this.time*2.4)*.025;
      this.powerCenter={x,y};
      const g=ctx.createRadialGradient(x,y,24,x,y,390);
      g.addColorStop(0,`rgba(255,72,88,${pulse+.045})`);g.addColorStop(.55,'rgba(255,62,78,.055)');g.addColorStop(1,'rgba(255,62,78,0)');
      ctx.fillStyle=g;circle(ctx,x,y,390);ctx.fill();
      ctx.strokeStyle=`rgba(255,101,112,${.16+Math.sin(this.time*2.4)*.05})`;ctx.lineWidth=2;
      for(const radius of [105,150]){circle(ctx,x,y,radius);ctx.stroke();}
    }
    drawSafeLighting(ctx,power){
      this.lightingMode='safe';this.powerCenter={x:power.x,y:power.y};
      ctx.save();ctx.globalCompositeOperation='lighter';
      const lights=[[power.x,power.y,420],[600,2880,390],[600,2980,300]];
      for(const [x,y,r] of lights){
        const g=ctx.createRadialGradient(x,y,20,x,y,r);
        g.addColorStop(0,'rgba(110,255,220,.16)');g.addColorStop(.55,'rgba(86,255,207,.055)');g.addColorStop(1,'rgba(110,255,220,0)');
        ctx.fillStyle=g;circle(ctx,x,y,r);ctx.fill();
      }
      ctx.restore();
    }
    getPodCinematic(row){
      return {open:this.cinematicTime>.35+row*.42,waking:this.cinematicTime>1.1+row*.42};
    }
    visible(x,y,pad=160){const s=this.worldToScreen(x,y);return s.x>-pad&&s.x<this.W+pad&&s.y>-pad&&s.y<this.H+pad;}
    drawHides(ctx,state){
      const cover=state.cover||{},activeId=cover.id,status=state.player.hidden?cover.status:null;
      const palette=status==='exposed'?{rgb:'255,95,104',text:'已被目击',sub:'守卫知道你在这里'}
        :status==='search'?{rgb:'255,211,106',text:'正在搜索',sub:'最后位置已暴露'}
        :{rgb:'114,246,210',text:'隐蔽生效',sub:'守卫正在丢失目标'};
      for(const h of (state.level||L).hides){if(!this.visible(h.x+h.w/2,h.y+h.h/2,200))continue;
        const active=state.player.hidden&&h.id===activeId;
        const rgb=active?palette.rgb:'107,226,203';
        ctx.save();
        if(active){ctx.shadowColor=`rgba(${rgb},.7)`;ctx.shadowBlur=16;}
        ctx.fillStyle=active?`rgba(${rgb},.2)`:'rgba(26,73,76,.55)';
        ctx.strokeStyle=active?`rgba(${rgb},.98)`:'rgba(107,226,203,.35)';ctx.lineWidth=active?4:2;
        rr(ctx,h.x,h.y,h.w,h.h,16);ctx.fill();ctx.stroke();ctx.shadowBlur=0;
        ctx.fillStyle=active?`rgba(${rgb},.72)`:'rgba(132,255,221,.45)';
        ctx.font='800 15px "Microsoft YaHei",sans-serif';ctx.textAlign='center';
        ctx.fillText('掩 体',h.x+h.w/2,h.y+h.h/2+5);
        const tauntActive=cover.taunt&&state.time<(cover.tauntUntil||0);
        if(active&&!tauntActive){
          const cx=h.x+h.w/2,pulse=3+Math.sin(this.time*6)*1.5;
          ctx.fillStyle=`rgba(${rgb},.16)`;circle(ctx,cx,h.y+h.h/2,h.h*.65+pulse);ctx.fill();
          const bw=190,bh=45,by=h.y-66,screen=this.worldToScreen(cx,h.y);
          const labelScreenX=Math.max(bw/2+10,Math.min(this.W-bw/2-10,screen.x));
          const labelX=this.camera.x+(labelScreenX-this.W/2)/this.camera.zoom;
          ctx.fillStyle='rgba(5,15,21,.94)';ctx.strokeStyle=`rgba(${rgb},.85)`;ctx.lineWidth=1.5;
          rr(ctx,labelX-bw/2,by,bw,bh,10);ctx.fill();ctx.stroke();
          ctx.beginPath();ctx.moveTo(cx-7,by+bh-1);ctx.lineTo(cx,by+bh+8);ctx.lineTo(cx+7,by+bh-1);
          ctx.fillStyle='rgba(5,15,21,.94)';ctx.fill();
          ctx.textBaseline='middle';ctx.font='1000 14px "Microsoft YaHei",sans-serif';ctx.fillStyle=`rgb(${rgb})`;
          ctx.fillText(palette.text,labelX,by+15);
          ctx.font='700 10px "Microsoft YaHei",sans-serif';ctx.fillStyle='rgba(213,235,235,.82)';
          ctx.fillText(palette.sub,labelX,by+32);ctx.textBaseline='alphabetic';
        }
        ctx.restore();
      }
    }
    drawCryoPanel(ctx,state){
      const deck=C.deck||{},cfg=deck.cryo||{},th=deck.threshold;
      const gridW=cfg.cols*(cfg.cell+(cfg.gap||0))-(cfg.gap||0),gridH=cfg.rows*(cfg.cell+(cfg.gap||0))-(cfg.gap||0);
      const x0=cfg.x-gridW/2,y0=cfg.y-gridH/2;
      const since=state.powerOff?((Number.isFinite(state.powerOffAt)?Math.max(0,state.time-state.powerOffAt):999)):-1;
      if(state.powerOff&&th){
        ctx.save();ctx.strokeStyle=th.openStroke;ctx.lineWidth=2;rr(ctx,th.x+1,th.y+1,th.w-2,th.h-2,4);ctx.stroke();ctx.restore();
      }
      for(let row=0;row<cfg.rows;row++){
        const open=since>=(cfg.start||.35)+row*(cfg.rowGap||.42);
        for(let col=0;col<cfg.cols;col++){
          const x=x0+col*(cfg.cell+(cfg.gap||0)),y=y0+row*(cfg.cell+(cfg.gap||0));
          ctx.fillStyle=open?'#17483e':'rgba(255,101,112,.14)';
          ctx.strokeStyle=open?'#76ffcf':'rgba(255,101,112,.5)';ctx.lineWidth=1;
          rr(ctx,x,y,cfg.cell,cfg.cell,2);ctx.fill();ctx.stroke();
          if(!open){
            ctx.fillStyle=`rgba(255,104,114,${.45+Math.sin(this.time*4+row+col)*.15})`;
            circle(ctx,x+cfg.cell/2,y+cfg.cell/2,1.4);ctx.fill();
          }
        }
      }
    }
    drawDoors(ctx,state){
      const level=state.level||L;
      const doorIds=[level.doors&&level.doors.a||'gate-a-door',level.doors&&level.doors.b||'gate-b-door'];
      const walls=state.continuous?R.rects(state):level.walls;
      for(const w of walls){
        if(doorIds.includes(w.id))continue;
        if(w.kind==='gate'){
          if(w.id==='south-rail')this.drawSplitGate(ctx,w,state);
          else{
            ctx.fillStyle='#172630';ctx.strokeStyle='#3a5661';ctx.lineWidth=3;rr(ctx,w.x,w.y,w.w,w.h,8);ctx.fill();ctx.stroke();
            ctx.strokeStyle='#6c879055';ctx.lineWidth=2;for(let x=w.x+30;x<w.x+w.w;x+=42){ctx.beginPath();ctx.moveTo(x,w.y+8);ctx.lineTo(x,w.y+w.h-8);ctx.stroke();}
          }
        }else if(w.kind==='wall'){
          ctx.fillStyle='#101e27';ctx.fillRect(w.x,w.y,w.w,w.h);ctx.strokeStyle='#314954';ctx.lineWidth=2;ctx.strokeRect(w.x,w.y,w.w,w.h);
        }else{
          ctx.fillStyle=w.kind==='machine'?'#1a2530':'#1b3038';ctx.strokeStyle=w.kind==='machine'?'#5a4c58':'#3b6268';ctx.lineWidth=2;rr(ctx,w.x,w.y,w.w,w.h,10);ctx.fill();ctx.stroke();
          ctx.fillStyle='#75dace22';ctx.fillRect(w.x+10,w.y+8,w.w-20,4);
        }
      }
      // rail 断电后从碰撞中移除，补上两片已滑开的门扇，避免门洞看起来凭空消失。
      if(state.continuous&&state.powerOff)this.drawSouthGateOpen(ctx);
      if(state.continuous)this.drawConnectors(ctx,state);
      this.doorLayouts=[];
      const bOpen=state.sequence?state.sequence.index>=3:!!(state.terminals.a&&state.terminals.b);
      for(const [id,open] of [['a',state.access],['b',bOpen]]){
        const d=level.walls.find(w=>w.id===doorIds[id==='a'?0:1]);if(!d)continue;
        this.drawMainDoor(ctx,d,id,open);
      }
    }
    drawSplitGate(ctx,w,state){
      const gate=(C.deck&&C.deck.gate)||{};
      const gapL=gate.leftEnd??494,gapR=gate.rightStart??706;
      const paint=(x,width)=>{
        if(width<=0)return;
        ctx.fillStyle='#172630';ctx.strokeStyle='#3a5661';ctx.lineWidth=3;rr(ctx,x,w.y,width,w.h,8);ctx.fill();ctx.stroke();
        ctx.strokeStyle='#6c879055';ctx.lineWidth=2;for(let sx=x+30;sx<x+width;sx+=42){ctx.beginPath();ctx.moveTo(sx,w.y+8);ctx.lineTo(sx,w.y+w.h-8);ctx.stroke();}
      };
      paint(gate.leftStart??20,gapL-(gate.leftStart??20));
      paint(gapR,(gate.rightEnd??1180)-gapR);
      // 端柱落在缺口两侧，碰撞仍由原 south-rail 负责，不改变可通行范围。
      ctx.fillStyle=gate.postFill||'#253c47';ctx.strokeStyle='#3f5f6a';ctx.lineWidth=2;
      const postW=gate.postW||10,postH=gate.postH||32;
      for(const px of [gapL-8,gapR-2]){
        rr(ctx,px,w.y-2,postW,postH,3);ctx.fill();ctx.stroke();
      }
      // 断电前中央门扇必须可见，否则缺口看起来开放但实际被 rail 挡住。
      const closed=!(state.continuous&&state.powerOff);
      if(!closed)return;
      const mid=(gapL+gapR)/2,top=w.y+4,h=w.h-8;
      const leaf=(x,width)=>{
        if(width<=0)return;
        const grad=ctx.createLinearGradient(x,top,x,top+h);
        grad.addColorStop(0,'#243741');grad.addColorStop(.5,'#1a2933');grad.addColorStop(1,'#101c24');
        ctx.fillStyle=grad;ctx.strokeStyle='#6e8d98';ctx.lineWidth=2;rr(ctx,x,top,width,h,3);ctx.fill();ctx.stroke();
        ctx.save();ctx.beginPath();rr(ctx,x,top,width,h,3);ctx.clip();
        ctx.strokeStyle='rgba(255,176,102,.16)';ctx.lineWidth=6;
        for(let offset=-h;offset<width+h;offset+=24){ctx.beginPath();ctx.moveTo(x+offset,top+h);ctx.lineTo(x+offset+h,top);ctx.stroke();}
        ctx.restore();
      };
      leaf(gapL+3,mid-gapL-5);
      leaf(mid+2,gapR-mid-5);
      ctx.strokeStyle='rgba(255,176,102,.62)';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(mid,top+3);ctx.lineTo(mid,top+h-3);ctx.stroke();
      ctx.fillStyle='rgba(255,176,102,.85)';circle(ctx,mid,top+h/2,2.2);ctx.fill();
    }
    drawSouthGateOpen(ctx){
      const gate=(C.deck&&C.deck.gate)||{};
      const gapL=gate.leftEnd??494,gapR=gate.rightStart??706,y=2864,h=20;
      ctx.save();ctx.fillStyle='#132029';ctx.strokeStyle='#4d707b';ctx.lineWidth=2;
      for(const x of [gapL+1,gapR-22]){rr(ctx,x,y,21,h,3);ctx.fill();ctx.stroke();}
      ctx.strokeStyle='rgba(114,246,210,.4)';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(gapL+4,y+h/2);ctx.lineTo(gapL+19,y+h/2);ctx.moveTo(gapR-19,y+h/2);ctx.lineTo(gapR-4,y+h/2);ctx.stroke();
      ctx.restore();
    }
    drawConnectors(ctx,state){
      const open=state.powerOff,cx=600;
      this.connectorStates={southOpen:open,northReturn:state.floor>1};
      ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
      // 南侧连接井：断电后原 rail 不再绘制，这里强调真实可通行的 200px 缺口。
      if(open){
        ctx.fillStyle='rgba(98,255,207,.07)';ctx.fillRect(500,2932,200,420);
        ctx.strokeStyle='rgba(114,246,210,.5)';ctx.lineWidth=2;ctx.setLineDash([12,14]);
        ctx.beginPath();ctx.moveTo(500,2932);ctx.lineTo(500,3270);ctx.moveTo(700,2932);ctx.lineTo(700,3270);ctx.stroke();ctx.setLineDash([]);
        for(const y of [2940,3020,3100,3180]){
          ctx.fillStyle=`rgba(114,246,210,${.45+Math.sin(this.time*3+y)*.15})`;
          ctx.beginPath();ctx.moveTo(cx-12,y);ctx.lineTo(cx+12,y);ctx.lineTo(cx,y+16);ctx.closePath();ctx.fill();
        }
      }
      if(state.floor>1){
        ctx.fillStyle='rgba(98,217,255,.055)';ctx.fillRect(500,-280,200,324);
        ctx.strokeStyle='rgba(98,217,255,.42)';ctx.lineWidth=2;ctx.setLineDash([10,12]);
        ctx.beginPath();ctx.moveTo(500,-260);ctx.lineTo(500,180);ctx.moveTo(700,-260);ctx.lineTo(700,180);ctx.stroke();ctx.setLineDash([]);
        ctx.font='800 12px "Microsoft YaHei",sans-serif';ctx.fillStyle='#8fdfff';ctx.fillText('返回上一深度',cx,112);
        ctx.fillStyle='rgba(143,223,255,.7)';
        for(const y of [-190,-110,-30]){ctx.beginPath();ctx.moveTo(cx-10,y+12);ctx.lineTo(cx+10,y+12);ctx.lineTo(cx,y-4);ctx.closePath();ctx.fill();}
      }
      ctx.restore();
    }
    drawMainDoor(ctx,d,id,open){
      const x=d.x,y=d.y,w=d.w,h=d.h,cx=x+w/2,cy=y+h/2;
      const accent=open?'#63ffd0':'#ff9b55',rgb=open?'99,255,208':'255,139,78';
      const code=id==='a'?'A-01':'B-02',label=id==='a'?'安检闸门':'双重解锁';
      const status=open?'通 道 开 启':id==='a'?'安 检 锁 定':'终 端 锁 定';
      ctx.save();
      // 门外地面警示带与导向箭头，和普通灰蓝墙体拉开色相。
      ctx.fillStyle=`rgba(${rgb},.075)`;ctx.fillRect(x-18,y-20,w+36,10);ctx.fillRect(x-18,y+h+10,w+36,10);
      ctx.fillStyle=`rgba(${rgb},.55)`;
      for(const side of [-1,1]){
        const yy=side<0?y-15:y+h+15;
        for(let offset=-66;offset<=66;offset+=44){
          ctx.save();ctx.translate(cx+offset,yy);if(side>0)ctx.rotate(Math.PI);
          ctx.beginPath();ctx.moveTo(0,-4);ctx.lineTo(11,4);ctx.lineTo(5,4);ctx.lineTo(5,7);ctx.lineTo(-5,7);ctx.lineTo(-5,4);ctx.lineTo(-11,4);ctx.closePath();ctx.fill();ctx.restore();
        }
      }
      // 厚重外门框：四角独立立柱和顶/底横梁。
      ctx.shadowColor=`rgba(${rgb},.55)`;ctx.shadowBlur=open?12:16;
      ctx.fillStyle='#0a151d';ctx.strokeStyle=accent;ctx.lineWidth=3;
      rr(ctx,x-12,y-9,w+24,h+18,10);ctx.fill();ctx.stroke();ctx.shadowBlur=0;
      ctx.strokeStyle=`rgba(${rgb},.42)`;ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(x-6,y+9);ctx.lineTo(x-6,y+h-9);ctx.moveTo(x+w+6,y+9);ctx.lineTo(x+w+6,y+h-9);ctx.stroke();
      // 门洞在开门后清晰可见，不再绘制整面半透明门板。
      ctx.fillStyle=open?'rgba(43,151,125,.13)':'#081118';ctx.fillRect(x+3,y+3,w-6,h-6);
      ctx.save();rr(ctx,x+3,y+3,w-6,h-6,5);ctx.clip();
      const slide=open?Math.min(w*.47,82):0;
      for(const side of [-1,1]){
        const panelW=w/2-5,px=side<0?x+5-slide:cx+slide;
        if(open&&((side<0&&px+panelW<x+2)||(side>0&&px>x+w-2)))continue;
        const grad=ctx.createLinearGradient(px,y,px,y+h);
        grad.addColorStop(0,open?'#17493f':'#3b2b2b');grad.addColorStop(.5,open?'#10372f':'#241d22');grad.addColorStop(1,open?'#0d2a27':'#17171d');
        ctx.fillStyle=grad;ctx.fillRect(px,y+5,panelW,h-10);
        ctx.strokeStyle=open?'#4cbf9e':'#b87350';ctx.lineWidth=2;ctx.strokeRect(px+1,y+6,panelW-2,h-12);
        // 门板加强筋与斜向警示纹。
        ctx.strokeStyle=open?'rgba(112,255,214,.18)':'rgba(255,173,105,.23)';ctx.lineWidth=4;
        for(let yy=y+17;yy<y+h-8;yy+=18){ctx.beginPath();ctx.moveTo(px+9,yy);ctx.lineTo(px+panelW-9,yy);ctx.stroke();}
        ctx.save();ctx.globalAlpha=open?0.16:0.28;ctx.strokeStyle=accent;ctx.lineWidth=7;
        for(let offset=-h;offset<panelW+h;offset+=28){ctx.beginPath();ctx.moveTo(px+offset,y+h);ctx.lineTo(px+offset+h,y);ctx.stroke();}ctx.restore();
      }
      ctx.restore();
      // 中央锁具与门缝：锁定时醒目，开启后转为绿色门禁灯。
      ctx.fillStyle='#071017';ctx.strokeStyle=accent;ctx.lineWidth=2;
      rr(ctx,cx-43,y-14,86,27,7);ctx.fill();ctx.stroke();
      // 门体文字不进入 HUD 覆盖区，避免透过半透明底板出现在计分行。
      const textInHud=wy=>this.worldToScreen(cx,wy).y<this.hudBottom+6;
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='1000 14px monospace';ctx.fillStyle=accent;
      if(!textInHud(y))ctx.fillText(code,cx,y);
      ctx.beginPath();ctx.arc(cx,y+20,open?8:9,0,TAU);ctx.fillStyle='#0b191f';ctx.fill();ctx.stroke();
      if(open){
        ctx.fillStyle=accent;ctx.beginPath();ctx.moveTo(cx-5,y+20);ctx.lineTo(cx-1,y+24);ctx.lineTo(cx+6,y+16);ctx.lineWidth=2.5;ctx.strokeStyle=accent;ctx.stroke();
      }else{
        ctx.fillStyle=accent;rr(ctx,cx-5,y+19,10,8,2);ctx.fill();
        ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,y+19,4,Math.PI,0);ctx.stroke();
      }
      ctx.textAlign='center';ctx.textBaseline='middle';
      if(!textInHud(cy+1)){
        ctx.font='1000 16px "Microsoft YaHei",sans-serif';ctx.fillStyle=open?'#baffe8':'#ffe0bd';ctx.fillText(label,cx,cy+1);
      }
      if(!textInHud(y+h+25)){
        ctx.font='800 10px "Microsoft YaHei",sans-serif';ctx.fillStyle=accent;ctx.fillText(status,cx,y+h+25);
      }
      // 两侧门禁灯柱，远处也能用颜色判断状态。
      for(const sx of [x-15,x+w+15]){
        ctx.fillStyle='#071016';rr(ctx,sx-5,cy-22,10,44,5);ctx.fill();
        ctx.fillStyle=accent;ctx.shadowColor=accent;ctx.shadowBlur=10;rr(ctx,sx-2,cy-16,4,open?12:25,2);ctx.fill();ctx.shadowBlur=0;
      }
      ctx.restore();
      this.doorLayouts.push({id:d.id,label,status,open,x,y,w,h,cx,cy});
    }
    drawNoise(ctx,state){
      const pulses=state.noise&&state.noise.pulses||[];
      for(const p of pulses){
        const age=Math.max(0,state.time-p.born),k=age/p.ttl;
        if(k>=1)continue;
        const radius=18+k*p.radius;
        ctx.save();ctx.strokeStyle=`rgba(255,211,106,${(1-k)*.55})`;ctx.lineWidth=p.strong?3:2;
        circle(ctx,p.x,p.y,radius);ctx.stroke();
        ctx.strokeStyle=`rgba(255,238,180,${(1-k)*.24})`;circle(ctx,p.x,p.y,radius*.68);ctx.stroke();ctx.restore();
      }
    }
    drawChips(ctx,state){
      for(const chip of state.level.chips||[]){
        if(state.chips[chip.id]||!this.visible(chip.x,chip.y,100))continue;
        const type=chip.type||'score';
        const color=type==='emp'?'#ffd36a':type==='haste'?'#ff8b68':'#72e6ff';
        const label=type==='emp'?'EMP 芯片':type==='haste'?'疾速芯片':'数据芯片';
        const pulse=1+Math.sin(this.time*4+chip.x)*.12;
        ctx.save();ctx.translate(chip.x,chip.y);ctx.rotate(Math.PI/4);
        ctx.strokeStyle=color+'59';ctx.lineWidth=2;ctx.strokeRect(-19*pulse,-19*pulse,38*pulse,38*pulse);
        ctx.fillStyle='#0c2933';ctx.strokeStyle=color;ctx.lineWidth=2;ctx.fillRect(-10,-10,20,20);ctx.strokeRect(-10,-10,20,20);
        ctx.rotate(-Math.PI/4);ctx.fillStyle=color;ctx.font='1000 10px monospace';ctx.textAlign='center';ctx.fillText(type==='emp'?'E':type==='haste'?'»':'D',0,4);ctx.restore();
        ctx.font='800 11px "Microsoft YaHei",sans-serif';ctx.textAlign='center';ctx.fillStyle=color;ctx.fillText(label,chip.x,chip.y+43);
      }
    }
    drawFloatingTexts(ctx,dt){
      for(let i=this.floatingTexts.length-1;i>=0;i--){const t=this.floatingTexts[i];t.life-=dt;t.y-=28*dt;if(t.life<=0){this.floatingTexts.splice(i,1);continue;}
        ctx.save();ctx.globalAlpha=Math.min(1,t.life/t.max*1.8);ctx.font='1000 20px monospace';ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='rgba(4,12,18,.85)';ctx.strokeText(t.text,t.x,t.y);ctx.fillStyle=t.color;ctx.fillText(t.text,t.x,t.y);ctx.restore();}
    }
    drawTerminals(ctx,state){
      const list=[...(state.level||L).terminals,...(state.sequence?(state.level.stabilizers||[]):[])];
      const failed=state.status==='failed';
      this.terminalLabels=[];
      const placedLabelRects=[];
      const objectiveId=RCurrent(state).id;
      const sortedNodes=[...list].sort((a,b)=>{
        const priority=t=>t.id===objectiveId?0:t.kind==='power'?1:1;
        return priority(a)-priority(b);
      });
      for(const t of sortedNodes){
        const done=t.kind==='access'?state.access:t.kind==='terminal'?state.terminals[t.id]:t.kind==='stabilizer'?state.stabilizers.c:state.powerOff;
        if(done&&t.kind==='access')continue;
        if(!this.visible(t.x,t.y,150))continue;
        const labelScreen=this.worldToScreen(t.x,t.y);
        const hud=globalThis.document&&globalThis.document.querySelector('.top-hud');
        const hudBottom=hud?hud.getBoundingClientRect().bottom:110;
        // 屏幕外实体的标签不强行绘制，避免从地图边缘钻入顶部 HUD。
        if(labelScreen.x<-30||labelScreen.x>this.W+30||labelScreen.y<hudBottom+34||labelScreen.y>this.H-120)continue;
        const seqIndex=state.sequence?state.sequence.order.indexOf(t.id):-1;
        const current=!state.sequence||seqIndex===state.sequence.index;
        const color=done?'#72f6d2':t.kind==='power'?'#ff6570':current?'#ffd36a':'#78909a';
        const pulse=1+Math.sin(this.time*3+t.x)*.06;
        ctx.save();ctx.translate(t.x,t.y);ctx.scale(pulse,pulse);
        if(failed)ctx.globalAlpha=.32;
        ctx.strokeStyle=hexA(color,.35);ctx.lineWidth=2;circle(ctx,0,0,44);ctx.stroke();
        ctx.fillStyle='#0a1821';ctx.strokeStyle=color;ctx.lineWidth=3;rr(ctx,-25,-30,50,60,10);ctx.fill();ctx.stroke();
        ctx.fillStyle=hexA(color,.2);rr(ctx,-17,-21,34,25,5);ctx.fill();
        ctx.fillStyle=color;ctx.font='900 17px monospace';ctx.textAlign='center';ctx.fillText(t.kind==='power'&&!done?'⏻':t.kind==='access'?'✓':done?'✓':t.kind==='stabilizer'?'ϟ':'⌁',0,-2);
        if(seqIndex>=0){ctx.font='1000 11px monospace';ctx.fillStyle=color;ctx.fillText(`${seqIndex+1}`,0,-38);}
        ctx.restore();
        // 失败复盘只保留现场与发现者，终端标题不再抢夺焦点。
        if(failed)continue;
        const baseTitle=t.kind==='power'&&done?'AI 总电源 · 已关闭':state.sequence&&seqIndex>=0?`${seqIndex+1}/3 · ${t.label}`:t.label;
        const title=done&&t.kind!=='power'?`✓ ${baseTitle} · 已稳压`:baseTitle;
        const allNodes=state.sequence?state.sequence.index>=3:state.terminals.a&&state.terminals.b;
        const subtitle=done&&t.kind!=='power'?'节点已完成 · 进度已保存':t.kind==='power'?(done?'安全模式已启用':allNodes?'权限已解除':'需要完成稳压顺序'):state.sequence&&seqIndex>=0?(current?'当前目标 · 稳压会发出噪声':'顺序锁定 · 先完成高亮节点'):'';
        ctx.textAlign='center';
        ctx.font='800 16px "Microsoft YaHei",sans-serif';const titleWidth=ctx.measureText(title).width;
        ctx.font='700 12px sans-serif';const subtitleWidth=subtitle?ctx.measureText(subtitle).width:0;
        const maxTextWidth=Math.max(titleWidth,subtitleWidth),margin=12;
        const screen=this.worldToScreen(t.x,t.y);
        const clampedScreenX=Math.max(margin+maxTextWidth/2,Math.min(this.W-margin-maxTextWidth/2,screen.x));
        const labelX=this.camera.x+(clampedScreenX-this.W/2)/this.camera.zoom;
        const controls=['#joystick','#btn-emp','#btn-interact'].map(selector=>{
          const el=globalThis.document&&globalThis.document.querySelector(selector);
          if(!el||el.classList.contains('hidden'))return null;
          const r=el.getBoundingClientRect();return {left:r.left-8,right:r.right+8,top:r.top-8,bottom:r.bottom+8};
        }).filter(Boolean);
        const placeLabel=offset=>{
          const top=screen.y+offset-18,bottom=screen.y+offset+(subtitle?27:5);
          const rect={left:clampedScreenX-maxTextWidth/2,right:clampedScreenX+maxTextWidth/2,top,bottom};
          const blocked=top<hudBottom+8||bottom>this.H-10||controls.some(r=>rect.right>r.left&&rect.left<r.right&&rect.bottom>r.top&&rect.top<r.bottom);
          return {offset,blocked,top,bottom};
        };
        const overlapsPlaced=candidate=>placedLabelRects.some(r=>candidate.rect.right>r.left+4&&candidate.rect.left<r.right-4&&
          candidate.rect.bottom>r.top+3&&candidate.rect.top<r.bottom-3);
        const below=placeLabel(t.kind==='stabilizer'?102:66);
        const above=placeLabel(-58);
        below.rect={left:clampedScreenX-maxTextWidth/2,right:clampedScreenX+maxTextWidth/2,top:below.top,bottom:below.bottom};
        above.rect={left:clampedScreenX-maxTextWidth/2,right:clampedScreenX+maxTextWidth/2,top:above.top,bottom:above.bottom};
        let placement=[below,above].find(p=>!p.blocked&&!overlapsPlaced(p));
        if(!placement&&t.id===objectiveId){
          // 当前目标优先：必要时允许沿纵向小幅错位，但不覆盖其他标签正文。
          const belowBase=t.kind==='stabilizer'?102:66;
          for(const offset of [belowBase+34,belowBase-34,belowBase+68,belowBase-68,-92,-126,-24]){
            const shifted=placeLabel(offset);
            shifted.rect={left:clampedScreenX-maxTextWidth/2,right:clampedScreenX+maxTextWidth/2,top:shifted.top,bottom:shifted.bottom};
            if(!shifted.blocked&&!overlapsPlaced(shifted)){placement=shifted;break;}
          }
        }
        if(!placement)continue;
        placedLabelRects.push(placement.rect);
        const labelOffset=placement.offset;
        ctx.font='800 16px "Microsoft YaHei",sans-serif';ctx.fillStyle=color;ctx.fillText(title,labelX,t.y+labelOffset);
        this.terminalLabels.push({id:t.id,text:title,subtitle,screenX:clampedScreenX,y:screen.y+labelOffset,width:maxTextWidth,
          titleWidth,subtitleWidth,left:clampedScreenX-maxTextWidth/2,right:clampedScreenX+maxTextWidth/2,
          top:placement.top,bottom:placement.bottom,placement:labelOffset<0?'above':'below'});
        if(subtitle){ctx.font='700 12px sans-serif';ctx.fillStyle=done?'#9dffe0':'#c5a0a8';ctx.fillText(subtitle,labelX,t.y+labelOffset+22);}
      }
    }
    drawGuardCone(ctx,state,g,gx,gy,color,highlighted,dim){
      const rays=R.visionRays(state,{...g,x:gx,y:gy},C.guard.visionRays);
      const range=C.guard.vision*(g.mode==='chase'?(C.guard.chaseVision||1):1);
      const grad=ctx.createRadialGradient(gx,gy,20,gx,gy,range);
      grad.addColorStop(0,hexA(color,highlighted?.28:dim?.035:.17));
      grad.addColorStop(1,hexA(color,highlighted?.05:dim?.008:.025));
      ctx.fillStyle=grad;ctx.beginPath();ctx.moveTo(gx,gy);
      for(const ray of rays)ctx.lineTo(ray.x,ray.y);
      ctx.closePath();ctx.fill();
      ctx.strokeStyle=hexA(color,highlighted?.62:dim?.09:.24);ctx.lineWidth=highlighted?2.4:1.5;ctx.stroke();
      // 墙体截断处加一道低亮边，让玩家能分辨“视野到墙为止”，而不是扇形消失。
      ctx.strokeStyle=hexA(color,highlighted?.7:dim?.14:.38);ctx.lineWidth=1;
      for(let i=1;i<rays.length;i++){
        const a=rays[i-1],b=rays[i];
        if(a.distance<range-1||b.distance<range-1){
          ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
        }
      }
    }
    drawVisionCones(ctx,state,sx,sy){
      const W=this.W,H=this.H,z=this.camera.zoom||1,focus=this.focusY||H*.42;
      const failInfo=state.status==='failed'?state.failInfo:null;
      const paint=target=>{
        for(const g of state.guards){
          // 首层教学期间尚未激活的守卫不绘制视野。
          if(g.activateAt!=null&&g.mode==='offline'&&!state.powerOff)continue;
          if(!this.visible(g.x,g.y,360))continue;
          if(g.mode==='offline'||g.stun>0)continue;
          const gp=this.guardRender.get(g.id)||{x:g.x,y:g.y};
          const highlighted=!!failInfo&&failInfo.guardId===g.id;
          const dim=!!failInfo&&!highlighted;
          const color=g.mode==='chase'?'#ff4654':'#ff8068';
          this.drawGuardCone(target,state,g,gp.x,gp.y,color,highlighted,dim);
        }
      };
      if(!globalThis.document||!globalThis.document.createElement){paint(ctx);return;}
      let layer=this.coneLayer;
      if(!layer){layer=this.coneLayer=globalThis.document.createElement('canvas');this.coneLayerCtx=layer.getContext('2d');}
      if(layer.width!==W||layer.height!==H){layer.width=W;layer.height=H;}
      const lctx=this.coneLayerCtx;
      lctx.setTransform(1,0,0,1,0,0);lctx.clearRect(0,0,W,H);
      lctx.save();lctx.translate(W/2+sx,focus+sy);lctx.scale(z,z);lctx.translate(-this.camera.x,-this.camera.y);
      paint(lctx);
      lctx.restore();
      // 渐隐边界对齐可视游玩区：上=HUD 下沿、下=操作区上沿、左右=画布边。
      const fade=Math.max(1,(C.camera&&C.camera.coneEdgeFade)||28);
      const failed=state.status==='failed';
      // 取整避免边界行因抗锯齿残留半透明像素。
      const top=Math.max(0,Math.min(H,failed?0:Math.ceil(this.hudBottom||0)));
      const bottom=Math.max(top+1,Math.min(H,failed?H:Math.floor(this.playBottom||H)));
      lctx.save();lctx.globalCompositeOperation='destination-out';
      const ramp=(x0,y0,x1,y1)=>{const gr=lctx.createLinearGradient(x0,y0,x1,y1);gr.addColorStop(0,'rgba(0,0,0,1)');gr.addColorStop(1,'rgba(0,0,0,0)');lctx.fillStyle=gr;};
      if(top>0)lctx.fillRect(0,0,W,top);
      if(bottom<H)lctx.fillRect(0,bottom,W,H-bottom);
      const span=bottom-top;
      ramp(0,top,0,top+fade);lctx.fillRect(0,top,W,Math.min(fade,span));
      ramp(0,bottom,0,bottom-fade);lctx.fillRect(0,Math.max(top,bottom-fade),W,Math.min(fade,span));
      ramp(0,0,fade,0);lctx.fillRect(0,top,fade,span);
      ramp(W,0,W-fade,0);lctx.fillRect(W-fade,top,fade,span);
      lctx.restore();
      ctx.save();ctx.setTransform(this.dpr,0,0,this.dpr,0,0);ctx.drawImage(layer,0,0,W,H);ctx.restore();
    }
    drawGuards(ctx,state){
      const cover=state.cover||{};
      const failInfo=state.status==='failed'?state.failInfo:null;
      for(const g of state.guards){
        // 首层教学期间尚未激活的守卫保持完全隐形，避免“木桩守卫”干扰阅读。
        if(g.activateAt!=null&&g.mode==='offline'&&!state.powerOff)continue;
        if(!this.visible(g.x,g.y,360))continue;
        const highlighted=!!failInfo&&failInfo.guardId===g.id;
        const dim=!!failInfo&&!highlighted;
        const gp=this.guardRender.get(g.id)||{x:g.x,y:g.y},gx=gp.x,gy=gp.y;
        const off=g.mode==='offline',stunned=g.stun>0;
        const color=off?'#42545c':stunned?'#62d9ff':g.mode==='chase'?'#ff4654':'#ff8068';
        if(g.haste>0&&!dim){ctx.save();ctx.strokeStyle='#ff7868';ctx.lineWidth=3;ctx.shadowColor='#ff4d5d';ctx.shadowBlur=14;ctx.beginPath();ctx.arc(gx,gy,27+Math.sin(this.time*10)*2,0,TAU);ctx.stroke();ctx.restore();}
        if(!dim&&g.contestTarget){ctx.save();ctx.fillStyle='#ffd36a';ctx.font='1000 12px "Microsoft YaHei"';ctx.textAlign='center';ctx.fillText('争夺芯片',gx,gy-52);ctx.restore();}
        ctx.save();ctx.translate(gx,gy);ctx.rotate(g.angle+Math.PI/2);
        if(dim)ctx.globalAlpha=.42;
        if(highlighted){ctx.shadowColor='#ff5f68';ctx.shadowBlur=18;}
        ctx.fillStyle='#111b24';ctx.strokeStyle=color;ctx.lineWidth=2.5;rr(ctx,-17,-20,34,40,10);ctx.fill();ctx.stroke();
        ctx.fillStyle=color;rr(ctx,-10,-14,20,9,4);ctx.fill();
        ctx.strokeStyle=hexA(color,.7);ctx.beginPath();ctx.moveTo(-13,17);ctx.lineTo(-18,27);ctx.moveTo(13,17);ctx.lineTo(18,27);ctx.stroke();
        ctx.restore();
        if(highlighted){
          ctx.save();ctx.strokeStyle='#ff5f68';ctx.lineWidth=2.5;ctx.shadowColor='#ff5f68';ctx.shadowBlur=16;
          circle(ctx,gx,gy,31);ctx.stroke();ctx.restore();
        }
        if(stunned&&!off){ctx.fillStyle='#a9efff';ctx.font='800 12px sans-serif';ctx.textAlign='center';ctx.fillText(`EMP ${g.stun.toFixed(1)}s`,gx,gy-34);}
        if(!dim&&g.mode==='chase'){ctx.fillStyle='#ffd7d7';ctx.font='1000 18px sans-serif';ctx.textAlign='center';ctx.fillText('!',gx,gy-30);}
        else if(!dim&&g.investigate){ctx.fillStyle='#ffd36a';ctx.font='1000 18px sans-serif';ctx.textAlign='center';ctx.fillText('?',gx,gy-30);}
        if(cover.taunt&&cover.tauntGuard===g.id&&state.time<(cover.tauntUntil||0)){
          ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
          const maxTextWidth=this.W-62;let fontSize=13;
          ctx.font=`800 ${fontSize}px "Microsoft YaHei",sans-serif`;
          while(ctx.measureText(cover.taunt).width>maxTextWidth&&fontSize>10){fontSize--;ctx.font=`800 ${fontSize}px "Microsoft YaHei",sans-serif`;}
          const tw=Math.min(maxTextWidth,ctx.measureText(cover.taunt).width),bw=tw+22,bh=34;
          const screen=this.worldToScreen(gx,gy),clampedX=Math.max(bw/2+12,Math.min(this.W-bw/2-12,screen.x));
          const labelX=this.camera.x+(clampedX-this.W/2)/this.camera.zoom,by=gy-78;
          ctx.fillStyle='rgba(28,12,18,.96)';ctx.strokeStyle='#ff7b86';ctx.lineWidth=1.5;
          rr(ctx,labelX-bw/2,by-bh/2,bw,bh,11);ctx.fill();ctx.stroke();
          ctx.beginPath();ctx.moveTo(labelX-7,by+bh/2-1);ctx.lineTo(labelX,by+bh/2+8);ctx.lineTo(labelX+7,by+bh/2-1);ctx.fillStyle='rgba(28,12,18,.96)';ctx.fill();
          ctx.fillStyle='#ffe5e7';ctx.fillText(cover.taunt,labelX,by+1,tw);ctx.restore();
        }
      }
    }
    drawScreenEdgeFade(ctx){
      // 视野锥贴到屏幕边缘时用柔和暗边过渡，避免出现被硬裁切的扇形切口。
      const d=C.camera.edgeFade||24,t='rgba(4,10,16,0)',c='rgba(4,10,16,.5)';
      let g=ctx.createLinearGradient(0,0,0,d);g.addColorStop(0,c);g.addColorStop(1,t);ctx.fillStyle=g;ctx.fillRect(0,0,this.W,d);
      g=ctx.createLinearGradient(0,this.H-d,0,this.H);g.addColorStop(0,t);g.addColorStop(1,c);ctx.fillStyle=g;ctx.fillRect(0,this.H-d,this.W,d);
      g=ctx.createLinearGradient(0,0,d,0);g.addColorStop(0,c);g.addColorStop(1,t);ctx.fillStyle=g;ctx.fillRect(0,0,d,this.H);
      g=ctx.createLinearGradient(this.W-d,0,this.W,0);g.addColorStop(0,t);g.addColorStop(1,c);ctx.fillStyle=g;ctx.fillRect(this.W-d,0,d,this.H);
    }
    drawFailMarkers(ctx,state){
      const info=state.failInfo||{},p=this.worldToScreen(state.player.x,state.player.y);
      const guard=info.guardId?state.guards.find(g=>g.id===info.guardId):null;
      const g=guard?this.worldToScreen(guard.x,guard.y):(Number.isFinite(info.guardX)&&Number.isFinite(info.guardY)?this.worldToScreen(info.guardX,info.guardY):null);
      ctx.save();
      ctx.strokeStyle='rgba(255,95,104,.8)';ctx.lineWidth=1.5;ctx.setLineDash([7,7]);
      if(g){ctx.beginPath();ctx.moveTo(g.x,g.y);ctx.lineTo(p.x,p.y);ctx.stroke();}
      ctx.setLineDash([]);
      ctx.strokeStyle='#ff5f68';ctx.lineWidth=2.5;ctx.shadowColor='#ff5f68';ctx.shadowBlur=14;
      const markR=Math.max(12,30*this.camera.zoom);
      circle(ctx,p.x,p.y,markR);ctx.stroke();ctx.shadowBlur=0;
      const hud=this.hudBottom||0;
      if(g&&guard){
        const label=`发现你的守卫 · ${String(guard.id).toUpperCase()}`;
        ctx.font='900 11px "Microsoft YaHei",sans-serif';
        const tw=ctx.measureText(label).width,bw=tw+18,bh=26;
        const bx=Math.max(bw/2+10,Math.min(this.W-bw/2-10,g.x));
        let by=g.y-46;if(by<hud+18)by=Math.min(this.H-22,g.y+44);
        ctx.fillStyle='rgba(30,10,16,.94)';ctx.strokeStyle='#ff7b86';ctx.lineWidth=1.5;
        rr(ctx,bx-bw/2,by-bh/2,bw,bh,9);ctx.fill();ctx.stroke();
        ctx.fillStyle='#ffe3e6';ctx.fillText(label,bx,by+1);
      }
      ctx.restore();
    }
    drawTutorialMarker(ctx,state){
      const tut=state.level&&state.level.tutorial;
      if(!tut||state.time>=(tut.demoBlindSeconds||0))return;
      const g=state.guards.find(item=>item.demo&&item.mode!=='offline');
      if(!g)return;
      const s=this.worldToScreen(g.x,g.y);
      const label='视线演示';
      ctx.save();ctx.textAlign='center';ctx.font='900 10px "Microsoft YaHei",sans-serif';
      const tw=ctx.measureText(label).width,bw=tw+16,bh=22;
      const bx=Math.max(bw/2+10,Math.min(this.W-bw/2-10,s.x)),by=Math.max(20,s.y-40);
      ctx.fillStyle='rgba(38,28,10,.92)';ctx.strokeStyle='#ffd36a';ctx.lineWidth=1.2;
      rr(ctx,bx-bw/2,by-bh/2,bw,bh,8);ctx.fill();ctx.stroke();
      ctx.fillStyle='#ffe7a5';ctx.fillText(label,bx,by+1);ctx.restore();
    }
    drawPlayer(ctx,state){
      const p=state.player,pos=this.playerRender||p,px=pos.x,py=pos.y;
      const coverColor=p.coverState==='exposed'?'#ff5f68':p.coverState==='search'?'#ffd36a':'#72f6d2';
      ctx.save();ctx.translate(px,py);
      if(p.hidden){ctx.fillStyle=hexA(coverColor,.16);circle(ctx,0,0,32+Math.sin(this.time*5)*2);ctx.fill();ctx.strokeStyle=hexA(coverColor,.7);ctx.lineWidth=2;ctx.stroke();}
      ctx.fillStyle='rgba(0,0,0,.35)';ctx.beginPath();ctx.ellipse(0,12,17,9,0,0,TAU);ctx.fill();
      ctx.rotate(p.angle+Math.PI/2);
      ctx.fillStyle=p.hitCooldown>0&&Math.floor(this.time*12)%2?'#fff':'#d9fff3';ctx.strokeStyle=p.hidden?coverColor:'#56f2cf';ctx.lineWidth=2.5;
      rr(ctx,-13,-17,26,34,10);ctx.fill();ctx.stroke();
      ctx.fillStyle='#102c35';rr(ctx,-9,-13,18,12,5);ctx.fill();ctx.fillStyle='#8effe2';ctx.fillRect(-6,-10,12,3);
      ctx.strokeStyle='#9dffe8';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-11,10);ctx.lineTo(-16,20);ctx.moveTo(11,10);ctx.lineTo(16,20);ctx.stroke();
      ctx.restore();
      ctx.strokeStyle=p.hidden?hexA(coverColor,.9):'rgba(114,246,210,.65)';ctx.lineWidth=2;circle(ctx,px,py,23+Math.sin(this.time*4)*1.5);ctx.stroke();
    }
    drawParticles(ctx,dt){
      for(let i=this.particles.length-1;i>=0;i--){const p=this.particles[i];p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=.96;p.vy*=.96;if(p.life<=0){this.particles.splice(i,1);continue;}ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;circle(ctx,p.x,p.y,3);ctx.fill();}ctx.globalAlpha=1;
    }
    drawVictoryCinematic(ctx,state){
      const top=108,areaH=Math.max(210,this.H*.31);
      const g=ctx.createLinearGradient(0,top,0,top+areaH);g.addColorStop(0,'rgba(5,18,24,.1)');g.addColorStop(.55,'rgba(6,26,30,.72)');g.addColorStop(1,'rgba(4,15,21,.96)');
      ctx.fillStyle=g;ctx.fillRect(22,top,this.W-44,areaH);
      ctx.save();ctx.textAlign='center';ctx.font='900 12px sans-serif';ctx.fillStyle='#9dffe0';ctx.fillText('休眠舱开启 · 生命信号恢复',this.W/2,top+24);
      const since=this.cinematicTime;
      const cols=6,gapX=8,podW=Math.min(48,(this.W-70-gapX*(cols-1))/cols),rowGap=18;
      const startX=(this.W-(podW*cols+gapX*(cols-1)))/2;
      for(let row=0;row<3;row++){
        const cinematic=this.getPodCinematic(row),open=cinematic.open,wake=cinematic.waking;
        for(let col=0;col<cols;col++){
          const x=startX+col*(podW+gapX),y=top+43+row*(48+rowGap),h=44;
          ctx.fillStyle=open?'#17483e':'#152630';ctx.strokeStyle=open?'#7dffd0':'#35505b';ctx.lineWidth=1.5;
          if(open){ctx.shadowColor='#63ffcb';ctx.shadowBlur=8;}
          rr(ctx,x,y,podW,h,10);ctx.fill();ctx.stroke();ctx.shadowBlur=0;
          if(wake){ctx.fillStyle='#d3ffed';circle(ctx,x+podW*.36,y+17,4.5);ctx.fill();ctx.beginPath();ctx.arc(x+podW*.36,y+29,8,Math.PI,0);ctx.fill();}
          ctx.fillStyle=open?'#9dffdb':'#ff6570';circle(ctx,x+podW-8,y+9,2.5);ctx.fill();
        }
      }
      ctx.restore();
    }
    drawObjectiveArrow(ctx,state){
      const o=RCurrent(state),s=this.worldToScreen(o.x,o.y);
      const hud=globalThis.document&&globalThis.document.querySelector('.top-hud');
      const joy=globalThis.document&&globalThis.document.querySelector('#joystick');
      const top=Math.max(150,(hud?hud.getBoundingClientRect().bottom:100)+48);
      const bottom=Math.max(top+70,(joy?joy.getBoundingClientRect().top:this.H-150)-82);
      this.arrowLayout={top,bottom,visible:false};
      if(state.cover&&state.cover.taunt&&state.time<(state.cover.tauntUntil||0))return;
      if(s.x>55&&s.x<this.W-55&&s.y>top+18&&s.y<bottom){
        this.arrowLayout={top,bottom,visible:true,x:s.x,y:s.y,distanceY:s.y+25};
        return;
      }
      const cx=this.W/2,cy=(top+bottom)/2,dx=s.x-cx,dy=s.y-cy,a=Math.atan2(dy,dx);
      const rx=Math.max(70,this.W/2-62),ry=Math.max(35,(bottom-top)/2);
      const x=Math.max(62,Math.min(this.W-62,cx+Math.cos(a)*rx));
      const y=Math.max(top+18,Math.min(bottom-30,cy+Math.sin(a)*ry));
      ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.fillStyle='#ffd36a';ctx.shadowColor='#ffd36a';ctx.shadowBlur=10;
      ctx.beginPath();ctx.moveTo(14,0);ctx.lineTo(-9,-9);ctx.lineTo(-4,0);ctx.lineTo(-9,9);ctx.closePath();ctx.fill();ctx.restore();
      const dist=Math.round(Math.hypot(o.x-state.player.x,o.y-state.player.y)/10);
      ctx.font='800 10px sans-serif';ctx.textAlign='center';ctx.fillStyle='#ffe7a5';ctx.fillText(`${dist}m`,x,y+25);
      this.arrowLayout={top,bottom,visible:false,x,y,distanceY:y+25};
    }
  }
  function RCurrent(state){
    const list=[...(state.level||L).terminals,...(state.sequence?(state.level.stabilizers||[]):[])];
    if(!state.access)return list[0];
    if(state.sequence&&state.sequence.index<3){
      const id=state.sequence.order[state.sequence.index];
      return list.find(t=>t.id===id)||list[1];
    }
    if(!state.sequence&&!state.terminals.a)return list[1];
    if(!state.sequence&&!state.terminals.b)return list[2];
    return list.find(t=>t.kind==='power')||list[3];
  }
  return Renderer;
});
