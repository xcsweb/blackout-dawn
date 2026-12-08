(function(root){
  'use strict';
  class Input{
    constructor(canvas){
      this.canvas=canvas;this.keys=new Set();this.joy={x:0,y:0,id:null};this.interact=false;this.empQueued=false;
      this.onPause=null;this.onEmp=null;this.onInteractContext=null;
      window.addEventListener('keydown',e=>{
        const k=e.key.toLowerCase();
        if(['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d','e',' '].includes(k))e.preventDefault();
        this.keys.add(k);
        if(k==='escape'&&this.onPause)this.onPause();
        if(k==='q'&&this.onEmp)this.onEmp();
        if(k==='e'||k===' ')this.interact=true;
      });
      window.addEventListener('keyup',e=>{const k=e.key.toLowerCase();this.keys.delete(k);if(k==='e'||k===' ')this.interact=false;});
      window.addEventListener('blur',()=>this.reset());
      const joy=document.getElementById('joystick'),knob=document.getElementById('joystick-knob');
      if(joy){
        const update=e=>{
          const t=[...e.touches||[]].find(t=>t.identifier===this.joy.id)||e.touches&&e.touches[0]||e;
          if(!Number.isFinite(t.clientX)||!Number.isFinite(t.clientY))return;
          const r=joy.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
          let dx=t.clientX-cx,dy=t.clientY-cy,len=Math.hypot(dx,dy),max=40;
          if(len>max){dx=dx/len*max;dy=dy/len*max;}
          this.joy.x=dx/max;this.joy.y=dy/max;
          knob.style.transform=`translate(${dx}px,${dy}px)`;
        };
        joy.addEventListener('pointerdown',e=>{e.preventDefault();this.joy.id=e.pointerId;try{joy.setPointerCapture(e.pointerId);}catch(err){}update(e);});
        joy.addEventListener('pointermove',e=>{if(e.pointerId===this.joy.id){e.preventDefault();update(e);}});
        const end=e=>{if(e.pointerId===this.joy.id){this.joy.id=null;this.joy.x=0;this.joy.y=0;knob.style.transform='translate(0,0)';}};
        joy.addEventListener('pointerup',end);joy.addEventListener('pointercancel',end);
      }
      const interact=document.getElementById('btn-interact');
      if(interact){
        const down=e=>{e.preventDefault();this.interact=true;try{interact.setPointerCapture&&interact.setPointerCapture(e.pointerId);}catch(err){}};
        const up=e=>{e.preventDefault();this.interact=false;};
        interact.addEventListener('pointerdown',down);interact.addEventListener('pointerup',up);interact.addEventListener('pointercancel',up);interact.addEventListener('lostpointercapture',up);
      }
      const emp=document.getElementById('btn-emp');
      if(emp)emp.addEventListener('pointerdown',e=>{e.preventDefault();if(this.onEmp)this.onEmp();});
    }
    vector(){
      let x=this.joy.x,y=this.joy.y;
      if(this.keys.has('a')||this.keys.has('arrowleft'))x-=1;
      if(this.keys.has('d')||this.keys.has('arrowright'))x+=1;
      if(this.keys.has('w')||this.keys.has('arrowup'))y-=1;
      if(this.keys.has('s')||this.keys.has('arrowdown'))y+=1;
      const l=Math.hypot(x,y);if(l>1){x/=l;y/=l;}
      return {x,y,interact:this.interact};
    }
    reset(){this.keys.clear();this.joy={x:0,y:0,id:null};this.interact=false;const knob=document.getElementById('joystick-knob');if(knob)knob.style.transform='translate(0,0)';}
  }
  root.BlackoutInput=Input;
})(typeof globalThis!=='undefined'?globalThis:this);
