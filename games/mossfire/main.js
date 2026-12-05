import {PocketGame,clamp} from '../_shared/pocket-kit.js';
import {ForestRun,ISLANDS,guideMovement,sanitizeCheckpoint} from './logic.js';
const kit=new PocketGame({id:'mossfire',title:'Mossfire',subtitle:'Five islands. One stubborn little ranger.',instructions:'Drag to move. Lift your thumb to aim and fire automatically. Tap DASH with your other thumb to slip through danger. Clear five islands, choose your upgrades, and face the Hollow Crown.',accent:'#d6e6a1',background:'#1e3935',music:true,soundTheme:'quest'});
let save=kit.readSave({best:0,expeditions:0,checkpoint:null}),run=null,joystick=null,move={x:0,y:0},keys=new Set(),particles=[],trails=[],hurtFlash=0,ended=false,continueRun=Boolean(save.checkpoint),lastPhase='',intro=0;
save.best=Number.isFinite(save.best)?Math.max(0,save.best):0;save.expeditions=Number.isFinite(save.expeditions)?Math.max(0,save.expeditions):0;
save.checkpoint=sanitizeCheckpoint(save.checkpoint);
continueRun=Boolean(save.checkpoint);
const hash=i=>{const v=Math.sin(i*127.1+23.4)*43758.5453;return v-Math.floor(v);};
function rr(c,x,y,w,h,r,fill,stroke){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}}
function txt(c,s,x,y,size=16,col='#f6efd3',align='left',weight=600){c.font=`${weight} ${size}px Arial`;c.fillStyle=col;c.textAlign=align;c.textBaseline='alphabetic';c.fillText(s,x,y);}
function layout(){const w=kit.width,h=kit.height,wide=w>h*1.4;const top=wide?48:70,bottom=wide?61:100;return{w,h,wide,arena:{x:10,y:top,w:w-20,h:Math.max(140,h-top-bottom)},dash:{x:w-(wide?76:91),y:h-(wide?58:88),w:wide?62:76,h:wide?50:72}};}
function gameSize(){const a=layout().arena;return{width:720,height:Math.max(260,720*a.h/a.w)};}
function menu(){kit.menuContent.innerHTML=`<div class="moss-save">${save.checkpoint?`<label><input type="checkbox" ${continueRun?'checked':''}> Continue from ${ISLANDS[save.checkpoint.room].name}</label>`:'<strong>A fresh trail is waiting</strong>'}<p>Best expedition: ${save.best.toLocaleString()} points. Camps save after each upgrade. No timers, tickets or purchases.</p></div>`;kit.menuContent.querySelector('input')?.addEventListener('change',e=>continueRun=e.target.checked);}
menu();
function reset(retry=false){const checkpoint=(retry||continueRun)?save.checkpoint:null;const restored=checkpoint?{...checkpoint,stats:{...checkpoint.stats,hp:checkpoint.stats.maxHp}}:null;run=new ForestRun({...gameSize(),checkpoint:restored});joystick=null;move={x:0,y:0};keys.clear();particles=[];trails=[];ended=false;hurtFlash=0;intro=2.4;lastPhase=run.phase;}
kit.onStart=()=>reset();kit.onRetry=()=>reset(true);kit.onMenu=()=>{joystick=null;move={x:0,y:0};keys.clear();menu();};
kit.onPause=()=>{joystick=null;move={x:0,y:0};keys.clear();};kit.onResize=()=>{if(run){const d=gameSize();run.resize(d.width,d.height);}joystick=null;move={x:0,y:0};};
function cards(){const{w,h,wide}=layout(),cw=Math.min(wide?175:145,(w-44)/3),gap=8,x=(w-(cw*3+gap*2))/2,cy=h*.49;return['power','quick','heart'].map((id,i)=>({id,x:x+i*(cw+gap),y:cy,w:cw,h:wide?116:142}));}
function selectUpgrade(choice){if(run?.chooseUpgrade(choice)){save.checkpoint=run.checkpoint();kit.writeSave(save);kit.audio.sfx('coin');intro=2.4;joystick=null;move={x:0,y:0};}}
function pointIn(p,r){return p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h;}
kit.pointer=(type,p)=>{
  if(!run)return;
  if(type==='down'){
    if(run.phase==='upgrade'){const card=cards().find(r=>pointIn(p,r));if(card)selectUpgrade(card.id);return;}
    if(pointIn(p,layout().dash)){if(run.dash(move.x,move.y))kit.audio.sfx('whoosh');return;}
    if(joystick===null&&p.y>=layout().arena.y){joystick={id:p.id,x:p.x,y:p.y,px:p.x,py:p.y};move={x:0,y:0};}
  }else if(type==='move'&&joystick?.id===p.id){joystick.px=p.x;joystick.py=p.y;const dx=(p.x-joystick.x)/42,dy=(p.y-joystick.y)/42,n=Math.max(1,Math.hypot(dx,dy));move={x:dx/n,y:dy/n};}
  else if((type==='up'||type==='cancel')&&joystick?.id===p.id){joystick=null;move={x:0,y:0};}
};
kit.key=(type,e)=>{if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){e.preventDefault();if(type==='down')keys.add(e.code);else keys.delete(e.code);}if(type==='down'&&e.code==='Space'){e.preventDefault();run?.dash(move.x,move.y);}if(type==='down'&&run?.phase==='upgrade'&&['Digit1','Digit2','Digit3'].includes(e.code))selectUpgrade(['power','quick','heart'][Number(e.code.slice(-1))-1]);};
function burst(x,y,color,count=12){for(let i=0;i<count;i++){const a=Math.random()*6.28,v=25+Math.random()*100;particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:.4+Math.random()*.5,color,r:2+Math.random()*3});}}
kit.update=dt=>{
  if(!run)return;intro=Math.max(0,intro-dt);hurtFlash=Math.max(0,hurtFlash-dt*2);
  let input=move;if(keys.size){let x=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft')),y=Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'));const n=Math.max(1,Math.hypot(x,y));input={x:x/n,y:y/n};}
  run.update(dt,input);
  for(const e of run.events){if(e.type==='shot')kit.audio.sfx('shoot',.75);if(e.type==='hit')burst(e.x,e.y,'#f0d787',3);if(e.type==='defeat'){burst(e.x,e.y,e.enemy==='crown'?'#f4cf83':'#b9d987',e.enemy==='crown'?60:18);kit.audio.sfx('coin',.8);}if(e.type==='hurt'){hurtFlash=.8;kit.audio.sfx('damage');burst(e.x,e.y,'#efb097',10);}if(e.type==='cleared')kit.audio.sfx('success');}
  if(run.player.dashTime>0)trails.push({x:run.player.x,y:run.player.y,life:.3});for(const t of trails)t.life-=dt;trails=trails.filter(t=>t.life>0);
  for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=.98;p.vy*=.98;p.life-=dt;}particles=particles.filter(p=>p.life>0);
  if((run.phase==='won'||run.phase==='lost')&&!ended){ended=true;joystick=null;move={x:0,y:0};save.best=Math.max(save.best,run.score);save.expeditions++;if(run.phase==='won')save.checkpoint=null;kit.writeSave(save);menu();kit.audio.sfx(run.phase==='won'?'success':'error');kit.finish({won:run.phase==='won',title:run.phase==='won'?'A light in the Hollow Crown':'The forest keeps your camp safe',body:run.phase==='won'?`All five islands are bright again. ${run.kills} foes chased off in ${Math.ceil(run.time)} seconds on the trail. Try a different upgrade path next time.`:`You reached ${ISLANDS[run.room].name}. Retry from your latest camp with full health, or choose a fresh expedition in the menu.`,score:run.score,nextLabel:null});}
  lastPhase=run.phase;
};
function leaf(c,x,y,r,color,angle=0){c.save();c.translate(x,y);c.rotate(angle);c.beginPath();c.moveTo(0,-r);c.bezierCurveTo(r,-r*.3,r*.8,r*.8,0,r);c.bezierCurveTo(-r*.8,r*.8,-r,-r*.3,0,-r);c.fillStyle=color;c.fill();c.strokeStyle='#e8edbf45';c.lineWidth=1;c.beginPath();c.moveTo(0,-r*.7);c.lineTo(0,r*.7);c.stroke();c.restore();}
function fern(c,x,y,s=1,angle=0){c.save();c.translate(x,y);c.rotate(angle);c.strokeStyle='#376a4a';c.lineWidth=2*s;c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(10*s,-22*s,0,-48*s);c.stroke();for(let i=1;i<6;i++){const yy=-i*7*s;leaf(c,-(12-i)*s,yy,7*s,'#60945c',-.9);leaf(c,(12-i)*s,yy+2*s,7*s,'#88aa65',.9);}c.restore();}
function tree(c,x,y,s=1,autumn=false){
  c.save();c.translate(x,y);c.scale(s,s);c.fillStyle='#234a3540';c.beginPath();c.ellipse(8,8,62,27,0,0,7);c.fill();const trunk=c.createLinearGradient(-16,0,16,0);trunk.addColorStop(0,'#5f6542');trunk.addColorStop(.45,'#969064');trunk.addColorStop(1,'#4f6040');c.fillStyle=trunk;c.beginPath();c.moveTo(-16,8);c.quadraticCurveTo(-6,-32,-11,-73);c.lineTo(14,-73);c.quadraticCurveTo(8,-20,23,8);c.quadraticCurveTo(2,17,-16,8);c.fill();c.strokeStyle='#d0b47b65';c.lineWidth=2;c.beginPath();c.moveTo(-2,4);c.quadraticCurveTo(6,-30,1,-62);c.stroke();
  for(let j=0;j<7;j++){const xx=Math.cos(j*2.4)*32,yy=-65+Math.sin(j*2.4)*22;const g=c.createRadialGradient(xx-13,yy-15,4,xx,yy,42);g.addColorStop(0,autumn?'#c4b06c':'#9fb46d');g.addColorStop(.55,autumn?'#92995b':'#6f965d');g.addColorStop(1,autumn?'#676c49':'#426e4a');c.fillStyle=g;c.beginPath();c.arc(xx,yy,35+(j%2)*5,0,7);c.fill();for(let k=0;k<3;k++)leaf(c,xx+(k-1)*11,yy-4+k*4,7,autumn?'#d8bc75':'#b9c783',k*.7-.6);}
  c.restore();
}
function lantern(c,x,y,t){c.save();c.translate(x,y);c.strokeStyle='#685f40';c.lineWidth=5;c.beginPath();c.moveTo(0,15);c.lineTo(0,-34);c.quadraticCurveTo(0,-50,17,-47);c.stroke();c.shadowColor='#f1d38a';c.shadowBlur=20;c.fillStyle='#d3bb75';rr(c,9,-45,18,24,5,c.fillStyle,'#a78953');c.shadowBlur=0;c.fillStyle='#ffedaf';c.globalAlpha=.75+Math.sin(t*2)*.1;rr(c,13,-40,10,15,3,c.fillStyle);c.restore();}
function terrain(c,state,t){
  const w=state.width,h=state.height,room=state.room,base=ISLANDS[room].color;
  c.fillStyle='#183b3c';c.fillRect(0,0,w,h);for(let i=0;i<8;i++){c.strokeStyle='#71988624';c.lineWidth=2;c.beginPath();c.ellipse(w*.5,h*.5,w*.56+i*9,h*.58+i*9,0,0,7);c.stroke();}
  rr(c,9,15,w-18,h-23,40,'#334e3e');rr(c,6,1,w-12,h-22,38,base,'#d1d6a34d');
  const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'#b3ba7c48');g.addColorStop(1,'#183e3e45');rr(c,9,4,w-18,h-28,35,g);
  const light=c.createRadialGradient(w*.32,h*.24,15,w*.45,h*.4,Math.max(w,h)*.72);light.addColorStop(0,'#e8dcae1c');light.addColorStop(.55,'#b6bf7c08');light.addColorStop(1,'#214d4130');c.fillStyle=light;rr(c,9,4,w-18,h-28,35,light);
  for(let j=0;j<4;j++){const side=j%2,x=side?w-8:8,y=h*(j<2?.2:.78);c.fillStyle='#284f3c1c';for(let p=0;p<5;p++){c.beginPath();c.ellipse(x+(side?-1:1)*(45+p*12),y+23+p*11,38,14,-.45,0,7);c.fill();}}
  for(let j=0;j<20;j++){const x=40+hash(j+1200)*(w-80),y=30+hash(j+1260)*(h-80),r=15+hash(j+1300)*34;const glint=c.createRadialGradient(x,y,1,x,y,r);glint.addColorStop(0,'#f4e9b51c');glint.addColorStop(1,'#f4e9b500');c.fillStyle=glint;c.beginPath();c.ellipse(x,y,r,r*.55,-.5,0,7);c.fill();}
  if(room===3){c.strokeStyle='#477e7b';c.lineWidth=36;c.beginPath();c.moveTo(w*.91,0);c.bezierCurveTo(w*.7,h*.22,w*.94,h*.62,w*.82,h);c.stroke();c.strokeStyle='#a2c2a648';c.lineWidth=3;for(let j=0;j<12;j++){c.beginPath();c.ellipse(w*(.82+Math.sin(j)*.035),j*h/12,15,3,0,0,7);c.stroke();}}
  if(room===4){const fog=c.createRadialGradient(w/2,h*.3,20,w/2,h*.3,w*.8);fog.addColorStop(0,'#5b736600');fog.addColorStop(1,'#193f454f');c.fillStyle=fog;c.fillRect(0,0,w,h);c.strokeStyle='#c0b47d50';c.lineWidth=5;for(let j=0;j<3;j++){c.beginPath();c.ellipse(w*.5,h*.25,70+j*21,30+j*10,0,0,7);c.stroke();}}
  c.strokeStyle='#c1ba8540';c.lineWidth=70;c.lineCap='round';c.beginPath();c.moveTo(w*.5,h*.95);c.bezierCurveTo(w*.18,h*.65,w*.8,h*.4,w*.5,h*.05);c.stroke();
  for(let j=0;j<32;j++){const q=j/31,z=1-q,x=w*(.5*z*z*z+3*.18*z*z*q+3*.8*z*q*q+.5*q*q*q),y=h*(.95*z*z*z+3*.65*z*z*q+3*.4*z*q*q+.05*q*q*q),dx=w*(3*(.18-.5)*z*z+6*(.8-.18)*z*q+3*(.5-.8)*q*q),dy=h*(3*(.65-.95)*z*z+6*(.4-.65)*z*q+3*(.05-.4)*q*q),length=Math.hypot(dx,dy);for(const side of [-1,1]){const xx=x-dy/length*(38+hash(j+43)*7)*side,yy=y+dx/length*(38+hash(j+56)*7)*side;c.fillStyle=j%3?'#9aa77a':'#c1bf91';c.beginPath();c.ellipse(xx,yy,4+hash(j+9)*4,2+hash(j+30)*2,Math.atan2(dy,dx),0,7);c.fill();c.strokeStyle='#d4cf9b70';c.lineWidth=1;c.beginPath();c.moveTo(xx-2,yy-2);c.lineTo(xx+2,yy-2);c.stroke();if(j%3===0){const gx=x-dy/length*57*side,gy=y+dx/length*57*side;for(let blade=0;blade<4;blade++){c.strokeStyle=blade%2?'#b1be7c':'#5d8959';c.lineWidth=2;c.beginPath();c.moveTo(gx,gy+3);c.quadraticCurveTo(gx+(blade-1.5)*4,gy-4,gx+(blade-1.5)*6,gy-10-hash(j+blade)*6);c.stroke();}}}}
  for(let j=0;j<18;j++){const x=25+j*(w-50)/18,y=h-20;c.fillStyle=j%2?'#486d56':'#55795b';c.beginPath();c.moveTo(x,y);c.lineTo(x+25,y-1);c.lineTo(x+20,y+9+hash(j+80)*5);c.lineTo(x+2,y+7);c.closePath();c.fill();c.strokeStyle='#8d9f6c65';c.lineWidth=1;c.beginPath();c.moveTo(x+3,y);c.lineTo(x+23,y-1);c.stroke();}
  for(let i=0;i<145;i++){const x=hash(i+8)*w,y=hash(i+500)*h;if(x<25||x>w-25||y<25||y>h-32)continue;const s=2+hash(i+55)*4;c.strokeStyle=i%3?'#315f4040':'#d0d09b50';c.lineWidth=1.4;c.beginPath();c.moveTo(x-s,y+4);c.lineTo(x,y-s);c.lineTo(x+s,y+3);c.stroke();}
  for(let i=0;i<26;i++){const side=i%2,x=side?w-18-hash(i+4)*28:18+hash(i+7)*28,y=24+hash(i+80)*(h-68);fern(c,x,y,.8+hash(i+17)*.6,side?-.4:.4);}
  for(let i=0;i<12;i++){const x=hash(i+44)*w,y=hash(i+90)*h;if(x<55||x>w-55||y<35||y>h-50)continue;c.fillStyle='#263f3635';c.beginPath();c.ellipse(x,y+8,15,7,0,0,7);c.fill();c.fillStyle='#617c62';c.beginPath();c.moveTo(x-13,y+5);c.lineTo(x-9,y-10);c.lineTo(x+7,y-15);c.lineTo(x+15,y);c.lineTo(x+8,y+8);c.closePath();c.fill();c.strokeStyle='#acc19a';c.beginPath();c.moveTo(x-9,y-10);c.lineTo(x+5,y-7);c.lineTo(x+7,y-15);c.stroke();}
  const sceneryScale=Math.max(.65,state.unit);for(let j=0;j<4;j++){const x=j%2?w-21:21,y=h*(j<2?.2:.78);tree(c,x,y,sceneryScale*(j<2?1.1:.8),room===2);}
  for(let i=0;i<19;i++){const x=55+hash(i+915)*(w-110),y=38+hash(i+952)*(h-80);if(Math.abs(x-w*.5)<w*.12)continue;const color=room===1?'#e2b290':room===2?'#e2c583':'#d8d9a0';c.strokeStyle='#49794d';c.lineWidth=1.5;c.beginPath();c.moveTo(x,y+8);c.lineTo(x,y-5);c.stroke();for(let p=0;p<4;p++){c.fillStyle=color;c.beginPath();c.ellipse(x+Math.cos(p*1.57)*3,y-5+Math.sin(p*1.57)*3,3,2,p*1.57,0,7);c.fill();}c.fillStyle='#8b9b59';c.beginPath();c.arc(x,y-5,2,0,7);c.fill();}
  if(room===1)for(let j=0;j<6;j++){const x=j%2?w-62:62,y=h*(.15+j*.12);c.fillStyle='#c4be8b';rr(c,x-4,y-7,8,19,3,c.fillStyle);c.fillStyle=j%2?'#ba8f71':'#dbc39a';c.beginPath();c.ellipse(x,y-9,14,10,0,Math.PI,Math.PI*2);c.fill();c.fillStyle='#ede0b2';c.beginPath();c.arc(x-5,y-15,2,0,7);c.arc(x+6,y-12,2,0,7);c.fill();}
  if(room>=3){lantern(c,53,h*.45,t);lantern(c,w-72,h*.77,t+2);}
  for(let i=0;i<24;i++){const x=hash(i+108)*w,y=hash(i+202)*h+Math.sin(t*.7+i)*8;c.globalAlpha=.2+(1+Math.sin(t*2+i))*.22;c.fillStyle=room===4?'#f6c880':'#e5edac';c.shadowColor=c.fillStyle;c.shadowBlur=9;c.beginPath();c.arc(x,y,1.8,0,7);c.fill();}c.globalAlpha=1;c.shadowBlur=0;
}
function ranger(c,p,t,alpha=1,u=1){
  c.save();c.translate(p.x,p.y);c.scale(u*1.18,u*1.18);c.globalAlpha=alpha*(p.invulnerable>0&&Math.floor(t*18)%2?.56:1);const walk=Math.sin(t*13)*Math.min(1,Math.hypot(move.x,move.y)+Number(keys.size>0)),bob=Math.abs(walk)*2;
  c.fillStyle='#173b3266';c.beginPath();c.ellipse(0,13,22,9,0,0,7);c.fill();c.fillStyle='#4c4832';rr(c,-13,8+walk*3,10,13,4,c.fillStyle);rr(c,3,8-walk*3,10,13,4,c.fillStyle);
  const cape=c.createLinearGradient(-15,-17,15,16);cape.addColorStop(0,'#7ab183');cape.addColorStop(1,'#315d48');c.fillStyle=cape;c.beginPath();c.moveTo(-15,-14+bob);c.quadraticCurveTo(-22,5,-20+walk*2,14);c.quadraticCurveTo(0,25,20+walk*2,14);c.quadraticCurveTo(18,-5,14,-14+bob);c.fill();
  rr(c,-9,-10+bob,19,24,6,'#785936');c.strokeStyle='#c1a364';c.lineWidth=3;c.beginPath();c.moveTo(-9,4+bob);c.lineTo(11,6+bob);c.stroke();rr(c,-6,3+bob,7,5,1,'#e9ca80');
  c.fillStyle='#9bc59a';c.beginPath();c.moveTo(-19,-14+bob);c.quadraticCurveTo(-22,-35,1,-40+bob);c.quadraticCurveTo(23,-30,20,-12+bob);c.quadraticCurveTo(0,0,-19,-14+bob);c.fill();
  c.fillStyle='#376a4d';c.beginPath();c.ellipse(1,-17+bob,15,15,0,0,7);c.fill();c.fillStyle='#eccf9e';c.beginPath();c.ellipse(2,-13+bob,11,9,0,0,7);c.fill();c.fillStyle='#263e33';c.fillRect(-3,-15+bob,2,3);c.fillRect(7,-15+bob,2,3);c.strokeStyle='#bd986d';c.lineWidth=1;c.beginPath();c.moveTo(1,-9+bob);c.lineTo(5,-9+bob);c.stroke();
  c.strokeStyle='#a57543';c.lineWidth=4;c.beginPath();c.arc(20,-3+bob,18,-1.3,1.3);c.stroke();c.strokeStyle='#efe3b0';c.lineWidth=1.2;c.beginPath();c.moveTo(25,-20+bob);c.lineTo(25,14+bob);c.stroke();c.strokeStyle='#efd397';c.lineWidth=2;c.beginPath();c.moveTo(9,-3+bob);c.lineTo(41,-3+bob);c.stroke();leaf(c,-10,-33+bob,7,'#d8cf86',-.8);c.restore();
}
function enemy(c,e,t,u=1){
  c.save();c.translate(e.x,e.y);c.scale(u,u);const visualRadius=e.r/u,bounce=Math.sin(t*5+e.id)*2;c.fillStyle='#17392d55';c.beginPath();c.ellipse(0,visualRadius*.7,visualRadius*.95,visualRadius*.35,0,0,7);c.fill();if(e.hurt>0)c.filter='brightness(1.8)';
  if(e.type==='beetle'||e.type==='guard'){
    c.save();c.rotate(e.angle+Math.PI/2);for(let s=-1;s<=1;s+=2)for(let j=0;j<3;j++){c.strokeStyle='#3a4935';c.lineWidth=4;c.beginPath();c.moveTo(s*12,(j-1)*11);c.lineTo(s*(26+Math.sin(t*10+j)*3),(j-1)*15+6);c.stroke();}
    const g=c.createLinearGradient(-20,0,20,0);g.addColorStop(0,e.type==='guard'?'#b6b797':'#b4c46a');g.addColorStop(.42,e.type==='guard'?'#e1d9ac':'#d0de83');g.addColorStop(1,e.type==='guard'?'#6e8061':'#648443');c.fillStyle=g;c.beginPath();c.ellipse(0,0,e.type==='guard'?22:18,e.type==='guard'?27:22,0,0,7);c.fill();c.strokeStyle='#3d5b39';c.lineWidth=2;c.beginPath();c.moveTo(0,-22);c.lineTo(0,22);c.stroke();
    for(let s=-1;s<=1;s+=2){c.fillStyle='#59723c';c.beginPath();c.arc(s*8,-4,3,0,7);c.fill();c.strokeStyle='#3b4f34';c.beginPath();c.moveTo(s*8,-19);c.lineTo(s*13,-31);c.stroke();c.fillStyle='#efd28d';c.beginPath();c.arc(s*8,-20,3,0,7);c.fill();}if(e.type==='guard'){c.strokeStyle='#ac894c';c.lineWidth=4;c.beginPath();c.arc(0,0,25,-2.7,-.4);c.stroke();}c.restore();
  }else if(e.type==='spore'){
    rr(c,-12,-2,24,27,8,'#dbcf9e','#82795a');c.fillStyle='#393d2c';c.fillRect(-6,9,3,4);c.fillRect(4,9,3,4);const g=c.createRadialGradient(-7,-18,3,0,-13,36);g.addColorStop(0,'#f2bd88');g.addColorStop(.65,'#bb7558');g.addColorStop(1,'#775b48');c.fillStyle=g;c.beginPath();c.ellipse(0,-8+bounce,33,23,0,Math.PI,Math.PI*2);c.quadraticCurveTo(31,1,-31,1);c.closePath();c.fill();for(let i=0;i<5;i++){c.fillStyle='#f3dbac';c.beginPath();c.ellipse((i-2)*11,-15+(i%2)*-8+bounce,4,2.5,-.2,0,7);c.fill();}
  }else if(e.type==='drone'){
    c.fillStyle='#c8e2be90';for(const s of [-1,1]){c.beginPath();c.ellipse(s*19,-5,19,8,s*Math.sin(t*18)*.45,0,7);c.fill();}c.fillStyle='#b0a365';c.beginPath();c.ellipse(0,0,12,22,.2,0,7);c.fill();c.shadowColor='#f6dc83';c.shadowBlur=17;c.fillStyle='#f0d877';c.beginPath();c.ellipse(0,8,10,12,.2,0,7);c.fill();c.shadowBlur=0;c.fillStyle='#3e5b43';c.beginPath();c.arc(0,-15,9,0,7);c.fill();c.fillStyle='#f4e4a1';c.beginPath();c.arc(-4,-17,2.5,0,7);c.arc(4,-17,2.5,0,7);c.fill();
  }else{
    for(const s of [-1,1]){c.save();c.scale(s,1);const g=c.createLinearGradient(0,-30,70,40);g.addColorStop(0,'#cfb486');g.addColorStop(.5,'#8f9e74');g.addColorStop(1,'#455f56');c.fillStyle=g;c.beginPath();c.moveTo(0,-18);c.bezierCurveTo(36,-70,85,-53,73,3);c.bezierCurveTo(68,38,39,61,4,33);c.closePath();c.fill();c.strokeStyle='#d8c890';c.lineWidth=2;c.stroke();c.fillStyle='#3c5e54';c.beginPath();c.ellipse(44,-4,19,25,.5,0,7);c.fill();c.fillStyle='#ddc08a';c.beginPath();c.ellipse(44,-4,11,17,.5,0,7);c.fill();c.fillStyle='#4b6753';c.beginPath();c.ellipse(45,-2,5,11,.5,0,7);c.fill();leaf(c,31,33,14,'#b4bb8b',-.8);c.restore();}
    c.fillStyle='#4e6856';c.beginPath();c.ellipse(0,1,17,40,0,0,7);c.fill();c.fillStyle='#d9c391';c.beginPath();c.arc(0,-27,19,0,7);c.fill();c.fillStyle='#334d42';c.beginPath();c.arc(-7,-28,4,0,7);c.arc(7,-28,4,0,7);c.fill();for(const s of [-1,1]){c.strokeStyle='#bca676';c.lineWidth=4;c.beginPath();c.moveTo(s*9,-42);c.quadraticCurveTo(s*28,-68,s*21,-72);c.stroke();}leaf(c,0,-54,13,'#d5ca8d');
  }
  c.filter='none';if(e.hp<e.maxHp){rr(c,-visualRadius,-visualRadius-14,visualRadius*2,5,3,'#284d3c');rr(c,-visualRadius,-visualRadius-14,visualRadius*2*e.hp/e.maxHp,5,3,e.type==='crown'?'#edc37d':'#d1dc9a');}c.restore();
}
function heart(c,x,y,full){c.save();c.translate(x,y);c.fillStyle=full?'#edc79a':'#3d5d4d';c.strokeStyle=full?'#fff1bc':'#789074';c.beginPath();c.moveTo(0,9);c.bezierCurveTo(-14,0,-10,-9,-3,-6);c.quadraticCurveTo(0,-4,3,-6);c.bezierCurveTo(10,-9,14,0,0,9);c.fill();c.stroke();c.restore();}
kit.draw=(c,{w,h,clock})=>{
  const l=layout(),a=l.arena,s=run||new ForestRun(gameSize());c.fillStyle='#1e3935';c.fillRect(0,0,w,h);
  c.save();rr(c,a.x,a.y,a.w,a.h,20,null);c.clip();c.translate(a.x,a.y);c.scale(a.w/s.width,a.h/s.height);terrain(c,s,clock);
  for(const t of trails){c.globalAlpha=t.life*.6;ranger(c,{...s.player,x:t.x,y:t.y,invulnerable:0},clock,.4,s.unit);c.globalAlpha=1;}
  const actors=[...s.enemies.map(e=>({y:e.y,kind:'enemy',e})),{y:s.player.y,kind:'player'}].sort((x,y)=>x.y-y.y);
  for(const e of s.enemies)if(e.windup>0){c.strokeStyle='#f4d49d';c.fillStyle='#e5ac7940';c.lineWidth=3;if(e.type==='guard'){c.save();c.translate(e.x,e.y);c.rotate(e.dashAngle);rr(c,0,-24*s.unit,155*s.unit,48*s.unit,20*s.unit,c.fillStyle,c.strokeStyle);c.restore();}else{c.beginPath();c.arc(e.x,e.y,(70+(1-e.windup/.85)*20)*s.unit,0,7);c.fill();c.stroke();}}
  for(const b of s.shots||[]){c.strokeStyle='#efdda1';c.lineWidth=4;c.beginPath();c.moveTo(b.x-b.vx*.018,b.y-b.vy*.018);c.lineTo(b.x,b.y);c.stroke();}
  for(const actor of actors){if(actor.kind==='player')ranger(c,s.player,clock,1,s.unit);else enemy(c,actor.e,clock,s.unit);}
  for(const b of s.bullets){c.shadowColor=b.color;c.shadowBlur=8;c.fillStyle=b.color;c.beginPath();c.arc(b.x,b.y,b.r,0,7);c.fill();c.shadowBlur=0;c.fillStyle='#fff1bf';c.beginPath();c.arc(b.x-2,b.y-2,b.r*.4,0,7);c.fill();}
  for(const p of particles){c.globalAlpha=Math.min(1,p.life*2);leaf(c,p.x,p.y,p.r,p.color,clock+p.x);}c.globalAlpha=1;c.restore();
  txt(c,ISLANDS[s.room].name,16,l.wide?23:25,l.wide?16:18,'#f7edd2');txt(c,(run?.score||0).toLocaleString(),w-16,l.wide?23:25,17,'#d9e6ae','right');
  if(!l.wide){for(let i=0;i<s.player.maxHp;i++)heart(c,25+i*Math.min(22,(w-112)/s.player.maxHp),49,i<s.player.hp);for(let i=0;i<5;i++){c.fillStyle=i<=s.room?'#cfdb9a':'#45634f';c.beginPath();c.arc(w-22-i*14,48,4,0,7);c.fill();}}
  else{for(let i=0;i<s.player.maxHp;i++)heart(c,w*.45+i*20,23,i<s.player.hp);}
  const d=l.dash,ready=s.player.dashCooldown<=0;c.shadowColor='#c9d99c';c.shadowBlur=ready?9:0;rr(c,d.x,d.y,d.w,d.h,18,ready?'#b6ce90':'#365747',ready?'#f2e7b7':'#70876c');c.shadowBlur=0;
  leaf(c,d.x+d.w/2,d.y+(l.wide?16:25),l.wide?10:13,ready?'#456d49':'#779471',.7);txt(c,ready?'DASH':`${s.player.dashCooldown.toFixed(1)}s`,d.x+d.w/2,d.y+d.h-10,l.wide?12:14,ready?'#284c3c':'#c5d5b1','center',700);
  if(joystick){c.fillStyle='#c5d99d22';c.strokeStyle='#d2e6aa80';c.lineWidth=2;c.beginPath();c.arc(joystick.x,joystick.y,43,0,7);c.fill();c.stroke();c.fillStyle='#cadd9bb0';c.beginPath();c.arc(joystick.x+move.x*28,joystick.y+move.y*28,17,0,7);c.fill();}
  else{c.strokeStyle='#75957570';c.lineWidth=2;c.beginPath();c.arc(45,h-(l.wide?31:48),l.wide?20:26,0,7);c.stroke();c.beginPath();c.arc(45,h-(l.wide?31:48),9,0,7);c.stroke();txt(c,l.wide?'Drag to move · lift to fire':'Drag to move',l.wide?75:84,h-(l.wide?27:50),14,'#bed0ad');if(!l.wide)txt(c,'Lift to fire',84,h-29,13,'#a0b79d','left',400);}
  if(run?.phase==='upgrade'){
    c.fillStyle='#102c2be0';c.fillRect(0,0,w,h);txt(c,'A small camp, a better bow',w/2,h*.32,l.wide?22:25,'#f0e3b3','center');txt(c,`${ISLANDS[run.room].name} cleared`,w/2,h*.32+28,15,'#b7ceb1','center');
    const list=cards(),labels=[['Ember','arrows'],['Quick','string'],['Leaf','guard']],desc=[['+1 bow','damage'],['Faster','shooting'],['+1 heart','heal 4']];for(let i=0;i<list.length;i++){const r=list[i];rr(c,r.x,r.y,r.w,r.h,15,'#315646','#8ba47c');if(i===0){leaf(c,r.x+r.w/2,r.y+26,16,'#e6bb75',.6);}if(i===1){c.strokeStyle='#d7ce8d';c.lineWidth=3;c.beginPath();c.arc(r.x+r.w/2,r.y+25,15,-1.3,1.3);c.stroke();}if(i===2)heart(c,r.x+r.w/2,r.y+26,true);txt(c,labels[i][0],r.x+r.w/2,r.y+54,14,'#f3e4b9','center');txt(c,labels[i][1],r.x+r.w/2,r.y+71,14,'#f3e4b9','center');txt(c,desc[i][0],r.x+r.w/2,r.y+r.h-29,14,'#c2d4b4','center',400);txt(c,desc[i][1],r.x+r.w/2,r.y+r.h-11,14,'#c2d4b4','center',400);}
  }else if(intro>0&&run){c.globalAlpha=Math.min(1,intro);rr(c,w*.1,a.y+a.h*.46,w*.8,60,14,'#1c3d33d9','#c8cf9650');txt(c,`ISLAND ${run.room+1} / 5`,w/2,a.y+a.h*.46+23,12,'#c0d3a7','center');txt(c,ISLANDS[run.room].name,w/2,a.y+a.h*.46+45,18,'#f2e4b5','center');c.globalAlpha=1;}
  if(hurtFlash>0){c.strokeStyle=`rgba(231,164,128,${hurtFlash*.7})`;c.lineWidth=12;c.strokeRect(6,6,w-12,h-12);}
};
Object.defineProperty(window,'__game',{value:Object.freeze({get state(){return run?.snapshot()||{phase:'menu'};},get hitboxes(){return{dash:layout().dash,upgrades:cards(),arena:layout().arena,joystick};},get suggestedInput(){return run?guideMovement(run.snapshot()):{x:0,y:0};},get audio(){return{state:kit.audio.context?.state,now:kit.audio.now()};}})});
