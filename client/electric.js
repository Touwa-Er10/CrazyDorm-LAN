import { THREE, V, canvasTexture } from './gfx.js';
import { run, later, ease } from './anim.js';

let ctx;
export function showBox(s,ui,send) {
  const root=document.getElementById('electric');
  root.replaceChildren();
  if(!['SWITCH','VERDICT'].includes(s.phase)) return;
  const p=s.players.find(x=>x.id===s.chooser), result=s.phase==='VERDICT', mine=s.you===p.id;
  const remaining=6-p.used.toString(2).split('1').length+1;
  const buttons=Array.from({length:6},(_,i)=>{
    const k=i+1, used=p.used & (1<<i), selected=result && s.key===k;
    const btn=h('button',{class:(used?'down ':'')+(selected?(s.shocked?'zap':'safe'):''),
      disabled:result || !mine || used,onclick:()=>{
        if(window.AudioContext){ctx ||= new AudioContext();ctx.resume();}
        send({t:'press',key:k,seq:s.seq});
      },'aria-label':String(k)});
    btn.innerHTML='<svg viewBox="0 0 100 100" aria-hidden="true"><text x="50" y="50">'+k+'</text></svg>';
    return btn;
  });
  const title=result ? (s.auto?tr('超时 · '):'')+tr('{0}按了 {1} 号',ui.name(p.id),s.key) :
    mine?tr('轮到你了，选一个键'): tr('等{0}选一个键',p.name);
  root.append(h('div',{class:'breaker'},
    h('strong',null,title),h('div',{class:'six'},...buttons),
    h('div',{class:'meter'},result?(s.shocked?tr('触电！'):tr('安全！')):'⚡  '+tr('通电概率')+'  1 / '+remaining,
    h('span',null,result?tr('已按下'):tr('15 秒后代按')))));
  // 用实际字形的墨迹框校正不同系统字体的基线和左右留白。
  const g=document.createElement('canvas').getContext('2d');
  g.font='bold 47px Arial,sans-serif';
  buttons.forEach((b,i)=>{
    const m=g.measureText(String(i+1)),t=b.querySelector('text');
    if(Number.isFinite(m.actualBoundingBoxAscent)){
      t.style.dominantBaseline='alphabetic';
      t.style.textAnchor='start';
      t.setAttribute('x',50+(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2);
      t.setAttribute('y',50+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
    }
  });
  if(result) {
    if(ctx && ctx.state==='running'){
      const tone=ctx.createOscillator(),g=ctx.createGain();
      tone.type=s.shocked?'sawtooth':'triangle';tone.frequency.value=s.shocked?118:500;
      tone.frequency.exponentialRampToValueAtTime(50,ctx.currentTime+.12);
      g.gain.setValueAtTime(.085,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.2);
      tone.connect(g).connect(ctx.destination);tone.start();tone.stop(ctx.currentTime+.22);
    }
    later(.8,()=>root.replaceChildren());
  }
}
function decal(parent,pos,w,h,draw) {
  const map=canvasTexture(256,256,draw);
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map,transparent:true,depthWrite:false,depthTest:false}));
  sp.renderOrder=40;sp.position.copy(pos);sp.scale.set(w,h,1);parent.add(sp);
  sp.free=()=>{sp.removeFromParent();map.dispose();sp.material.dispose();};
  return sp;
}
export function puff(parent,pos) {
  for(let i=0;i<5;i++){
    const a=decal(parent,pos,.25,.25,c=>{
      c.fillStyle='#fffae4';c.beginPath();c.arc(128,128,98,0,7);c.fill();
    });
    run(.95,t=>{a.material.opacity=(1-t)*.74;a.position.y=pos.y+t*.68;a.position.x=pos.x+.22*t*Math.sin(i*3+t*3);a.scale.setScalar(.12+.3*t);},{delay:i*.07,done:a.free});
  }
}
function bones(c){
  c.strokeStyle=c.fillStyle='#fffce2';c.lineWidth=8;c.lineCap='round';
  c.beginPath();c.ellipse(128,68,47,40,0,0,7);c.fill();
  c.fillRect(107,91,42,23);c.fillStyle='#15192c';
  for(const x of [109,147]){c.beginPath();c.arc(x,68,10,0,7);c.fill();}
  for(const line of [[[128,106],[128,184]],[[72,75],[89,141],[128,127],[167,141],[184,75]],[[84,216],[103,182],[153,182],[172,216]],[[103,144],[153,144]],[[110,161],[146,161]]]){
    c.beginPath();line.forEach(([x,y])=>c.lineTo(x,y));c.stroke();
  }
}
export function reaction(T,seat,s){
  const a=seat.actor,root=seat.root,who=T.ui.name(s.chooser);
  if(!s.shocked){
    T.ui.say(tr('{0}按了 {1} 号，安全！',who,s.key),'ok',1.7);
    const rest=a.hands[1].clone();
    const drop=decal(root,V(-.44,1.82,.4),.26,.36,c=>{
      c.fillStyle='#7cecff';c.beginPath();c.moveTo(128,10);c.bezierCurveTo(-110,311,366,311,128,10);c.fill();
    });
    run(1.5,t=>{a.nod=.21*Math.sin(t*Math.PI);a.hands[1].lerpVectors(rest,V(.28-.6*t,1.52,.56),Math.sin(t*Math.PI));drop.position.y=1.82-t*.5;drop.material.opacity=1-t;},{done:drop.free});
    return;
  }
  T.ui.say(tr('{0}按了 {1} 号，触电出局！',who,s.key),'bad',2);
  T.ui.buzz([120,70,140]);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!reduced) T.camera.userData.shake=.66;
  const skeleton=decal(root,V(0,1.23,.32),1.95,2.2,bones);
  const arcs=[];
  for(let i=0;i<7;i++){
    const pts=[];
    for(let j=0;j<8;j++){
      const theta=i*6.283/7+Math.sin(j*5+i)*.15,rad=.36+j*.13;
      pts.push(V(Math.cos(theta)*rad,1.29+Math.sin(theta)*rad,.5));
    }
    for(const width of [.028,.013]){
      const m=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),28,width,5,false),
         new THREE.MeshBasicMaterial({color:width>.02?0x277ff5:0xd9ffff}));
      if(width<.02) m.position.z=.035; root.add(m);arcs.push(m);
    }
  }
  run(.8,t=>{
    a.root.rotation.z=reduced?0:Math.sin(t*54)*.095;
    T.lampLevel=1-.74*Math.sin(t*Math.PI);
    skeleton.material.opacity=Math.sin(t*Math.PI);
    for(const m of arcs)m.position.y=.06*Math.sin(t*31);
  },{e:ease.lin,done:()=>{
    skeleton.free();for(const m of arcs){m.removeFromParent();m.geometry.dispose();m.material.dispose();}
    a.root.rotation.z=0;T.lampLevel=1;
    const soot=decal(root,V(0,1.64,.5),1.16,1.1,c=>{
      const grad=c.createRadialGradient(128,128,14,128,128,122);grad.addColorStop(0,'#0b0d20e0');grad.addColorStop(1,'#10132b00');c.fillStyle=grad;c.fillRect(0,0,256,256);
      c.strokeStyle='#10132b';c.lineWidth=7;
      for(let i=0;i<7;i++){c.beginPath();c.moveTo(58+i*23,60);c.lineTo(32+i*31,9+i%3*8);c.stroke();}
    });
    puff(root,V(0,1.46,.6));later(.42,()=>{soot.free();T.knock(s.chooser);});
  }});
}


