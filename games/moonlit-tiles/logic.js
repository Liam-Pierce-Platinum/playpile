export const LEVELS = 12;
const copy = v => JSON.parse(JSON.stringify(v));
function random(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const overlap = (a,b) => Math.abs(a.x-b.x)<.94 && Math.abs(a.y-b.y)<.94;
export function exposed(state, tile) { return !state.picked.includes(tile.id) && !state.tiles.some(other => other.z>tile.z && !state.picked.includes(other.id) && overlap(tile,other)); }
export function makeLevel(level=0) {
  level=Math.max(0,Math.min(LEVELS-1,Math.floor(level)));
  const cols=level<2?4:level<5?5:6, rows=level<3?3:level<7?4:5;
  const rand=random(9187+level*731), tiles=[];
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)tiles.push({id:tiles.length,x,y,z:0,type:0,order:0});
  const candidates=[];
  for(let y=0;y<rows-1;y++)for(let x=0;x<cols-1;x++) candidates.push({x:x+.5,y:y+.5,z:1});
  candidates.sort(()=>rand()-.5);
  let upper=Math.min(candidates.length,3+Math.floor(level/2)*3);
  while((tiles.length+upper)%3) upper--;
  candidates.slice(0,upper).forEach(p=>tiles.push({...p,id:tiles.length,type:0,order:0}));
  if(level>=8){
    const tops=[{x:1,y:1,z:2},{x:cols-2,y:1,z:2},{x:(cols-1)/2,y:rows-2,z:2}];
    tops.forEach(p=>tiles.push({...p,id:tiles.length,type:0,order:0}));
  }
  const state={level,cols,rows,tiles,picked:[],tray:[],moves:0,matches:0,status:'playing',history:[]};
  const peel=[];
  while(peel.length<tiles.length){
    const active=tiles.filter(t=>!peel.includes(t.id)&&!tiles.some(o=>o.z>t.z&&!peel.includes(o.id)&&overlap(t,o)));
    const selected=active[Math.floor(rand()*active.length)]; peel.push(selected.id);
  }
  const types=Math.min(8,3+Math.floor(level/2));
  let last=-1;
  for(let i=0;i<peel.length;i+=3){ let type=Math.floor(rand()*types);if(type===last)type=(type+1)%types;last=type;for(let k=0;k<3;k++){const t=tiles[peel[i+k]]; t.type=type;t.order=i+k;}}
  return state;
}
export function pick(state,id) {
  if(state.status!=='playing')return {ok:false};
  const tile=state.tiles.find(t=>t.id===id);
  if(!tile||!exposed(state,tile))return {ok:false};
  state.history.push({picked:[...state.picked],tray:[...state.tray],moves:state.moves,matches:state.matches,status:state.status});
  state.picked.push(id);state.tray.push(id);state.moves++;
  const same=state.tray.filter(i=>state.tiles[i].type===tile.type);
  let matched=[];
  if(same.length===3){matched=same;state.tray=state.tray.filter(i=>!same.includes(i));state.matches++;}
  if(state.picked.length===state.tiles.length&&state.tray.length===0)state.status='won';
  else if(state.tray.length>=7)state.status='lost';
  return {ok:true,matched};
}
export function undo(state){const previous=state.history.pop();if(!previous)return false;Object.assign(state,previous);return true;}
export function canonicalMove(state){return state.tiles.filter(t=>exposed(state,t)).sort((a,b)=>a.order-b.order)[0]?.id??null;}
export function hint(state,limit=60000){
  if(state.status!=='playing')return null;
  let nodes=0; const seen=new Set();
  function search(picked,tray){
    if(++nodes>limit)return null;
    if(picked.size===state.tiles.length)return [];
    const key=[...picked].sort((a,b)=>a-b).join(',')+'|'+tray.slice().sort().join(','); if(seen.has(key))return null;seen.add(key);
    const active=state.tiles.filter(t=>!picked.has(t.id)&&!state.tiles.some(o=>o.z>t.z&&!picked.has(o.id)&&overlap(t,o)));
    active.sort((a,b)=>tray.filter(v=>v===b.type).length-tray.filter(v=>v===a.type).length||a.order-b.order);
    for(const t of active){const nextTray=[...tray,t.type];if(nextTray.filter(v=>v===t.type).length===3){for(let i=nextTray.length-1;i>=0;i--)if(nextTray[i]===t.type)nextTray.splice(i,1);}if(nextTray.length>=7)continue;const nextPicked=new Set(picked);nextPicked.add(t.id);const result=search(nextPicked,nextTray);if(result)return[t.id,...result];}
    return null;
  }
  return search(new Set(state.picked),state.tray.map(i=>state.tiles[i].type))?.[0]??null;
}
export function saveProgress(value={}){return {unlocked:Math.max(0,Math.min(LEVELS,Number.isInteger(value.unlocked)?value.unlocked:0)),stars:Array.from({length:LEVELS},(_,i)=>Math.max(0,Math.min(3,Number(value.stars?.[i])||0)))};}
export const snapshot = state => copy({...state,history:undefined});
