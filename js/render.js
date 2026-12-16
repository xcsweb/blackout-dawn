(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory(require('./config.js'),require('./level.js'),require('./rules.js'));
  else root.BlackoutRenderer=factory(root.BlackoutConfig,root.BlackoutLevel,root.BlackoutRules);
})(typeof globalThis!=='undefined'?globalThis:this,function(C,L,R){
  'use strict';
  const TAU=Math.PI*2;
  function rr(ctx,x,y,w,h,r){r=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
  function circle(ctx,x,y,r){ctx.beginPath();ctx.arc(x,y,r,0,TAU);}
  function hexA(hex,a){const n=parseInt(hex.slice(1),16);return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`;}
  function rectsOverlap(a,b,pad){
    const p=pad||0;
    return a.right>b.left-p&&a.left<b.right+p&&a.bottom>b.top-p&&a.top<b.bottom+p;
  }

  class Renderer{
    constructor(canvas){
      this.canvas=canvas;this.ctx=canvas.getContext('2d');this.W=390;this.H=844;this.dpr=1;this.time=0;
      this.camera={x:600,y:420,zoom:1};this.focusY=null;this.particles=[];this.floatingTexts=[];this.shake=0;
      this.world=null;this.chunks=new Map();this.chunkBytes=0;this.chunkBuilds=0;
      this.chunkPaintMs=0;this.chunkPaintMaxMs=0;this.chunkQueue=[];this.chunkQueued=new Set();
      this.controlBounds=[];this.hudBottom=110;
      this.cinematicTime=0;this.gridOriginY=C.deck.gridOrigin||64;
      this.renderTime=0;this.interpolation=1;this.playerRender={x:600,y:250,angle:-Math.PI/2};this.guardRender=new Map();this.lastState=null;
      this.lightingMode='warning';this.powerCenter={x:600,y:0};
      this.resize();
    }
    resize(){
      const vw=globalThis.innerWidth||390,vh=globalThis.innerHeight||844;
      this.W=Math.min(vw,520);this.H=vh;this.dpr=Math.min(globalThis.devicePixelRatio||1,C.stream.maxDpr||1.5);
      const stage=globalThis.document&&globalThis.document.getElementById('stage');
      if(stage){stage.style.width=this.W+'px';stage.style.height=this.H+'px';}
      this.canvas.width=Math.round(this.W*this.dpr);this.canvas.height=Math.round(this.H*this.dpr);
      this.canvas.style.width=this.W+'px';this.canvas.style.height=this.H+'px';
      this.ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
      // 视野锥必须整段落在屏幕内：按画布宽度和守卫视距反推缩放，避免屏外发现。
      this.baseZoom=this.fitZoom();
      this.camera.zoom=this.baseZoom;
      this.measureControls();
      this.clampCamera();
    }
    measureControls(){
      this.controlBounds=[];
      if(!globalThis.document)return;
      const canvasRect=this.canvas.getBoundingClientRect();
      for(const selector of ['#joystick','#btn-emp','#btn-interact','.action-cluster','.interact-cluster']){
        const el=document.querySelector(selector);
        if(!el||el.classList.contains('hidden'))continue;
        const rect=el.getBoundingClientRect();
        if(rect.width<=0||rect.height<=0)continue;
        this.controlBounds.push({left:rect.left-canvasRect.left,right:rect.right-canvasRect.left,
          top:rect.top-canvasRect.top,bottom:rect.bottom-canvasRect.top});
      }
    }
    inControlZone(x,y,pad){
      pad=pad||0;
      return this.controlBounds.some(rect=>x+pad>rect.left&&x-pad<rect.right&&y+pad>rect.top&&y-pad<rect.bottom);
    }
    controlTop(){
      return this.controlBounds.length?Math.min(...this.controlBounds.map(rect=>rect.top)):this.H*.8;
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
      // 无限画布没有世界上下边界：常态镜头严格锁定玩家，缩放只由威胁取景给出。
      if(C.camera.centerLock!==false&&state&&!state.won){
        const anchor=this.playerRender||state.player;
        this.camera.x=anchor.x;this.camera.y=anchor.y;
        return;
      }
      const anchor=this.playerRender||state.player;
      this.camera.x=anchor.x;this.camera.y=anchor.y;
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
    addFloatingText(x,y,text,color='#bff3ff'){
      this.floatingTexts.push({x,y,text,color,life:1.05,max:1.05});
      if(this.floatingTexts.length>24)this.floatingTexts.shift();
    }
    addBurst(x,y,color,count=18,speed=120){
      for(let i=0;i<count;i++){const a=Math.random()*TAU,s=speed*(.3+Math.random()*.7);this.particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:.45+Math.random()*.45,max:1,color});}
      if(this.particles.length>240)this.particles.splice(0,this.particles.length-240);
    }
    setWorld(world){
      if(this.world===world)return;
      this.world=world;this._prewarmAt=null;this.clearChunks();
    }
    clearChunks(){
      for(const entry of this.chunks.values()){
        entry.canvas.width=0;entry.canvas.height=0;
      }
      this.chunks.clear();this.chunkBytes=0;
    }
    colorAt(y){
      const stops=(C.deck&&C.deck.gradient)||[[0,'#0d1c25']];
      const sector=Math.max(0,Math.floor(y/C.stream.sectorHeight));
      const t=Math.max(0,Math.min(1,(y-sector*C.stream.sectorHeight)/C.stream.sectorHeight));
      let from=stops[0],to=stops[stops.length-1];
      for(let i=0;i<stops.length-1;i++){
        if(t>=stops[i][0]&&t<=stops[i+1][0]){from=stops[i];to=stops[i+1];break;}
      }
      const mix=(a,b,k)=>{
        const pa=parseInt(a.slice(1),16),pb=parseInt(b.slice(1),16);
        const ch=shift=>Math.round((pa>>shift&255)+((pb>>shift&255)-(pa>>shift&255))*k);
        return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
      };
      return mix(from[1],to[1],(t-from[0])/Math.max(.0001,to[0]-from[0]));
    }
    paintChunk(ctx,index,data){
      const top=index*C.stream.chunkHeight,size=C.stream.chunkHeight,grid=C.world.grid||48;
      const sector=Math.max(0,Math.floor(top/C.stream.sectorHeight)),local=index-sector*Math.round(C.stream.sectorHeight/C.stream.chunkHeight);
      const bg=ctx.createLinearGradient(0,0,0,size);
      bg.addColorStop(0,this.colorAt(top));bg.addColorStop(1,this.colorAt(top+size));
      ctx.fillStyle=bg;ctx.fillRect(0,0,C.world.w,size);
      const floor=ctx.createLinearGradient(0,0,0,size);
      floor.addColorStop(0,this.colorAt(top));floor.addColorStop(1,this.colorAt(top+size));
      ctx.fillStyle=floor;ctx.fillRect(64,0,1072,size);
      // 网格按世界坐标对齐，跨块不会出现接缝错位。
      ctx.strokeStyle='rgba(103,205,211,.055)';ctx.lineWidth=1;
      for(let x=80;x<1140;x+=grid){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,size);ctx.stroke();}
      const origin=this.gridOriginY||64;
      const startY=origin+grid*Math.ceil((top-origin)/grid);
      for(let y=startY;y<top+size;y+=grid){const ly=y-top;ctx.beginPath();ctx.moveTo(64,ly);ctx.lineTo(1136,ly);ctx.stroke();}
      ctx.strokeStyle='rgba(106,222,222,.11)';ctx.lineWidth=3;ctx.setLineDash([16,20]);
      ctx.beginPath();ctx.moveTo(600,0);ctx.lineTo(600,size);ctx.stroke();ctx.setLineDash([]);
      if(local===0){
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='900 96px Arial';
        ctx.fillStyle='rgba(130,225,225,.04)';ctx.fillText(String(sector+1).padStart(2,'0'),600,180);
      }
      const sectorData=this.world.sectorData(sector);
      // 烘焙检修灯池，运行时不再重复创建径向渐变。
      for(const light of sectorData.lights||[]){
        if(light.y+light.r<top||light.y-light.r>top+size||light.color===((C.colors&&C.colors.powerLightRgb)||'180,140,255'))continue;
        const ly=light.y-top;
        const g=ctx.createRadialGradient(light.x,ly,8,light.x,ly,light.r);
        g.addColorStop(0,`rgba(${light.color},.10)`);g.addColorStop(1,`rgba(${light.color},0)`);
        ctx.fillStyle=g;circle(ctx,light.x,ly,light.r);ctx.fill();
      }
      for(const wall of data.walls||[]){
        if(wall.gateDoor)continue;
        const y=wall.y-top;
        if(y+wall.h<0||y>size)continue;
        if(wall.kind==='gate'){
          ctx.fillStyle='#172630';ctx.strokeStyle='#3a5661';ctx.lineWidth=3;rr(ctx,wall.x,y,wall.w,wall.h,8);ctx.fill();ctx.stroke();
          ctx.strokeStyle='#6c879055';ctx.lineWidth=2;for(let x=wall.x+30;x<wall.x+wall.w;x+=42){ctx.beginPath();ctx.moveTo(x,y+8);ctx.lineTo(x,y+wall.h-8);ctx.stroke();}
        }else if(wall.kind==='wall'){
          ctx.fillStyle='#101e27';ctx.fillRect(wall.x,y,wall.w,wall.h);
          ctx.strokeStyle='#314954';ctx.lineWidth=2;ctx.strokeRect(wall.x,y,wall.w,wall.h);
        }else{
          ctx.fillStyle=wall.kind==='machine'?'#1a2530':'#1b3038';
          ctx.strokeStyle=wall.kind==='machine'?'#5a4c58':'#3b6268';ctx.lineWidth=2;
          rr(ctx,wall.x,y,wall.w,wall.h,wall.kind==='pillar'?8:10);ctx.fill();ctx.stroke();
          ctx.fillStyle='#75dace22';ctx.fillRect(wall.x+10,y+8,wall.w-20,4);
        }
      }
      ctx.fillStyle='rgba(126,228,255,.10)';ctx.fillRect(64,0,2,size);ctx.fillRect(1134,0,2,size);
    }
    ensureChunk(index){
      if(!this.world)return null;
      const cached=this.chunks.get(index);
      if(cached){cached.used=this.time;return cached.canvas;}
      const data=this.world.chunk(index);
      const canvas=globalThis.document.createElement('canvas');
      canvas.width=C.world.w;canvas.height=C.stream.chunkHeight;
      const paintStart=globalThis.performance?performance.now():0;
      this.paintChunk(canvas.getContext('2d'),index,data);
      const paintMs=globalThis.performance?performance.now()-paintStart:0;
      this.chunkPaintMs+=paintMs;this.chunkPaintMaxMs=Math.max(this.chunkPaintMaxMs,paintMs);
      const bytes=canvas.width*canvas.height*4;
      this.chunks.set(index,{canvas,bytes,used:this.time});
      this.chunkBytes+=bytes;this.chunkBuilds++;
      return canvas;
    }
    evictChunks(centerIndex){
      const cap=C.stream.chunkCacheCap||6,keep=C.stream.chunkKeepChunks||3;
      while(this.chunks.size>cap){
        let farthest=null,farDistance=-1;
        for(const [index,entry] of this.chunks){
          const distance=Math.abs(index-centerIndex);
          if(distance>farDistance||(distance===farDistance&&entry.used<this.chunks.get(farthest).used)){farDistance=distance;farthest=index;}
        }
        if(farthest==null)break;
        const entry=this.chunks.get(farthest);
        entry.canvas.width=0;entry.canvas.height=0;
        this.chunkBytes-=entry.bytes;this.chunks.delete(farthest);
      }
      for(const [index,entry] of [...this.chunks]){
        if(Math.abs(index-centerIndex)<=keep)continue;
        entry.canvas.width=0;entry.canvas.height=0;
        this.chunkBytes-=entry.bytes;this.chunks.delete(index);
      }
    }
    requestChunk(index,front){
      if(!this.world||this.chunks.has(index)||this.chunkQueued.has(index))return;
      this.chunkQueued.add(index);
      if(front)this.chunkQueue.unshift(index);else this.chunkQueue.push(index);
    }
    processChunkQueue(){
      if(!this.world||!this.chunkQueue.length)return 0;
      const budget=C.stream.chunkBuildBudgetMs||6;
      const started=globalThis.performance?performance.now():0;
      let built=0;
      while(this.chunkQueue.length&&built<1){
        const index=this.chunkQueue.shift();
        this.chunkQueued.delete(index);
        if(this.chunks.has(index))continue;
        if(Math.abs(index-Math.floor(this.camera.y/C.stream.chunkHeight))>C.stream.chunkKeepChunks+1)continue;
        this.ensureChunk(index);built++;
        if(globalThis.performance&&performance.now()-started>=budget)break;
      }
      return built;
    }
    visibleChunkRange(){
      const focus=this.focusY||this.H*.42,zoom=this.camera.zoom||1;
      const top=this.camera.y-focus/zoom-120,bottom=this.camera.y+(this.H-focus)/zoom+120;
      return [Math.floor(top/C.stream.chunkHeight),Math.floor(bottom/C.stream.chunkHeight)];
    }
    prewarm(state,urgent){
      if(!this.world||!state)return;
      const center=Math.floor(state.player.y/C.stream.chunkHeight);
      this._prewarmAt=state.player.y;
      const behind=C.stream.chunkPreloadBehind||1,ahead=C.stream.chunkPreloadAhead||2;
      if(urgent){
        // 只在对局载入/恢复时同步烘焙当前屏面，之后所有块都走每帧预算队列。
        const [first,last]=this.visibleChunkRange();
        for(let index=first;index<=last;index++)this.ensureChunk(index);
      }
      for(let index=center-behind;index<=center+ahead;index++)this.requestChunk(index);
      this.evictChunks(center);
    }
    buildTerrain(state){this.prewarm(state);}
    memoryStats(){
      return {chunks:this.chunks.size,chunkBytes:this.chunkBytes,chunkCapBytes:(C.stream.chunkCacheCap||6)*C.world.w*C.stream.chunkHeight*4,
        chunkBuilds:this.chunkBuilds,paintMsAvg:this.chunkBuilds?this.chunkPaintMs/this.chunkBuilds:0,paintMsMax:this.chunkPaintMaxMs,
        queue:this.chunkQueue.length,sectorCache:this.world?this.world.cacheSize():0};
    }
    draw(state,dt,alpha){
      const delta=Number.isFinite(dt)?dt:0;
      const ctx=this.ctx;ctx.setTransform(this.dpr,0,0,this.dpr,0,0);ctx.clearRect(0,0,this.W,this.H);
      ctx.fillStyle='#040a10';ctx.fillRect(0,0,this.W,this.H);
      this.time+=delta;
      const p=state.player;
      const renderPlayer=this.updateRenderTransform(state,delta,Number.isFinite(alpha)?Math.max(0,Math.min(1,alpha)):1);
      const power=(state.level||L).terminals.find(t=>t.kind==='power')||{x:600,y:renderPlayer.y};
      const threat=state.status!=='failed'?this.threatFrame(state,renderPlayer):null;
      if(state.status!=='failed'){
        this.camera.x=renderPlayer.x;this.camera.y=renderPlayer.y;
        const targetZoom=threat?threat.zoom:this.baseZoom||this.camera.zoom;
        this.camera.zoom+=(targetZoom-this.camera.zoom)*Math.min(1,delta*5);
      }
      this.clampCamera(state);
      if(this.shake>0){this.shake=Math.max(0,this.shake-delta*22);}
      ctx.save();
      const sx=this.shake?(Math.random()-.5)*this.shake:0,sy=this.shake?(Math.random()-.5)*this.shake:0;
      ctx.translate(this.W/2+sx,(this.focusY||this.H*.42)+sy);ctx.scale(this.camera.zoom,this.camera.zoom);ctx.translate(-this.camera.x,-this.camera.y);
      this.drawOuterFloor(ctx);
      if(this.world){
        const focus=this.focusY||this.H*.42,zoom=this.camera.zoom||1;
        if(this._prewarmAt==null||Math.abs(state.player.y-this._prewarmAt)>C.stream.chunkHeight*.5)this.prewarm(state);
        const interactEl=globalThis.document&&globalThis.document.querySelector('#btn-interact');
        const interactVisible=!!(interactEl&&!interactEl.classList.contains('hidden'));
        if(!this.controlBounds.length||interactVisible!==this._interactVisible){
          this._interactVisible=interactVisible;this.measureControls();
        }
        const top=this.camera.y-focus/zoom-80,bottom=this.camera.y+(this.H-focus)/zoom+80;
        const first=Math.floor(top/C.stream.chunkHeight),last=Math.floor(bottom/C.stream.chunkHeight);
        for(let index=first;index<=last;index++){
          const entry=this.chunks.get(index);
          if(entry)ctx.drawImage(entry.canvas,0,index*C.stream.chunkHeight);
          else this.requestChunk(index,true);
        }
        this.processChunkQueue();
        this.evictChunks(Math.floor(this.camera.y/C.stream.chunkHeight));
      }else this.drawFallbackFloor(ctx);
      if(state.powerOff)this.drawSafeLighting(ctx,power);
      else if(this.visible(power.x,power.y,620))this.drawWarningLighting(ctx,power);
      this.drawGates(ctx,state);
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
      if(state.status!=='failed')this.drawObjectiveArrow(ctx,state);
      if(state.status==='failed')this.drawFailMarkers(ctx,state);
      else{
        this.drawTutorialMarker(ctx,state);
        // 常态不使用暗边压暗贴边守卫和终端；只在追捕这种极端画幅下做轻微过渡。
        if(state.guards.some(g=>g.mode==='chase'&&g.stun<=0&&!g.dormant))this.drawScreenEdgeFade(ctx);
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
      const labels=((state.level&&state.level.signs)||[]).map(sign=>[sign.text,sign.x,sign.y]);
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
    drawFallbackFloor(ctx){this.drawOuterFloor(ctx);}
    drawWarningLighting(ctx,power){
      this.lightingMode='warning';
      // 未关闭的电源属于设施目标而非威胁：用低亮度紫色，绝不压过琥珀色当前目标。
      const x=power.x,y=power.y,pulse=.062+Math.sin(this.time*2.4)*.016;
      this.powerCenter={x,y};
      const g=ctx.createRadialGradient(x,y,24,x,y,390);
      g.addColorStop(0,`rgba(158,118,255,${pulse+.03})`);g.addColorStop(.55,'rgba(146,108,255,.035)');g.addColorStop(1,'rgba(146,108,255,0)');
      ctx.fillStyle=g;circle(ctx,x,y,390);ctx.fill();
      ctx.strokeStyle=`rgba(180,140,255,${.08+Math.sin(this.time*2.4)*.025})`;ctx.lineWidth=2;
      for(const radius of [105,150]){circle(ctx,x,y,radius);ctx.stroke();}
    }
    drawSafeLighting(ctx,power){
      this.lightingMode='safe';this.powerCenter={x:power.x,y:power.y};
      const gateY=Math.floor(power.y/C.stream.sectorHeight)*C.stream.sectorHeight+2240;
      ctx.save();ctx.globalCompositeOperation='lighter';
      const lights=[[power.x,power.y,420],[600,gateY,390],[600,gateY+90,300]];
      for(const [x,y,r] of lights){
        const g=ctx.createRadialGradient(x,y,20,x,y,r);
        g.addColorStop(0,'rgba(110,255,220,.16)');g.addColorStop(.55,'rgba(86,255,207,.055)');g.addColorStop(1,'rgba(110,255,220,0)');
        ctx.fillStyle=g;circle(ctx,x,y,r);ctx.fill();
      }
      ctx.restore();
    }
    visible(x,y,pad=160){const s=this.worldToScreen(x,y);return s.x>-pad&&s.x<this.W+pad&&s.y>-pad&&s.y<this.H+pad;}
    worldFont(px){return px/Math.max(.2,this.camera.zoom);}
    safeTextPoint(x,y,pad=14){
      const s=this.worldToScreen(x,y);
      if(s.x<26||s.x>this.W-26||s.y<this.hudBottom+12||s.y>this.H-16)return null;
      if(this.inControlZone(s.x,s.y,pad))return null;
      return s;
    }
    drawHides(ctx,state){
      const cover=state.cover||{},activeId=cover.id,status=state.player.hidden?cover.status:null;
      const palette=status==='exposed'?{rgb:'255,95,104',text:'已被目击',sub:'守卫知道你在这里'}
        :status==='search'?{rgb:'255,154,106',text:'正在搜索',sub:'最后位置已暴露'}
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
    drawGates(ctx,state){
      const level=state.level||L,gate=level.gate;
      if(!gate)return;
      const door=gate.door,open=!!state.powerOff;
      const accent=open?'#63ffd0':'#ff9b55',rgb=open?'99,255,208':'255,139,78';
      const x=door.x,y=door.y,w=door.w,h=door.h,cx=x+w/2,cy=y+h/2;
      ctx.save();
      ctx.fillStyle=`rgba(${rgb},.07)`;
      ctx.fillRect(x-24,y-18,w+48,10);ctx.fillRect(x-24,y+h+8,w+48,10);
      ctx.fillStyle='#0a151d';ctx.strokeStyle=accent;ctx.lineWidth=3;
      rr(ctx,x-10,y-8,w+20,h+16,9);ctx.fill();ctx.stroke();
      ctx.fillStyle=open?'rgba(43,151,125,.12)':'#081118';ctx.fillRect(x+2,y+2,w-4,h-4);
      ctx.save();rr(ctx,x+2,y+2,w-4,h-4,5);ctx.clip();
      if(open){
        ctx.fillStyle='rgba(99,255,208,.10)';ctx.fillRect(x+2,y+2,w-4,h-4);
        ctx.strokeStyle='rgba(114,246,210,.42)';ctx.lineWidth=2;ctx.setLineDash([12,12]);
        ctx.beginPath();ctx.moveTo(x+14,y+h/2);ctx.lineTo(x+w-14,y+h/2);ctx.stroke();ctx.setLineDash([]);
        for(const offset of [-46,0,46]){
          ctx.fillStyle=`rgba(114,246,210,${.5+Math.sin(this.time*4+offset)*.12})`;
          ctx.beginPath();ctx.moveTo(cx+offset-13,cy-6);ctx.lineTo(cx+offset+13,cy-6);ctx.lineTo(cx+offset,cy+14);ctx.closePath();ctx.fill();
        }
      }else{
        const grad=ctx.createLinearGradient(x,y,x,y+h);
        grad.addColorStop(0,'#3b2b2b');grad.addColorStop(.5,'#241d22');grad.addColorStop(1,'#17171d');
        ctx.fillStyle=grad;ctx.fillRect(x+4,y+4,w-8,h-8);
        ctx.strokeStyle='#b87350';ctx.lineWidth=2;ctx.strokeRect(x+5,y+5,w-10,h-10);
        ctx.strokeStyle='rgba(255,173,105,.25)';ctx.lineWidth=4;
        for(let yy=y+15;yy<y+h-8;yy+=16){ctx.beginPath();ctx.moveTo(x+12,yy);ctx.lineTo(x+w-12,yy);ctx.stroke();}
        ctx.strokeStyle='rgba(255,155,85,.6)';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(cx,y+4);ctx.lineTo(cx,y+h-4);ctx.stroke();
        ctx.fillStyle='#0b191f';ctx.strokeStyle=accent;ctx.lineWidth=2;
        rr(ctx,cx-15,cy-9,30,22,5);ctx.fill();ctx.stroke();
        ctx.fillStyle=accent;rr(ctx,cx-6,cy-1,12,9,2);ctx.fill();
        ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,cy-1,5,Math.PI,0);ctx.stroke();
      }
      ctx.restore();
      const hudTop=this.worldToScreen(cx,y).y<this.hudBottom+6;
      ctx.textAlign='center';ctx.textBaseline='middle';
      if(!hudTop&&this.safeTextPoint(cx,y-22,18)){
        ctx.font=`900 ${this.worldFont(12)}px "Microsoft YaHei",sans-serif`;ctx.fillStyle=open?'#baffe8':'#ffe0bd';
        ctx.fillText(open?'安 全 通 道 开 启':'安 全 闸 门',cx,y-22);
      }
      if(this.safeTextPoint(cx,y+h+18,20)){
        ctx.font=`800 ${this.worldFont(11)}px "Microsoft YaHei",sans-serif`;
        if(open){ctx.fillStyle='rgba(155,255,225,.9)';ctx.fillText('继续向南 · 深度 '+String((state.sector||0)+2).padStart(2,'0'),cx,y+h+18);}
        else{ctx.fillStyle='rgba(255,180,140,.9)';ctx.fillText('关闭区域电源后开启',cx,y+h+18);}
      }
      ctx.restore();
      // 身后闸门在推进后闭合：允许镜头看到，但碰撞与视觉都表示无法回头。
      if((state.sector||0)>0){
        const py=door.y-C.stream.sectorHeight;
        if(this.visible(cx,py,320)){
          ctx.save();
          ctx.fillStyle='#1a2229';ctx.strokeStyle='#5b6d77';ctx.lineWidth=2;
          rr(ctx,x+2,py+2,w-4,h-4,5);ctx.fill();ctx.stroke();
          ctx.strokeStyle='rgba(150,180,190,.28)';ctx.lineWidth=3;
          for(let yy=py+10;yy<py+h-6;yy+=14){ctx.beginPath();ctx.moveTo(x+10,yy);ctx.lineTo(x+w-10,yy);ctx.stroke();}
          ctx.fillStyle='#0b151b';ctx.fillRect(cx-2,py+4,4,h-8);
          if(this.safeTextPoint(cx,py-12,18)){
            ctx.textAlign='center';ctx.textBaseline='middle';
            ctx.font=`800 ${this.worldFont(11)}px "Microsoft YaHei",sans-serif`;ctx.fillStyle='rgba(190,210,216,.7)';
            ctx.fillText('已闭合 · 继续向下',cx,py-12);
          }
          ctx.restore();
        }
      }
    }
    drawNoise(ctx,state){
      const pulses=state.noise&&state.noise.pulses||[];
      const noise=(C.colors&&C.colors.noise)||'#bfe9ff';
      for(const p of pulses){
        const age=Math.max(0,state.time-p.born),k=age/p.ttl;
        if(k>=1)continue;
        const radius=18+k*p.radius;
        ctx.save();ctx.strokeStyle=hexA(noise,(1-k)*.55);ctx.lineWidth=p.strong?3:2;
        circle(ctx,p.x,p.y,radius);ctx.stroke();
        ctx.strokeStyle=hexA(noise,(1-k)*.22);circle(ctx,p.x,p.y,radius*.68);ctx.stroke();ctx.restore();
      }
    }
    drawChips(ctx,state){
      const palette=C.colors||{};
      for(const chip of state.level.chips||[]){
        if(state.chips[chip.id]||!this.visible(chip.x,chip.y,100))continue;
        const type=chip.type||'score';
        const color=type==='emp'?(palette.empChip||'#a6b8ff'):type==='haste'?(palette.hasteChip||'#ff8b68'):(palette.dataChip||'#72e6ff');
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
      const cfg=C.camera||{},palette=C.colors||{};
      const level=state.level||L;
      const list=[...level.terminals,...(level.stabilizers||[])];
      const failed=state.status==='failed';
      const objective=R.currentObjective(state);
      const objectiveId=objective?objective.id:null;
      const hudBottom=this.hudBottom||110;
      const bottomLimit=(this.playBottom||this.H)-6;
      const zoom=this.camera.zoom||1;
      const iconRadiusPx=cfg.nodeIconRadiusPx||46,iconR=iconRadiusPx*zoom,minScale=cfg.nodeIconMinScale||.55;
      const margin=12;
      this.terminalLabels=[];
      this.terminalIcons=[];
      this.terminalBadges=[];
      const placedLabelRects=[];
      const controlRects=this.controlBounds.map(rect=>({left:rect.left-6,right:rect.right+6,top:rect.top-6,bottom:rect.bottom+6}));
      // 顶部 Toast 是 HTML 覆盖层，标签排版时也要让开，避免刚好把当前目标标题盖住。
      let toastRect=null;
      if(globalThis.document){
        const toast=globalThis.document.querySelector('#toast');
        if(toast&&toast.getBoundingClientRect){
          const key=`${toast.textContent}|${toast.classList.contains('hidden')}|${hudBottom}|${this.W}|${this.H}`;
          if(this._toastKey!==key){
            this._toastKey=key;
            this._toastRect=null;
            if(!toast.classList.contains('hidden')){
              const tr=toast.getBoundingClientRect(),cr=this.canvas.getBoundingClientRect();
              if(tr.height>0)this._toastRect={left:tr.left-cr.left-4,right:tr.right-cr.left+4,top:tr.top-cr.top-4,bottom:tr.bottom-cr.top+4};
            }
          }
          toastRect=this._toastRect;
        }
      }
      const reservedRects=toastRect?[...controlRects,toastRect]:controlRects;
      this._toastRect=toastRect;
      const nodes=[];
      for(const t of list){
        const done=t.kind==='access'?!!state.access:t.kind==='terminal'?!!state.terminals[t.id]:
          t.kind==='stabilizer'?!!(state.stabilizers&&state.stabilizers.c):!!state.powerOff;
        const current=!done&&t.id===objectiveId;
        const lock=!done&&!current&&R.nodeLock?R.nodeLock(state,t):{locked:false,reason:''};
        const screen=this.worldToScreen(t.x,t.y);
        // 远在屏外的点位交给目标箭头，屏幕边缘附近的图标继续画。
        if(screen.x<-iconR-40||screen.x>this.W+iconR+40||screen.y<-iconR-40||screen.y>this.H+iconR+40)continue;
        nodes.push({t,done,current,lock,screen,seqIndex:state.sequence?state.sequence.order.indexOf(t.id):-1});
      }
      // 当前目标优先占位，锁定节点其次，已完成卡片最后。
      const priority=node=>node.current?0:node.done?2:1;
      nodes.sort((a,b)=>priority(a)-priority(b));
      // —— 图标层：世界坐标绘制，被 HUD/操作区裁切时缩小而不是删除 ——
      const station=C.station||{};
      for(const node of nodes){
        const {t,screen}=node;
        const base=node.done?(palette.mint||'#72f6d2'):node.current?(palette.objective||'#ffd36a'):
          t.kind==='power'?(palette.power||'#b48cff'):node.lock.locked?(palette.locked||'#8295a1'):'#78909a';
        node.color=base;
        const stack=controlRects.filter(rect=>rect.right>screen.x-iconR&&rect.left<screen.x+iconR);
        let limitBottom=this.H-8;
        for(const rect of stack)limitBottom=Math.min(limitBottom,rect.top-4);
        const roomTop=screen.y-(hudBottom+2),roomBottom=limitBottom-screen.y;
        const room=Math.min(roomTop,roomBottom);
        const scale=room>=iconR?1:Math.max(minScale,room/Math.max(1,iconR));
        const r=iconR*scale;
        let drawScreen={x:screen.x,y:screen.y};
        const rawRect={left:screen.x-r,right:screen.x+r,top:screen.y-r,bottom:screen.y+r};
        let blocked=controlRects.some(c=>rectsOverlap(rawRect,c,0));
        const centerInControl=controlRects.some(c=>screen.x>c.left&&screen.x<c.right&&screen.y>c.top&&screen.y<c.bottom);
        const clipTop=rawRect.top<hudBottom&&rawRect.bottom>hudBottom;
        const clipBottom=rawRect.bottom>bottomLimit&&rawRect.top<this.H;
        // 非当前点位只要图标相交/中心落进操作区，或压到可视游玩区下沿，图标和标签整块隐藏。
        if((blocked||centerInControl||clipBottom)&&!node.current){
          node.suppressed=true;
          node.icon={drawn:false,scale,rect:rawRect,screen:drawScreen,color:base};
          continue;
        }
        const needsClamp=blocked||centerInControl||clipTop||clipBottom;
        // 当前目标绝不允许被整块剔除：缩小后仍越界时，把图标夹进可视游玩区并画连线。
        if(needsClamp&&node.current){
          const minY=hudBottom+r+6,maxY=bottomLimit-r-6;
          const minX=r+6,maxX=this.W-r-6;
          drawScreen={
            x:maxX<minX?(minX+maxX)/2:Math.max(minX,Math.min(maxX,screen.x)),
            y:maxY<minY?(minY+maxY)/2:Math.max(minY,Math.min(maxY,screen.y))
          };
          blocked=false;
        }
        const rect={left:drawScreen.x-r,right:drawScreen.x+r,top:drawScreen.y-r,bottom:drawScreen.y+r};
        node.icon={drawn:!blocked,scale,rect,screen:drawScreen,color:base};
        // 统一地面贴片 + 与读条同步的站位环：每个站定点一枚，完成/锁定沿用同款。
        const progress=state.interaction&&state.interaction.id===t.id?Math.max(0,Math.min(1,state.interaction.progress)):0;
        ctx.save();ctx.translate(t.x,t.y);ctx.globalAlpha=failed?.3:1;
        const py=station.offsetY||40;
        ctx.fillStyle=hexA(base,node.current?.14:.08);
        ctx.beginPath();ctx.ellipse(0,py,station.patchRx||46,station.patchRy||16,0,0,TAU);ctx.fill();
        ctx.strokeStyle=hexA(base,node.current?.55:.3);ctx.lineWidth=node.current?2.5:2;
        if(node.lock.locked)ctx.setLineDash([7,6]);
        ctx.beginPath();ctx.ellipse(0,py,station.patchRx||46,station.patchRy||16,0,0,TAU);ctx.stroke();ctx.setLineDash([]);
        if(progress>0){
          ctx.strokeStyle=hexA(base,.95);ctx.lineWidth=3.5;ctx.lineCap='round';
          ctx.beginPath();ctx.ellipse(0,py,station.ringRx||38,station.ringRy||13,0,-Math.PI/2,-Math.PI/2+TAU*progress);ctx.stroke();
        }
        ctx.restore();
        this.terminalIcons.push({id:t.id,...rect,color:base});
        if(blocked)continue;
        const drawPos=(drawScreen.x===screen.x&&drawScreen.y===screen.y)?{x:t.x,y:t.y}:this.screenToWorld(drawScreen.x,drawScreen.y);
        if(drawScreen.x!==screen.x||drawScreen.y!==screen.y){
          ctx.save();ctx.strokeStyle=hexA(base,.34);ctx.lineWidth=1.5;ctx.setLineDash([5,5]);
          ctx.beginPath();ctx.moveTo(t.x,t.y);ctx.lineTo(drawPos.x,drawPos.y);ctx.stroke();ctx.setLineDash([]);ctx.restore();
        }
        const pulse=1+Math.sin(this.time*3+t.x)*.06;
        ctx.save();ctx.translate(drawPos.x,drawPos.y);ctx.scale(pulse*scale,pulse*scale);
        ctx.globalAlpha=failed?.32:node.done?.78:1;
        ctx.strokeStyle=hexA(base,.35);ctx.lineWidth=2;
        if(node.lock.locked)ctx.setLineDash([9,7]);
        circle(ctx,0,0,44);ctx.stroke();ctx.setLineDash([]);
        if(node.current){
          ctx.strokeStyle=hexA(palette.objective||'#ffd36a',.9);ctx.lineWidth=2;ctx.setLineDash([7,6]);
          circle(ctx,0,0,54);ctx.stroke();ctx.setLineDash([]);
        }
        ctx.fillStyle=node.done?'#0b201d':'#0a1821';ctx.strokeStyle=base;ctx.lineWidth=node.current?3.5:2.5;
        rr(ctx,-25,-30,50,60,10);ctx.fill();ctx.stroke();
        ctx.fillStyle=hexA(base,.2);rr(ctx,-17,-21,34,25,5);ctx.fill();
        const glyph=node.done?'✓':t.kind==='power'?'⏻':t.kind==='access'?'⌁':t.kind==='stabilizer'?'ϟ':String(t.id).toUpperCase();
        ctx.fillStyle=base;ctx.font='900 17px monospace';ctx.textAlign='center';ctx.fillText(glyph,0,-2);
        if(node.lock.locked){
          // 锁定标记：虚线外环 + 卡片内的锁，和琥珀色当前目标明确区分。
          ctx.strokeStyle=base;ctx.fillStyle='rgba(10,24,33,.96)';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(0,20,4.5,Math.PI,0);ctx.stroke();
          rr(ctx,-7,20,14,10,2);ctx.fill();ctx.stroke();
        }
        ctx.restore();
      }
      // 失败复盘只保留现场与发现者，终端标题不再抢夺焦点。
      if(failed)return;
      const titlePx=cfg.objectiveTitlePx||12,subPx=cfg.objectiveSubPx||10,seqPx=cfg.objectiveSeqPx||10,gap=cfg.objectiveLabelGap||48;
      const allNodes=state.sequence?state.sequence.index>=3:!!(state.terminals.a&&state.terminals.b);
      ctx.save();ctx.setTransform(this.dpr,0,0,this.dpr,0,0);ctx.textAlign='center';
      const playerScreen=this.worldToScreen((this.playerRender||state.player).x,(this.playerRender||state.player).y);
      for(const node of nodes){
        const {t,screen}=node;
        if(node.suppressed)continue;
        const anchorScreen=node.icon.screen||screen;
        // 图标已离屏时不再画悬空标签，方向与身份交给目标箭头。
        if(anchorScreen.x<4||anchorScreen.x>this.W-4||anchorScreen.y<hudBottom+2||anchorScreen.y>bottomLimit-2)continue;
        // —— 标签层：全部按屏幕像素排版，不随相机缩放 ——
        let baseTitle=t.label;
        if(t.kind==='power')baseTitle='AI 总电源';
        else if(state.sequence&&node.seqIndex>=0)baseTitle=`${node.seqIndex+1}/3 · ${t.label}`;
        const doneSuffix=t.kind==='access'?'已接入':t.kind==='terminal'?'已破解':t.kind==='stabilizer'?'已稳压':'已关闭';
        const title=node.done?`✓ ${baseTitle} · ${doneSuffix}`:baseTitle;
        let subtitle='';
        if(node.done){
          subtitle=t.kind==='access'?'数据库权限已解锁':t.kind==='terminal'?'终端已上线 · 进度已保存':
            t.kind==='stabilizer'?'稳压完成 · 进度已保存':'安全模式已启用';
        }else if(node.current){
          subtitle=t.kind==='access'?'当前目标 · 站定自动接入':t.kind==='power'?'当前目标 · 站定自动断电':
            t.kind==='stabilizer'?'当前目标 · 稳压会发出噪声':'当前目标 · 破解会发出噪声';
        }else if(node.lock.locked){
          // 所有锁定文案统一来自 nodeLock，避免渲染层自己写死。
          subtitle=node.lock.reason||'锁定';
        }else if(state.sequence&&node.seqIndex>=0){
          subtitle='待解锁 · 先完成当前目标';
        }else if(t.kind==='power'){
          subtitle=allNodes?'权限已解除':'需要完成稳压顺序';
        }
        ctx.font=`800 ${titlePx}px "Microsoft YaHei",sans-serif`;
        const titleWidth=ctx.measureText(title).width;
        ctx.font=`700 ${subPx}px "Microsoft YaHei",sans-serif`;
        const subtitleWidth=subtitle?ctx.measureText(subtitle).width:0;
        const half=Math.max(titleWidth,subtitleWidth)/2+3;
        const anchorX=Math.max(margin+half,Math.min(this.W-margin-half,anchorScreen.x));
        const blockH=subtitle?titlePx+3+subPx+2:titlePx+4;
        const rectOf=(top,cx)=>{
          const center=cx==null?anchorX:cx;
          return {left:center-half,right:center+half,top,bottom:top+blockH,cx:center};
        };
        // 玩家站到点位附近时标签必须留在图标上方，绝不能落到玩家脚下。
        const nearPlayer=Math.hypot(anchorScreen.x-playerScreen.x,anchorScreen.y-playerScreen.y)<70;
        const playerRect={left:playerScreen.x-18,right:playerScreen.x+18,top:playerScreen.y-22,bottom:playerScreen.y+22};
        // 玩家矩形与 HUD、Toast、操作区一样参与避让，避免近距离读条时角色压住唯一的引导标签。
        const fits=rect=>rect.top>=hudBottom+4&&rect.bottom<=bottomLimit&&
          !reservedRects.some(c=>rectsOverlap(rect,c,2))&&!rectsOverlap(rect,playerRect,2);
        const clear=rect=>!placedLabelRects.some(r=>rectsOverlap(rect,r,2));
        const ir=iconR*(node.icon.scale||1);
        const side=[];
        for(const sideX of [anchorScreen.x+ir+half+8,anchorScreen.x-ir-half-8]){
          if(sideX-half<margin||sideX+half>this.W-margin)continue;
          side.push(rectOf(anchorScreen.y-blockH/2,sideX));
        }
        const abovePlayer=rectOf(playerRect.top-blockH-4);
        const belowPlayer=rectOf(playerRect.bottom+4);
        const above=[rectOf(anchorScreen.y-gap-blockH),abovePlayer,
          rectOf(anchorScreen.y-gap-blockH-28),rectOf(anchorScreen.y-gap-blockH-56)];
        const below=[rectOf(anchorScreen.y+gap),belowPlayer,
          rectOf(anchorScreen.y+gap+28),rectOf(anchorScreen.y+gap+56)];
        const ordered=[...above,...below,...side];
        let placement=ordered.find(rect=>fits(rect)&&clear(rect));
        if(!placement&&(node.current||nearPlayer||!node.icon.drawn)){
          // 退一步仍优先避开其他标签；只有当前目标允许最后忽略轻微重叠。
          const wide=[...above,...below,...side];
          if(toastRect)wide.push(rectOf(toastRect.top-blockH-6),rectOf(toastRect.bottom+6));
          placement=wide.find(rect=>fits(rect)&&clear(rect))||(node.current?wide.find(fits):null);
        }
        if(!placement&&(node.current||nearPlayer||!node.icon.drawn)){
          // 最终兜底：夹进可视区，并优先挪到玩家上方/下方，保证近距离时标签不被角色挡住。
          let top=Math.max(hudBottom+4,Math.min(bottomLimit-blockH,anchorScreen.y-gap-blockH));
          if(rectsOverlap(rectOf(top),playerRect,2)){
            const up=playerRect.top-blockH-4,down=playerRect.bottom+4;
            top=up>=hudBottom+4?up:(down+blockH<=bottomLimit?down:top);
          }
          const hit=reservedRects.find(c=>rectsOverlap(rectOf(top),c,2));
          if(hit&&hit.top-blockH-4>=hudBottom+4)top=hit.top-blockH-4;
          placement=rectOf(top);
        }
        if(!placement)continue;
        placedLabelRects.push(placement);
        const color=node.done?(palette.mint||'#72f6d2'):node.current?(palette.objective||'#ffd36a'):
          node.lock.locked?(palette.locked||'#8295a1'):'#9fb9c2';
        node.color=color;
        const labelX=placement.cx==null?anchorX:placement.cx;
        const titleY=placement.top+titlePx;
        ctx.lineWidth=3;ctx.strokeStyle='rgba(3,10,16,.88)';
        ctx.font=`800 ${titlePx}px "Microsoft YaHei",sans-serif`;
        ctx.strokeText(title,labelX,titleY);ctx.fillStyle=color;ctx.fillText(title,labelX,titleY);
        if(subtitle){
          const subY=titleY+3+subPx;
          ctx.font=`700 ${subPx}px "Microsoft YaHei",sans-serif`;
          ctx.strokeText(subtitle,labelX,subY);
          ctx.fillStyle=node.done?'#9dffe0':node.current?'#ffe7a5':node.lock.locked?'#93a6b3':'#c5a0a8';
          ctx.fillText(subtitle,labelX,subY);
        }
        // 站到当前目标附近时箭头会让位，用标签外圈脉冲继续做方向/焦点引导。
        const pw=this.playerRender||state.player;
        const pulseActive=!!node.current&&Math.hypot(t.x-pw.x,t.y-pw.y)<=C.interaction.range*(cfg.objectiveSuppressRangeMul||2);
        const pulseRect=pulseActive?{left:placement.left-5,right:placement.right+5,top:placement.top-4,bottom:placement.top+blockH+4}:null;
        if(pulseActive){
          const alpha=(cfg.objectivePulseAlpha||.3)+(Math.sin(this.time*(cfg.objectivePulseSpeed||4.5))*.5+.5)*.28;
          ctx.strokeStyle=hexA(palette.objective||'#ffd36a',alpha);ctx.lineWidth=1.5;
          rr(ctx,pulseRect.left,pulseRect.top,pulseRect.right-pulseRect.left,pulseRect.bottom-pulseRect.top,8);ctx.stroke();
        }
        this.terminalLabels.push({id:t.id,text:title,subtitle,screenX:labelX,y:titleY,width:half*2,titleWidth,subtitleWidth,
          left:placement.left,right:placement.right,top:placement.top,bottom:placement.bottom,
          placement:placement.top<anchorScreen.y?'above':'below',titlePx,subPx,color,pulse:pulseRect,icon:node.icon});
      }
      // —— 稳压序号徽标：标签排完后单独找空位，任何正文重叠或图标离屏都直接隐藏 ——
      const badgeRects=[];
      for(const node of nodes){
        if(node.seqIndex<0||!node.icon.drawn)continue;
        const s=node.icon.screen||node.screen;
        if(s.y<hudBottom+4||s.y>bottomLimit-4||s.x<4||s.x>this.W-4)continue;
        const ir=iconR*(node.icon.scale||1),br=Math.max(7,seqPx*.72);
        const candidates=[
          [s.x+ir*0.62,s.y-ir*0.62],[s.x-ir*0.62,s.y-ir*0.62],
          [s.x+ir*0.62,s.y+ir*0.62],[s.x-ir*0.62,s.y+ir*0.62],
          [s.x+ir+br+2,s.y],[s.x-ir-br-2,s.y]
        ];
        let spot=null;
        for(const [cx,cy] of candidates){
          const bx=Math.max(br+2,Math.min(this.W-br-2,cx)),by=Math.max(hudBottom+br+2,Math.min(bottomLimit-br-2,cy));
          const rect={left:bx-br,right:bx+br,top:by-br,bottom:by+br};
          if(reservedRects.some(c=>rectsOverlap(rect,c,2)))continue;
          if(placedLabelRects.some(r=>rectsOverlap(rect,r,2)))continue;
          if(badgeRects.some(r=>rectsOverlap(rect,r,2)))continue;
          spot={x:bx,y:by,rect};break;
        }
        if(!spot)continue;
        badgeRects.push(spot.rect);
        this.terminalBadges.push({id:node.t.id,x:spot.x,y:spot.y,rect:spot.rect});
        const color=node.color||palette.objective||'#ffd36a';
        ctx.font=`1000 ${seqPx}px "Microsoft YaHei",sans-serif`;ctx.textBaseline='middle';
        ctx.fillStyle='#0a1821';ctx.strokeStyle=color;ctx.lineWidth=1.5;circle(ctx,spot.x,spot.y,br);ctx.fill();ctx.stroke();
        ctx.fillStyle=color;ctx.fillText(String(node.seqIndex+1),spot.x,spot.y+1);ctx.textBaseline='alphabetic';
      }
      ctx.restore();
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
        if(!dim&&g.contestTarget){ctx.save();ctx.fillStyle=(C.colors&&C.colors.threatSoft)||'#ff9a6a';ctx.font='1000 12px "Microsoft YaHei"';ctx.textAlign='center';ctx.fillText('争夺芯片',gx,gy-52);ctx.restore();}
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
        else if(!dim&&g.investigate){ctx.fillStyle=(C.colors&&C.colors.threatSoft)||'#ff9a6a';ctx.font='1000 18px sans-serif';ctx.textAlign='center';ctx.fillText('?',gx,gy-30);}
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
      ctx.fillStyle='rgba(8,26,36,.92)';ctx.strokeStyle='#62d9ff';ctx.lineWidth=1.2;
      rr(ctx,bx-bw/2,by-bh/2,bw,bh,8);ctx.fill();ctx.stroke();
      ctx.fillStyle='#d6f4ff';ctx.fillText(label,bx,by+1);ctx.restore();
    }
    drawPlayer(ctx,state){
      const p=state.player,pos=this.playerRender||p,px=pos.x,py=pos.y;
      const coverColor=p.coverState==='exposed'?'#ff5f68':p.coverState==='search'?'#ff9a6a':'#72f6d2';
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
    drawObjectiveArrow(ctx,state){
      // 箭头与 HUD 目标卡同源：只读 R.currentObjective，不再自己推断阶段。
      const o=R.currentObjective(state);
      if(!o)return;
      const s=this.worldToScreen(o.x,o.y);
      const hud=globalThis.document&&globalThis.document.querySelector('.top-hud');
      const joy=globalThis.document&&globalThis.document.querySelector('#joystick');
      const top=Math.max(150,(hud?hud.getBoundingClientRect().bottom:100)+48);
      const bottom=Math.max(top+70,Math.min((joy?joy.getBoundingClientRect().top:this.H-150)-82,this.controlTop()-70));
      const tag=o.id==='a'?'A':o.id==='b'?'B':o.id==='c'?'C':o.id==='power'?'电源':o.id==='access'?'接入':'闸门';
      const dist=Math.round(Math.hypot(o.x-state.player.x,o.y-state.player.y)/10);
      const obstacles=[...(this.terminalLabels||[]),...(this.terminalIcons||[])];
      if(this._toastRect)obstacles.push(this._toastRect);
      const hitsLabel=rect=>obstacles.some(label=>rectsOverlap(rect,label,4));
      this.arrowLayout={top,bottom,visible:false,targetId:o.id,tag,dist};
      if(state.cover&&state.cover.taunt&&state.time<(state.cover.tauntUntil||0))return;
      // 当前目标已在屏内且玩家就在 2 倍交互半径内：不再画箭头，标签外圈脉冲接手引导。
      const nearObjective=Math.hypot(o.x-state.player.x,o.y-state.player.y)<=C.interaction.range*(C.camera.objectiveSuppressRangeMul||2);
      if(nearObjective&&s.x>0&&s.x<this.W&&s.y>this.hudBottom&&s.y<(this.playBottom||this.H)){
        this.arrowLayout={top,bottom,visible:false,suppressed:true,targetId:o.id,tag,dist,text:null};
        return;
      }
      if(s.x>55&&s.x<this.W-55&&s.y>top+18&&s.y<bottom){
        this.arrowLayout={top,bottom,visible:true,x:s.x,y:s.y,distanceY:s.y+25,targetId:o.id,tag,dist};
        return;
      }
      const cx=this.W/2,cy=(top+bottom)/2,dx=s.x-cx,dy=s.y-cy,a=Math.atan2(dy,dx);
      const rx=Math.max(70,this.W/2-62),ry=Math.max(35,(bottom-top)/2);
      const base={x:Math.max(62,Math.min(this.W-62,cx+Math.cos(a)*rx)),y:Math.max(top+18,Math.min(bottom-30,cy+Math.sin(a)*ry))};
      // 箭头本体沿目标方向向内收，避开已排好的点位标签（错序时 A 标签也可能挡在箭头上）。
      let arrow=base;
      for(const back of [0,26,52,78,104,130]){
        for(const side of [0,-34,34,-68,68]){
          const px=Math.max(62,Math.min(this.W-62,cx+Math.cos(a)*(rx-back)-Math.sin(a)*side));
          const py=Math.max(top+18,Math.min(bottom-30,cy+Math.sin(a)*(ry-back)+Math.cos(a)*side));
          if(!hitsLabel({left:px-16,right:px+16,top:py-16,bottom:py+16})){arrow={x:px,y:py};break;}
        }
        if(arrow!==base)break;
      }
      ctx.save();ctx.translate(arrow.x,arrow.y);ctx.rotate(a);
      ctx.fillStyle=C.colors&&C.colors.objective||'#ffd36a';
      ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=10;
      ctx.beginPath();ctx.moveTo(14,0);ctx.lineTo(-9,-9);ctx.lineTo(-4,0);ctx.lineTo(-9,9);ctx.closePath();ctx.fill();ctx.restore();
      const text=`${tag} · ${dist}m`;
      ctx.save();ctx.font='800 10px "Microsoft YaHei",sans-serif';ctx.textAlign='center';
      const tw=ctx.measureText(text).width;
      const textRect=c=>({left:c.x-tw/2-3,right:c.x+tw/2+3,top:c.y-11,bottom:c.y+4});
      const candidates=[];
      for(const dy of [26,-26,44,-44,62,-62]){
        for(const dx of [0,tw/2+26,-tw/2-26,tw+56,-tw-56]){
          const tx=Math.max(40+tw/2,Math.min(this.W-40-tw/2,arrow.x+dx));
          candidates.push({x:tx,y:Math.max(top+12,Math.min(bottom-8,arrow.y+dy))});
        }
      }
      let spot=null,bestHits=Infinity;
      for(const c of candidates){
        const hits=obstacles.filter(o=>rectsOverlap(textRect(c),o,3)).length;
        if(!hits){spot=c;bestHits=0;break;}
        if(hits<bestHits){bestHits=hits;spot=c;}
      }
      // 找不到完全空位时暂隐距离文字，绝不压住目标副标题。
      if(spot&&bestHits===0){
        ctx.lineWidth=3;ctx.strokeStyle='rgba(3,10,16,.85)';ctx.strokeText(text,spot.x,spot.y);
        ctx.fillStyle='#ffe7a5';ctx.fillText(text,spot.x,spot.y);
      }
      ctx.restore();
      this.arrowLayout={top,bottom,visible:false,x:arrow.x,y:arrow.y,distanceY:spot?spot.y:arrow.y+26,targetId:o.id,tag,dist,
        text:spot&&bestHits===0?text:null};
    }
  }
  return Renderer;
});
