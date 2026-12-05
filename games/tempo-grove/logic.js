export const TRACKS = [
  {id:'first-light',name:'First Light',bpm:96,beats:64,key:60,palette:['#a8edcf','#ffd58c','#b7b3ff','#f5a9c8'],motif:[0,4,7,9,7,4,2,4],description:'A gentle marimba walk · 42 seconds',difficulty:'Gentle'},
  {id:'rain-dance',name:'Rain Dance',bpm:112,beats:80,key:62,palette:['#82e4ec','#c7ed87','#e4b7ff','#ffbf8f'],motif:[0,3,7,10,7,5,3,2],description:'Syncopated droplets · 45 seconds',difficulty:'Flowing'},
  {id:'firefly-festival',name:'Firefly Festival',bpm:124,beats:96,key:65,palette:['#f5d36d','#a6edbd','#a6baff','#f6a7d3'],motif:[0,4,7,12,9,7,4,2],description:'Bright chords and a full canopy · 49 seconds',difficulty:'Lively'},
];

export function makeChart(index){
  const t=TRACKS[index],beat=60/t.bpm,notes=[];
  for(let b=0;b<t.beats;b++){
    if(b%16===15)continue;
    const lane=(b*3+Math.floor(b/4)+(index===2?Math.floor(b/8):0))%4;
    notes.push({time:1.4+b*beat,lane,pitch:t.key+12+t.motif[b%8],resolved:false});
    if(index>0&&b%8===6)notes.push({time:1.4+(b+.5)*beat,lane:(lane+1)%4,pitch:t.key+12+t.motif[(b+1)%8],resolved:false});
    if(index===2&&b%8===3)notes.push({time:1.4+b*beat,lane:(lane+2)%4,pitch:t.key+19,resolved:false});
  }
  return notes.sort((a,b)=>a.time-b.time||a.lane-b.lane);
}

// Safari may report epoch milliseconds while Chromium uses performance time.
// Judge the original input, not the later task that finally delivers it.
export function inputGameTime(stamp,{now,origin,elapsed,epoch,maxDelay=.25}){
  if(!Number.isFinite(stamp)||stamp<=0)return elapsed;
  const normalized=stamp>1e12?stamp-origin:stamp,delay=now-normalized;
  if(!Number.isFinite(normalized)||normalized<epoch-2||delay< -20||delay>maxDelay*1000)return null;
  return Math.max(0,elapsed-Math.max(0,delay)/1000);
}

export class RhythmRun{
  constructor(trackIndex=0,offsetMs=0){
    this.trackIndex=Math.max(0,Math.min(2,trackIndex|0));this.track=TRACKS[this.trackIndex];this.notes=makeChart(this.trackIndex);
    this.offset=Math.max(-.12,Math.min(.12,offsetMs/1000));this.elapsed=0;this.combo=0;this.bestCombo=0;this.score=0;this.misses=0;this.hits=0;this.weight=0;this.strays=0;this.lastEmptyTap=-1;this.status='playing';this.lastJudgement=null;
    this.duration=1.4+this.track.beats*60/this.track.bpm+.7;
  }
  advance(time){
    if(this.status!=='playing')return[];
    this.elapsed=Math.max(this.elapsed,time);const missed=[];
    // Preserve the real hit window, but wait for a bounded queued-input grace
    // period before committing an automatic miss on a busy mobile main thread.
    for(const n of this.notes)if(!n.resolved&&this.elapsed>n.time+this.offset+.205+.25){n.resolved=true;n.result='miss';this.combo=0;this.misses++;missed.push(n);}
    if(this.misses>=9)this.status='lost';
    else if(this.elapsed>=this.duration&&this.notes.every(n=>n.resolved))this.status='won';
    return missed;
  }
  tap(lane,time=this.elapsed){
    if(this.status!=='playing')return null;
    let closest=null,distance=Infinity;
    for(const n of this.notes){const d=Math.abs(time-n.time-this.offset);if(!n.resolved&&n.lane===lane&&d<distance){closest=n;distance=d;}}
    if(!closest||distance>.205){if(time>1.05&&time-this.lastEmptyTap>.09){this.strays++;this.lastEmptyTap=time;this.combo=0;this.score=Math.max(0,this.score-100);if(this.strays%3===0)this.misses++;if(this.misses>=9)this.status='lost';}this.lastJudgement={label:'Find the beat',lane,time,good:false};return null;}
    closest.resolved=true;const value=distance<=.065?1:distance<=.13?.75:.45;
    closest.result=value===1?'perfect':value===.75?'lovely':'close';this.combo++;this.bestCombo=Math.max(this.bestCombo,this.combo);this.hits++;this.weight+=value;this.score+=Math.round(1000*value+Math.min(this.combo,50)*8);
    this.lastJudgement={label:value===1?'Perfect bloom':value===.75?'Lovely':'Close',lane,time,good:true};return closest;
  }
  get accuracy(){return this.notes.length?Math.round(this.weight/(this.notes.length+this.strays*.5)*1000)/10:0;}
  get grade(){return this.accuracy>=96?'S':this.accuracy>=88?'A':this.accuracy>=75?'B':this.accuracy>=60?'C':'D';}
  snapshot(){return{track:this.trackIndex,elapsed:this.elapsed,duration:this.duration,status:this.status,score:this.score,combo:this.combo,bestCombo:this.bestCombo,misses:this.misses,strays:this.strays,accuracy:this.accuracy,grade:this.grade,offset:this.offset,lastJudgement:this.lastJudgement?{...this.lastJudgement}:null,notes:this.notes.map(n=>({...n}))};}
}
