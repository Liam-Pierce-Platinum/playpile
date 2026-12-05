export const ISLANDS=[
  {name:'Fernfall Landing',color:'#739d68',enemies:['beetle','beetle','beetle']},
  {name:'The Spore Orchard',color:'#648a6e',enemies:['spore','beetle','spore','beetle']},
  {name:'Bronzeleaf Crossing',color:'#8f9870',enemies:['guard','guard','beetle','guard']},
  {name:'Lanternwater',color:'#537f7f',enemies:['drone','spore','drone','guard','beetle']},
  {name:'The Hollow Crown',color:'#7e7b64',enemies:['crown']},
];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function sanitizeCheckpoint(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||!Number.isInteger(value.room)||value.room<0||value.room>=ISLANDS.length)return null;
  const p=value.stats;if(!p||typeof p!=='object'||Array.isArray(p))return null;
  if(!Number.isInteger(p.maxHp)||p.maxHp<8||p.maxHp>12||!Number.isInteger(p.hp)||p.hp<1||p.hp>p.maxHp||!Number.isInteger(p.power)||p.power<2||p.power>6||!Number.isFinite(p.fireRate)||p.fireRate<.22||p.fireRate>.48||p.speed!==190)return null;
  if(!Number.isInteger(value.score)||value.score<0||value.score>100000||!Number.isInteger(value.kills)||value.kills<0||value.kills>17)return null;
  const time=value.time??0;if(!Number.isFinite(time)||time<0||time>3600)return null;
  return{room:value.room,time,score:value.score,kills:value.kills,stats:{hp:p.hp,maxHp:p.maxHp,power:p.power,fireRate:p.fireRate,speed:p.speed}};
}
export class ForestRun{
  constructor({width=720,height=1000,checkpoint=null}={}){
    checkpoint=sanitizeCheckpoint(checkpoint);
    this.width=width;this.height=height;this.unit=Math.min(1,Math.max(.4,height/700));this.room=checkpoint?.room??0;this.phase='combat';this.time=checkpoint?.time??0;this.roomTime=0;this.score=checkpoint?.score??0;this.kills=checkpoint?.kills??0;this.events=[];this.bullets=[];this.shots=[];this.serial=1;this.cleared=false;
    this.player={x:width/2,y:height*.68,hp:8,maxHp:8,power:2,fireRate:.48,speed:190,invulnerable:1.4,dashCooldown:0,dashTime:0,dx:0,dy:-1,...checkpoint?.stats};this.player.x=width/2;this.player.y=height*.68;
    this.fireClock=.2;this.spawnRoom();
  }
  spawnRoom(){
    this.phase='combat';this.roomTime=0;this.bullets=[];this.shots=[];this.fireClock=.2;this.player.x=this.width/2;this.player.y=this.height*.7;this.player.invulnerable=1.2;
    this.enemies=ISLANDS[this.room].enemies.map((type,i)=>{
      const positions=[[.2,.2],[.8,.23],[.5,.12],[.18,.5],[.82,.52]];const p=positions[i%5];const hp={beetle:8,spore:19,guard:22,drone:19,crown:240}[type];
      return{id:this.serial++,type,x:this.width*(type==='crown'?.5:p[0]),y:this.height*(type==='crown'?.22:p[1]),hp,maxHp:hp,r:(type==='crown'?48:type==='guard'?24:21)*this.unit,cooldown:1.4+i*.42,windup:0,dash:0,recovery:0,angle:i,anchorX:this.width*p[0],anchorY:this.height*p[1],hurt:0};
    });this.events.push({type:'island',room:this.room});
  }
  resize(width,height){const sx=width/this.width,sy=height/this.height,nextUnit=Math.min(1,Math.max(.4,height/700)),ru=nextUnit/this.unit;for(const o of [this.player,...this.enemies,...this.bullets,...this.shots]){o.x*=sx;o.y*=sy;if(o.r)o.r*=ru;if(o.vx!=null){o.vx*=ru;o.vy*=ru;}if(o.anchorX!=null){o.anchorX*=sx;o.anchorY*=sy;}}this.width=width;this.height=height;this.unit=nextUnit;}
  hurt(amount=1){if(this.player.invulnerable>0||this.phase!=='combat')return;this.player.hp=Math.max(0,this.player.hp-amount);this.player.invulnerable=1.15;this.events.push({type:'hurt',x:this.player.x,y:this.player.y});if(this.player.hp===0){this.phase='lost';this.events.push({type:'lost'});}}
  dash(dx=0,dy=0){const p=this.player;if(this.phase!=='combat'||p.dashCooldown>0)return false;const len=Math.hypot(dx,dy);if(len>.05){p.dx=dx/len;p.dy=dy/len;}p.dashTime=.2;p.dashCooldown=2.5;p.invulnerable=Math.max(p.invulnerable,.42);this.events.push({type:'dash',x:p.x,y:p.y});return true;}
  attack(enemy,count=1,spread=0){const angle=Math.atan2(this.player.y-enemy.y,this.player.x-enemy.x);for(let i=0;i<count;i++){const a=angle+(i-(count-1)/2)*spread;this.bullets.push({x:enemy.x,y:enemy.y,vx:Math.cos(a)*230*this.unit,vy:Math.sin(a)*230*this.unit,r:7*this.unit,life:12,color:enemy.type==='spore'?'#f1b48b':'#e7cb7e'});}this.events.push({type:'enemy-shot',x:enemy.x,y:enemy.y});}
  update(dt,input={x:0,y:0}){
    dt=clamp(dt,0,.05);this.events=[];if(this.phase!=='combat')return;this.time+=dt;this.roomTime+=dt;
    const p=this.player;p.invulnerable=Math.max(0,p.invulnerable-dt);p.dashCooldown=Math.max(0,p.dashCooldown-dt);p.dashTime=Math.max(0,p.dashTime-dt);
    let ix=input.x||0,iy=input.y||0,len=Math.hypot(ix,iy);if(len>1){ix/=len;iy/=len;len=1;}if(len>.05){p.dx=ix/len;p.dy=iy/len;}
    const speed=(p.dashTime>0?620:p.speed)*this.unit;p.x=clamp(p.x+(p.dashTime>0?p.dx:ix)*speed*dt,27*this.unit,this.width-27*this.unit);p.y=clamp(p.y+(p.dashTime>0?p.dy:iy)*speed*dt,36*this.unit,this.height-27*this.unit);
    this.fireClock-=dt;const nearest=this.enemies.slice().sort((a,b)=>dist(a,p)-dist(b,p))[0];
    if(nearest&&this.fireClock<=0&&len<.12&&p.dashTime<=0){const d=dist(p,nearest),a=Math.atan2(nearest.y-p.y,nearest.x-p.x),speed=690*this.unit;this.shots.push({x:p.x,y:p.y-9*this.unit,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,r:5*this.unit,life:Math.max(1.4,d/speed+.2),power:p.power});this.fireClock=p.fireRate;this.events.push({type:'shot',x:p.x,y:p.y});}
    for(const e of this.enemies){
      e.hurt=Math.max(0,e.hurt-dt);e.cooldown-=dt;const d=dist(e,p),a=Math.atan2(p.y-e.y,p.x-e.x);e.angle=a;
      if(this.roomTime<.85)continue;
      if(e.type==='beetle'){e.x+=Math.cos(a)*46*this.unit*dt;e.y+=Math.sin(a)*46*this.unit*dt;}
      else if(e.type==='spore'){if(e.cooldown<=0){this.attack(e);e.cooldown=2.65;}}
      else if(e.type==='guard'){
        e.recovery=Math.max(0,e.recovery-dt);
        if(e.windup>0){e.windup-=dt;if(e.windup<=0)e.dash=.42;}
        else if(e.dash>0){e.dash-=dt;e.x+=Math.cos(e.dashAngle)*360*this.unit*dt;e.y+=Math.sin(e.dashAngle)*360*this.unit*dt;if(e.dash<=0)e.recovery=1.1;}
        else if(e.recovery<=0){if(d<250*this.unit&&e.cooldown<=0){e.windup=.8;e.dashAngle=a;e.cooldown=3.1;}else{e.x+=Math.cos(a)*32*this.unit*dt;e.y+=Math.sin(a)*32*this.unit*dt;}}
      }else if(e.type==='drone'){e.x=e.anchorX+Math.cos(this.roomTime*.8+e.id)*Math.min(65*this.unit,this.width*.08);e.y=e.anchorY+Math.sin(this.roomTime*.8+e.id)*40*this.unit;if(e.cooldown<=0){this.attack(e,2,.18);e.cooldown=2.9;}}
      else if(e.type==='crown'){
        e.x=this.width*.5+Math.sin(this.roomTime*.5)*this.width*.18;e.y=this.height*.24+Math.cos(this.roomTime*.7)*this.height*.04;
        if(e.windup>0){e.windup-=dt;if(e.windup<=0){const count=e.hp<e.maxHp*.5?12:9;for(let i=0;i<count;i++){const angle=i/count*Math.PI*2+e.id*.31+this.roomTime*.12;this.bullets.push({x:e.x,y:e.y,vx:Math.cos(angle)*150*this.unit,vy:Math.sin(angle)*150*this.unit,r:8*this.unit,life:12,color:'#e9b681'});}this.attack(e,3,.14);e.cooldown=e.hp<e.maxHp*.5?2.25:3.1;this.events.push({type:'crown-burst',x:e.x,y:e.y});}}
        else if(e.cooldown<=0)e.windup=.85;
      }
      e.x=clamp(e.x,e.r,this.width-e.r);e.y=clamp(e.y,e.r,this.height-e.r);
      if(dist(e,p)<e.r+17*this.unit)this.hurt();
    }
    for(const b of this.shots){b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;for(const e of this.enemies)if(e.hp>0&&b.life>0&&dist(b,e)<e.r+b.r){e.hp-=b.power;e.hurt=.16;b.life=0;this.events.push({type:'hit',x:e.x,y:e.y});}}
    for(const b of this.bullets){b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;if(dist(b,p)<b.r+15*this.unit){this.hurt();b.life=0;}}
    this.shots=this.shots.filter(b=>b.life>0);this.bullets=this.bullets.filter(b=>b.life>0&&b.x>-30&&b.x<this.width+30&&b.y>-30&&b.y<this.height+30);
    for(const e of this.enemies)if(e.hp<=0){this.kills++;this.score+=e.type==='crown'?1800:150;this.events.push({type:'defeat',enemy:e.type,x:e.x,y:e.y});}
    this.enemies=this.enemies.filter(e=>e.hp>0);
    if(this.phase==='combat'&&this.enemies.length===0){this.score+=500;if(this.room===4){this.phase='won';this.events.push({type:'won'});}else{this.phase='upgrade';this.bullets=[];this.events.push({type:'cleared',room:this.room});}}
  }
  chooseUpgrade(choice){if(this.phase!=='upgrade')return false;const p=this.player;if(choice==='power')p.power++;else if(choice==='quick')p.fireRate=Math.max(.22,p.fireRate*.82);else if(choice==='heart'){p.maxHp++;p.hp=Math.min(p.maxHp,p.hp+3);}else return false;p.hp=Math.min(p.maxHp,p.hp+1);this.room++;this.spawnRoom();return true;}
  checkpoint(){const p=this.player;return{room:this.room,time:this.time,score:this.score,kills:this.kills,stats:{hp:p.hp,maxHp:p.maxHp,power:p.power,fireRate:p.fireRate,speed:p.speed}};}
  snapshot(){return{room:this.room,island:ISLANDS[this.room].name,phase:this.phase,time:this.time,roomTime:this.roomTime,width:this.width,height:this.height,unit:this.unit,score:this.score,kills:this.kills,player:{...this.player},enemies:this.enemies.map(e=>({...e})),bullets:this.bullets.map(b=>({...b}))};}
}

export function guideMovement(state){
  const p=state.player,w=state.width,h=state.height,u=state.unit||1;let x=0,y=0,danger=false;
  for(const b of state.bullets){const dx=p.x-b.x,dy=p.y-b.y,d=Math.hypot(dx,dy),speed=Math.hypot(b.vx,b.vy),along=(dx*b.vx+dy*b.vy)/Math.max(1,speed),across=Math.abs(dx*b.vy-dy*b.vx)/Math.max(1,speed);if(d<175*u&&along>0&&across<65*u){danger=true;const side=(p.x<w/2?1:-1);x+=-b.vy/speed*side*2;y+=b.vx/speed*side*2;}}
  for(const e of state.enemies){const dx=p.x-e.x,dy=p.y-e.y,d=Math.max(1,Math.hypot(dx,dy)),threshold=e.type==='guard'&&e.windup>0?310*u:e.r+115*u;if(d<threshold){danger=true;const q=(threshold-d)/Math.max(30*u,d)+.6;x+=dx/d*q*4;y+=dy/d*q*4;}}
  if(!danger)return{x:0,y:0};
  x+=(w*.5-p.x)*.002;y+=(h*.64-p.y)*.002;
  if(p.x<70*u)x+=3;if(p.x>w-70*u)x-=3;if(p.y<70*u)y+=3;if(p.y>h-70*u)y-=3;const n=Math.hypot(x,y);return n>.01?{x:x/Math.max(1,n),y:y/Math.max(1,n)}:{x:0,y:0};
}
