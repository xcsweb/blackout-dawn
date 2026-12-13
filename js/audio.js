(function(root){
  'use strict';
  class AdaptiveAudio{
    constructor(settings){
      this.settings=settings||{sfx:true,music:true};
      this.ctx=null;this.musicTimer=null;this.step=0;this.mode='silent';this.previousMode='silent';
      this.lastAlert={hit:0,failed:0,chase:0};this.lastHeartbeat=-99;
      this.stats={musicSteps:0,notes:0,metal:0,heartbeats:0,alerts:0,sfx:0,stoppedNodes:0};
      this.activeNodes=new Set();this.now=()=>this.ctx?this.ctx.currentTime:0;
      this.musicBuffer=null;this.musicSource=null;this.musicGain=null;this.musicFilter=null;
      this.musicLoad='idle';this.musicPlaying=false;this.trackName='Passing Action';
    }
    ensure(){
      try{
        if(!this.ctx){
          const AC=root.AudioContext||root.webkitAudioContext;if(!AC)return null;
          this.ctx=new AC();
        }
        if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
        if(!this.musicTimer)this.musicTimer=setInterval(()=>this.tickMusic(),220);
        this.loadMusic();
        return this.ctx;
      }catch(e){this.ctx=null;return null;}
    }
    setEnabled(kind,value){
      this.settings[kind]=!!value;
      if(kind==='music'&&!value)this.stopMusic();
      if(value)this.ensure();
    }
    async loadMusic(){
      if(this.musicLoad!=='idle')return this.musicLoad;
      this.musicLoad='loading';
      try{
        const response=await fetch('assets/audio/passing-action.mp3',{cache:'force-cache'});
        if(!response.ok)throw new Error(`HTTP ${response.status}`);
        const data=await response.arrayBuffer();
        this.musicBuffer=await this.ctx.decodeAudioData(data);
        this.musicLoad='ready';
        this.applyMusicMode(true);
      }catch(e){this.musicLoad='fallback';}
      return this.musicLoad;
    }
    startMusic(){
      const ctx=this.ensure();if(!ctx||!this.settings.music||!this.musicBuffer||this.musicPlaying)return;
      const source=ctx.createBufferSource(),gain=ctx.createGain(),filter=ctx.createBiquadFilter();
      source.buffer=this.musicBuffer;source.loop=true;source.playbackRate.value=.94;
      filter.type='lowpass';filter.frequency.value=1900;filter.Q.value=.3;
      gain.gain.value=0;
      source.connect(filter);filter.connect(gain);gain.connect(ctx.destination);source.start();
      this.musicSource=source;this.musicGain=gain;this.musicFilter=filter;this.musicPlaying=true;
      this.stats.musicStarts=(this.stats.musicStarts||0)+1;
    }
    stopMusic(fade=.18){
      if(!this.ctx||!this.musicGain){this.musicPlaying=false;return;}
      const now=this.ctx.currentTime,g=this.musicGain.gain;
      g.cancelScheduledValues(now);g.setValueAtTime(Math.max(.0001,g.value),now);
      g.exponentialRampToValueAtTime(.0001,now+fade);
      const source=this.musicSource;
      setTimeout(()=>{try{source&&source.stop();}catch(e){}},fade*1000+40);
      this.musicSource=null;this.musicGain=null;this.musicFilter=null;this.musicPlaying=false;
    }
    applyMusicMode(immediate){
      if(!this.ctx)return;
      const active=['explore','suspicious','chase'].includes(this.mode)&&this.settings.music&&!(root.document&&root.document.hidden);
      if(active)this.startMusic();else{this.stopMusic(immediate?.02:.16);return;}
      if(!this.musicGain)return;
      const config={
        explore:{volume:.62,rate:.94,cutoff:1900},
        suspicious:{volume:.72,rate:1.0,cutoff:3000},
        chase:{volume:.82,rate:1.08,cutoff:4800}
      }[this.mode]||{volume:.62,rate:.94,cutoff:1900};
      const now=this.ctx.currentTime,timing=immediate?.035:.32;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(config.volume,now,timing);
      this.musicSource.playbackRate.setTargetAtTime(config.rate,now,timing);
      this.musicFilter.frequency.setTargetAtTime(config.cutoff,now,timing);
    }
    snapshot(state){
      let mode='silent';
      if(state&&state.status==='playing'){
        const chasing=state.guards.some(g=>g.mode==='chase');
        mode=chasing||state.alert>65?'chase':state.alert>24?'suspicious':'explore';
      }else if(state&&state.status==='failed')mode='failed';
      else if(state&&state.won)mode='safe';
      else if(state&&state.status==='paused')mode='paused';
      this.previousMode=this.mode;this.mode=mode;
      if(this.mode!==this.previousMode||!this.musicPlaying)this.applyMusicMode();
      return {mode,previousMode:this.previousMode,stats:{...this.stats},activeNodes:this.activeNodes.length,
        ctxState:this.ctx?this.ctx.state:'uninitialized',musicLoad:this.musicLoad,musicPlaying:this.musicPlaying,
        track:this.trackName,lastAlert:{...this.lastAlert}};
    }
    track(node,stopAt){
      this.activeNodes.add(node);
      const cleanup=()=>{this.activeNodes.delete(node);this.stats.stoppedNodes++;};
      node.addEventListener&&node.addEventListener('ended',cleanup,{once:true});
      setTimeout(cleanup,Math.max(0,(stopAt-this.now())*1000+120));
    }
    tone(options){
      const ctx=this.ensure();if(!ctx)return false;
      const now=ctx.currentTime+(options.delay||0),osc=ctx.createOscillator(),gain=ctx.createGain();
      osc.type=options.type||'sine';osc.frequency.setValueAtTime(options.freq||220,now);
      if(options.endFreq)osc.frequency.exponentialRampToValueAtTime(Math.max(20,options.endFreq),now+(options.duration||.2));
      const vol=options.volume||.02,attack=options.attack||.015,duration=options.duration||.2;
      gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(vol,now+attack);
      gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
      osc.connect(gain);gain.connect(ctx.destination);osc.start(now);osc.stop(now+duration+.03);
      this.track(osc,now+duration+.03);return true;
    }
    tickHeartbeat(mode){
      const interval={explore:1.25,suspicious:.82,chase:.5}[mode]||1.25,now=this.now();
      if(now-this.lastHeartbeat<interval)return false;
      this.lastHeartbeat=now;this.stats.heartbeats++;
      const volume={explore:.012,suspicious:.018,chase:.025}[mode]||.012;
      this.tone({freq:72,endFreq:44,duration:.13,volume,type:'sine',attack:.012});
      this.tone({freq:62,endFreq:40,duration:.11,volume:volume*.72,type:'sine',attack:.01,delay:.15});
      return true;
    }
    tickMusic(){
      if(!this.settings.music||!this.ctx)return false;
      const mode=this.mode;
      if(!['explore','suspicious','chase'].includes(mode)||root.document&&root.document.hidden)return false;
      this.tickHeartbeat(mode);
      if(this.musicPlaying)return false; // 真实曲目负责背景；加载失败时才使用下方合成兜底。
      this.stats.musicSteps++;
      const interval=mode==='chase'?2:mode==='suspicious'?3:5;
      if(this.step++%interval!==0)return;
      const bass=mode==='chase'?55:mode==='suspicious'?49:43.65;
      const pattern=mode==='chase'?[1,1.5,1.25,2]:[1,0,1.5,0];
      const mult=pattern[Math.floor(this.step/interval)%pattern.length];
      if(!mult)return true;
      this.stats.notes++;
      this.tone({freq:bass*mult,endFreq:bass*.92,duration:mode==='chase'?.18:.42,volume:mode==='chase'?.026:.014,
        type:mode==='chase'?'sawtooth':'triangle',attack:.01});
      if(mode==='explore'&&this.stats.notes%8===0){
        this.stats.metal++;
        this.tone({freq:880,endFreq:620,duration:.55,volume:.004,type:'sine',attack:.08});
      }
      return true;
    }
    sfx(kind){
      if(!this.settings.sfx)return false;
      const now=this.now();
      const throttle={hit:.8,failed:2.5,chase:3.5,'stabilizer-noise':.75}[kind]||0;
      if(throttle&&now-(this.lastAlert[kind]||-99)<throttle)return false;
      if(this.lastAlert[kind]!==undefined)this.lastAlert[kind]=now;
      this.stats.sfx++;
      if(kind==='hit'||kind==='failed'){
        this.stats.alerts++;
        this.tone({freq:kind==='failed'?190:320,endFreq:70,duration:kind==='failed'?.7:.32,volume:.045,type:'sawtooth'});
        this.tone({freq:kind==='failed'?145:240,endFreq:55,duration:.55,volume:.028,type:'square',delay:.16});
        return true;
      }
      if(kind==='chase'){
        this.stats.alerts++;
        this.tone({freq:520,endFreq:760,duration:.16,volume:.025,type:'square'});
        this.tone({freq:620,endFreq:880,duration:.18,volume:.022,type:'square',delay:.22});
        return true;
      }
      const presets={click:[520,700,.1],emp:[130,45,.32],complete:[660,990,.3],power:[70,32,.8],terminal:[520,780,.24],'stabilizer-noise':[330,240,.16]};
      const p=presets[kind]||[440,560,.16];
      return this.tone({freq:p[0],endFreq:p[1],duration:p[2],volume:kind==='power'?.045:.026,
        type:kind==='emp'?'sawtooth':'sine'});
    }
    powerOff(){
      if(!this.settings.sfx)return false;
      this.stats.alerts++;
      this.tone({freq:220,endFreq:55,duration:.8,volume:.035,type:'sawtooth'});
      [330,440,660].forEach((f,i)=>this.tone({freq:f,duration:.5,volume:.012,type:'sine',delay:.35+i*.18}));
      return true;
    }
    reset(){this.step=0;this.mode='silent';this.stopMusic(.03);}
  }
  root.BlackoutAudio=AdaptiveAudio;
})(typeof globalThis!=='undefined'?globalThis:this);
