import {PocketGame,clamp} from '../_shared/pocket-kit.js';
import {TRACKS,RhythmRun,inputGameTime} from './logic.js';
import {MUSIC_PREF,musicOn} from '../_shared/game-scores.js';
const kit=new PocketGame({id:'tempo-grove',title:'Tempo Grove',subtitle:'A little woodland, a lot of rhythm',instructions:'Tap glowing root pads as petals cross the gold line. Use two fingers for chords. Nine misses end the song; three empty taps count as one miss. Headphones help you find the beat.',accent:'#c7e6a0',background:'#102c30',music:false,soundTheme:'cozy'});
let save=kit.readSave({records:{},offset:0}),selected=0,run=null,audioBase=0,audioStarted=false,music=[],musicCursor=0,finishHandled=false,flashes=[0,0,0,0],held=new Map(),pollen=[],bloom=0,keyboardUsed=false,songEnabled=musicOn(),musicVoices=new Set(),inputEpoch=performance.now();
if(!save.records||typeof save.records!=='object'||Array.isArray(save.records))save.records={};
save.offset=Number.isFinite(Number(save.offset))?Math.round(clamp(Number(save.offset),-120,120)/10)*10:0;
const rnd=n=>Math.sin(n*127.1+311.7)*43758.5453%1;
function rr(c,x,y,w,h,r,fill,stroke){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}}
function txt(c,s,x,y,size=16,col='#f7f0d3',align='left',weight=600){c.font=`${weight} ${size}px Arial`;c.fillStyle=col;c.textAlign=align;c.textBaseline='alphabetic';c.fillText(s,x,y);}
function layout(){const w=kit.width,h=kit.height,wide=w>h*1.4;const boardW=Math.min(w-24,wide?660:540),x=(w-boardW)/2;return{w,h,x,boardW,laneW:boardW/4,top:wide?64:100,hitY:h-(wide?66:104),padY:h-(wide?56:88),padH:wide?46:68,wide};}
function rebuildMenu(){
  kit.menuContent.innerHTML=`<div class="grove-tracks">${TRACKS.map((t,i)=>`<button type="button" data-track="${i}" aria-pressed="${i===selected}">${t.name}<small>${t.description}${save.records[t.id]?` · best ${save.records[t.id].grade}, ${save.records[t.id].accuracy}%`:''}</small></button>`).join('')}</div><label class="grove-latency">Timing adjustment <output>${save.offset} ms</output><input type="range" min="-120" max="120" step="10" value="${save.offset}" aria-label="Timing adjustment in milliseconds"><p>Leave at 0 to begin. If your taps sound late, try a positive adjustment.</p></label>`;
  for(const b of kit.menuContent.querySelectorAll('[data-track]'))b.addEventListener('click',()=>{selected=Number(b.dataset.track);rebuildMenu();});
  const slider=kit.menuContent.querySelector('input');slider.addEventListener('input',()=>{save.offset=Number(slider.value);slider.previousElementSibling.value=`${save.offset} ms`;kit.writeSave(save);});
}
rebuildMenu();
function makeMusic(track){
  const beat=60/track.bpm,events=[];
  for(let b=0;b<track.beats;b++){
    const t=1.4+b*beat,root=[0,5,9,7][Math.floor(b/8)%4];
    events.push({time:t,pitch:track.key-12+root,duration:beat*.8,type:'triangle',volume:.075});
    if(b%2===0){events.push({time:t,pitch:track.key+root,duration:beat*1.7,type:'sine',volume:.028});events.push({time:t,pitch:track.key+7+root,duration:beat*1.7,type:'sine',volume:.023});}
    events.push({time:t,pitch:track.key+12+track.motif[b%8],duration:beat*.58,type:'sine',volume:.07});
    if(selected>0&&b%2)events.push({time:t+beat*.5,pitch:track.key+24+track.motif[(b+3)%8],duration:beat*.2,type:'triangle',volume:.025});
    if(b%4===0)events.push({time:t,pitch:34,duration:.11,type:'sine',volume:.11});
    if(b%4===2)events.push({time:t,pitch:82,duration:.04,type:'triangle',volume:.025});
  }
  return events.sort((a,b)=>a.time-b.time);
}
function reset(){run=new RhythmRun(selected,save.offset);finishHandled=false;held.clear();pollen=[];flashes.fill(0);bloom=0;music=makeMusic(run.track);musicCursor=0;musicVoices.clear();audioBase=kit.audio.now();audioStarted=kit.audio.context?.state==='running';inputEpoch=performance.now();}
function playTime(){const context=kit.audio.context;if(context?.state==='running'){if(!audioStarted){audioBase=kit.audio.now()-(run?.elapsed||0);audioStarted=true;}return Math.max(0,kit.audio.now()-audioBase);}return kit.time;}
function setSongEnabled(value){songEnabled=Boolean(value);if(!songEnabled){for(const voice of musicVoices)voice.stop();musicVoices.clear();}else if(run){audioBase=kit.audio.now()-run.elapsed;musicCursor=music.findIndex(e=>e.time>=run.elapsed-.02);if(musicCursor<0)musicCursor=music.length;}}
window.__playpileMusic={title:'Tempo Grove — three original songs',wake:()=>kit.audio.unlock(),setEnabled:setSongEnabled};
addEventListener('storage',e=>{if(e.key===MUSIC_PREF)setSongEnabled(musicOn());});
kit.onStart=reset;kit.onRetry=reset;kit.onNext=()=>{selected=(selected+1)%TRACKS.length;rebuildMenu();reset();};
kit.onPause=()=>{held.clear();musicVoices.clear();kit.audio.stopVoices?.();};
kit.onResume=()=>{audioBase=kit.audio.now()-(run?.elapsed||0);audioStarted=kit.audio.context?.state==='running';musicCursor=music.findIndex(e=>e.time>=(run?.elapsed||0)-.02);if(musicCursor<0)musicCursor=music.length;inputEpoch=performance.now();};
kit.onMenu=()=>{held.clear();rebuildMenu();};
function strike(lane,event){
  if(!run||kit.mode!=='playing')return;
  const currentTime=playTime();if(currentTime-run.elapsed>.28){kit.pause();kit.toast('A little lag—your song is paused. Tap Keep playing to resume.');return;}
  const judgedTime=inputGameTime(event?.timeStamp,{now:performance.now(),origin:performance.timeOrigin||Date.now()-performance.now(),elapsed:currentTime,epoch:inputEpoch});if(judgedTime===null)return;
  const note=run.tap(lane,judgedTime);flashes[lane]=note?1:.32;
  if(note){bloom=Math.min(1,bloom+.08);const l=layout(),x=l.x+(lane+.5)*l.laneW;
    for(let i=0;i<14;i++)pollen.push({x,y:l.hitY,vx:(Math.random()-.5)*140,vy:-50-Math.random()*140,life:.7+Math.random()*.4,color:run.track.palette[lane],r:2+Math.random()*2});
    kit.audio.note(note.pitch+12,.075,{type:'sine',volume:.048});
  }
}
kit.pointer=(type,p,e)=>{if(type==='down'){const l=layout();if(p.y<l.top-20||p.x<l.x||p.x>l.x+l.boardW)return;const lane=clamp(Math.floor((p.x-l.x)/l.laneW),0,3);held.set(p.id,lane);strike(lane,e);}else if(type==='up'||type==='cancel')held.delete(p.id);};
kit.key=(type,e)=>{const lane=['KeyD','KeyF','KeyJ','KeyK'].indexOf(e.code);if(lane<0)return;keyboardUsed=true;e.preventDefault();if(type==='down'&&!e.repeat){held.set(e.code,lane);strike(lane,e);}if(type==='up')held.delete(e.code);};
kit.update=dt=>{
  if(!run)return;if(kit.audio.context&&kit.audio.context.state!=='running'&&kit.time>.5){kit.pause();kit.toast('Tap Keep playing to reconnect the song');return;}const songTime=playTime();if(songTime-run.elapsed>.28){kit.pause();kit.toast('A little lag—your song is paused. Tap Keep playing to resume.');return;}run.advance(songTime);for(let i=0;i<4;i++)flashes[i]=Math.max(0,flashes[i]-dt*3);bloom=Math.max(0,bloom-dt*.05);
  for(const p of pollen){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=90*dt;p.life-=dt;}pollen=pollen.filter(p=>p.life>0);
  while(musicCursor<music.length&&music[musicCursor].time<=run.elapsed+.12){const e=music[musicCursor++];if(songEnabled&&e.time>=run.elapsed-.07){const voice=kit.audio.note(e.pitch,e.duration,{type:e.type,volume:e.volume,when:audioBase+e.time});if(voice){musicVoices.add(voice);voice.oscillator?.addEventListener('ended',()=>musicVoices.delete(voice));}}}
  if(run.status!=='playing'&&!finishHandled){finishHandled=true;held.clear();kit.audio.stopVoices?.();if(run.status==='won'){
    const old=save.records[run.track.id];if(!old||run.score>old.score)save.records[run.track.id]={score:run.score,grade:run.grade,accuracy:run.accuracy};kit.writeSave(save);kit.audio.sfx('success');
    kit.finish({won:true,title:`${run.grade} · A grove in full bloom`,body:`${run.track.name} complete · ${run.accuracy}% accuracy · best combo ${run.bestCombo}. ${run.misses===0?'Every petal found its beat.':`${run.misses} petals slipped by. Try again for a fuller bloom.`}`,score:run.score,nextLabel:selected<2?'Next song':'Play First Light'});
  }else{kit.audio.sfx('error');kit.finish({won:false,title:'Take a breath, try a new beat',body:`Nine petals slipped past. You reached ${Math.round(run.elapsed/run.duration*100)}% of ${run.track.name}. Try First Light or adjust timing in the song menu.`,score:run.score});}}
};
function petal(c,x,y,r,color,angle=0){c.save();c.translate(x,y);c.rotate(angle);const g=c.createLinearGradient(-r,-r,r,r);g.addColorStop(0,'#fff5db');g.addColorStop(.3,color);g.addColorStop(1,'#477c70');c.fillStyle=g;c.beginPath();c.moveTo(0,-r);c.bezierCurveTo(r*1.1,-r*.5,r*.9,r*.6,0,r);c.bezierCurveTo(-r*.9,r*.6,-r*1.1,-r*.5,0,-r);c.fill();c.strokeStyle='#ffffff60';c.lineWidth=1.2;c.beginPath();c.moveTo(0,-r*.7);c.lineTo(0,r*.7);c.stroke();c.restore();}
function scenery(c,w,h,t){
  const sky=c.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#102231');sky.addColorStop(.58,'#163c3d');sky.addColorStop(1,'#234b3d');c.fillStyle=sky;c.fillRect(0,0,w,h);
  c.fillStyle='#cfdfba';c.shadowColor='#ddedb2';c.shadowBlur=32;c.beginPath();c.arc(w*.83,h*.13,22,0,Math.PI*2);c.fill();c.shadowBlur=0;c.fillStyle='#19313a';c.beginPath();c.arc(w*.83+9,h*.13-6,21,0,Math.PI*2);c.fill();
  for(let i=0;i<54;i++){const x=Math.abs(rnd(i+7))*w,y=Math.abs(rnd(i+200))*h*.65;c.fillStyle=`rgba(205,233,176,${.15+.25*(1+Math.sin(t+i))})`;c.beginPath();c.arc(x,y,1+(i%3)*.4,0,7);c.fill();}
  for(let side=0;side<2;side++){const x=side?w+22:-22;c.strokeStyle='#183c3b';c.lineWidth=34;c.beginPath();c.moveTo(x,h+30);c.bezierCurveTo(x+(side?-80:80),h*.55,x+(side?-30:30),h*.1,x+(side?-110:110),-50);c.stroke();for(let i=0;i<8;i++){c.fillStyle=i%2?'#234d43':'#1b423c';c.beginPath();c.ellipse(x+(side?-1:1)*(35+i*7),i*h/9,70,35,side?-.5:.5,0,7);c.fill();}}
  for(let i=0;i<24;i++){const x=i*w/23,y=h-6-Math.sin(i*3)*10;c.strokeStyle='#527e5b';c.lineWidth=2;c.beginPath();c.moveTo(x,h+5);c.quadraticCurveTo(x+Math.sin(t*.6+i)*10,y-28,x+6,y-40);c.stroke();if(i%3===0)petal(c,x+6,y-42,5,'#b0c57b',t*.1+i);}
}
kit.draw=(c,{w,h,clock})=>{
  scenery(c,w,h,clock);const l=layout(),track=run?.track||TRACKS[selected],elapsed=run?.elapsed??((clock*.4)%4),preview=!run;
  const bg=c.createLinearGradient(l.x,0,l.x+l.boardW,0);bg.addColorStop(0,'#0c242a9c');bg.addColorStop(.5,'#173b3b94');bg.addColorStop(1,'#0c242a9c');rr(c,l.x,l.top-16,l.boardW,l.hitY-l.top+40,18,bg,'#b7dfaa25');
  for(let lane=0;lane<4;lane++){
    const x=l.x+lane*l.laneW,mid=x+l.laneW/2,col=track.palette[lane];
    c.fillStyle=lane%2?'#c9e6ac06':'#183f3b33';c.fillRect(x+2,l.top,l.laneW-4,l.hitY-l.top);
    c.strokeStyle='#9cc7a129';c.lineWidth=1;c.beginPath();c.moveTo(x+1,l.top);c.lineTo(x+1,l.hitY+15);c.stroke();
    c.strokeStyle='#6b8d663d';c.lineWidth=3;c.beginPath();c.moveTo(mid-8,h);c.bezierCurveTo(mid+15,h-50,mid-18,l.hitY+30,mid,l.hitY-5);c.stroke();
    const active=Math.max(flashes[lane],[...held.values()].includes(lane)?.6:0);
    c.shadowColor=col;c.shadowBlur=active?24:0;rr(c,x+7,l.padY,l.laneW-14,l.padH,15,active?col:'#254c43','#91b994');c.shadowBlur=0;
    c.globalAlpha=active?.95:.65;const petals=lane+3;for(let p=0;p<petals;p++)petal(c,mid+Math.sin(p*Math.PI*2/petals)*10,l.padY+l.padH*(keyboardUsed?.4:.5)+Math.cos(p*Math.PI*2/petals)*8,10,col,p*Math.PI*2/petals);c.globalAlpha=1;
    if(!l.wide&&keyboardUsed)txt(c,['D','F','J','K'][lane],mid,l.padY+l.padH-9,12,active?'#294339':'#a8c4a6','center',500);
  }
  c.strokeStyle='#ebce83';c.lineWidth=3;c.beginPath();c.moveTo(l.x+4,l.hitY);c.lineTo(l.x+l.boardW-4,l.hitY);c.stroke();
  const notes=preview?Array.from({length:10},(_,i)=>({time:elapsed+.2+i*.31,lane:i%4,resolved:false})):run.notes;
  for(const n of notes){if(n.resolved)continue;const y=l.hitY-(n.time-elapsed)/(l.wide?1.8:2.4)*(l.hitY-l.top);if(y<l.top-20||y>l.hitY+25)continue;const x=l.x+(n.lane+.5)*l.laneW;
    c.globalAlpha=clamp((y-l.top)/30,0,1);c.fillStyle=track.palette[n.lane]+'16';rr(c,x-l.laneW*.32,y-38,l.laneW*.64,55,15,c.fillStyle);c.shadowColor=track.palette[n.lane];c.shadowBlur=12;petal(c,x,y,Math.min(20,l.laneW*.22),track.palette[n.lane],Math.sin(clock+n.time)*.18);c.shadowBlur=0;c.globalAlpha=1;
  }
  for(const p of pollen){c.globalAlpha=Math.min(1,p.life);c.fillStyle=p.color;c.beginPath();c.arc(p.x,p.y,p.r,0,7);c.fill();}c.globalAlpha=1;
  txt(c,track.name,18,25,l.wide?16:19,'#f8efd3');txt(c,run?run.score.toLocaleString():'TAP THE GLOWING ROOTS',w-18,25,l.wide?15:18,'#d7e8b7','right');
  if(!l.wide){txt(c,run?`${run.combo} combo`:'Four lanes · one little forest',18,50,14,'#a9c9bc');txt(c,run?`${run.misses} / 9 missed`:'Original songs',w-18,50,14,'#a9c9bc','right');}
  const progressY=l.wide?39:65;rr(c,18,progressY,w-36,5,3,'#0b2026');rr(c,18,progressY,(w-36)*clamp((run?.elapsed||0)/(run?.duration||1),0,1),5,3,'#c9dfa0');
  if(run?.lastJudgement&&run.elapsed-run.lastJudgement.time<.65){const j=run.lastJudgement;txt(c,j.label,w/2,l.hitY-35,18,j.good?'#f3e5ae':'#b0c3b5','center',700);}
  if(run&&run.combo>=10&&bloom>.2){txt(c,`${run.combo} · IN BLOOM`,w/2,l.top+26,14,'#f0d894','center');}
};
Object.defineProperty(window,'__game',{value:Object.freeze({get state(){return run?.snapshot()||{status:'menu',track:selected};},get hitboxes(){const l=layout();return{lanes:Array.from({length:4},(_,i)=>({x:l.x+i*l.laneW,y:l.padY,w:l.laneW,h:l.padH})),menu:kit.mode};},get audio(){return{state:kit.audio.context?.state,now:kit.audio.now(),songEnabled,backingVoices:musicVoices.size};}})});
