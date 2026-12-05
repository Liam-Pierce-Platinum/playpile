export const FAMILIES=['flowers','post','tea'];
export const NAMES=[['Seed envelope','Sprouting pot','Daisy bunch','Florist bouquet','Moon wreath'],['Ribbon spool','Pressed card','Tied parcel','Postal crate','Birdhouse post'],['Mint sprig','Porcelain cup','Tea pot','Picnic basket','Garden hamper']];
export const CUSTOMERS=['Pip','Clover','Basil','Juniper','Milo','Wren','Olive','Fennel','Mabel','Robin','Sage','Luna'];
export const ORDERS=[[[0,1],[1,1]],[[0,2],[2,1]],[[1,2],[0,1]],[[2,2],[1,2]],[[0,3],[2,1]],[[1,3],[0,2]],[[2,3],[1,2]],[[0,3],[1,3]],[[2,3],[0,3]],[[0,4],[1,2]],[[1,4],[2,3]],[[2,4],[0,4]]];
const clone=v=>JSON.parse(JSON.stringify(v));
function starter(){const b=Array(25).fill(null);b[6]={family:0,tier:0};b[8]={family:0,tier:0};b[16]={family:1,tier:0};b[18]={family:1,tier:0};return b;}
export function createShop(){return {chapter:0,coins:0,board:starter(),moves:0,status:'playing',history:[]};}
function checkpoint(s){s.history.push({chapter:s.chapter,coins:s.coins,board:clone(s.board),moves:s.moves,status:s.status});if(s.history.length>80)s.history.shift();}
export function supply(s,family){if(s.status!=='playing'||!Number.isInteger(family)||!FAMILIES[family])return false;const i=s.board.indexOf(null);if(i<0)return false;checkpoint(s);s.board[i]={family,tier:0};s.moves++;return i;}
export function move(s,from,to){if(s.status!=='playing'||!Number.isInteger(from)||!Number.isInteger(to)||from===to||!s.board[from]||to<0||to>=25)return {ok:false};checkpoint(s);const a=s.board[from],b=s.board[to];let merged=false;if(b&&a.family===b.family&&a.tier===b.tier&&a.tier<4){s.board[to]={family:a.family,tier:a.tier+1};s.board[from]=null;merged=true;}else{s.board[to]=a;s.board[from]=b;}s.moves++;return {ok:true,merged};}
export function compost(s,index){if(s.status!=='playing'||!Number.isInteger(index)||!s.board[index])return false;checkpoint(s);s.board[index]=null;s.moves++;return true;}
export function undo(s){const old=s.history.pop();if(!old)return false;Object.assign(s,old);return true;}
export function orderSlots(s){if(s.chapter>=ORDERS.length)return [];const used=new Set();return ORDERS[s.chapter].map(([family,tier])=>{const index=s.board.findIndex((v,i)=>!used.has(i)&&v?.family===family&&v.tier===tier);if(index>=0)used.add(index);return index;});}
export function canDeliver(s){const slots=orderSlots(s);return s.status==='playing'&&slots.length>0&&slots.every(i=>i>=0);}
export function deliver(s){if(!canDeliver(s))return false;checkpoint(s);for(const i of orderSlots(s))s.board[i]=null;s.coins+=25+s.chapter*5;s.chapter++;s.moves++;if(s.chapter===ORDERS.length)s.status='won';return true;}
export function resetOrder(s){checkpoint(s);s.board=starter();s.status='playing';return true;}
export function serialize(s){return {chapter:s.chapter,coins:s.coins,board:clone(s.board),moves:s.moves,status:s.status};}
export function restoreShop(raw){
  if(!raw||!Number.isInteger(raw.chapter)||raw.chapter<0||raw.chapter>ORDERS.length||!Array.isArray(raw.board)||raw.board.length!==25)return createShop();
  const board=raw.board.map(v=>v&&Number.isInteger(v.family)&&v.family>=0&&v.family<3&&Number.isInteger(v.tier)&&v.tier>=0&&v.tier<=4?{family:v.family,tier:v.tier}:null);
  const bounded=value=>Number.isFinite(Number(value))?Math.max(0,Math.floor(Number(value))):0;
  return {chapter:raw.chapter,coins:bounded(raw.coins),board,moves:bounded(raw.moves),status:raw.chapter===ORDERS.length?'won':'playing',history:[]};
}
// Returns a normal player action, never mutates the shop. Used by hints and QA.
export function suggest(s){
  if(canDeliver(s))return {type:'deliver'};
  const requirements=ORDERS[s.chapter]||[];
  for(const [family,target] of requirements){
    if(s.board.some(v=>v?.family===family&&v.tier===target))continue;
    for(let tier=target-1;tier>=0;tier--){const pair=[];s.board.forEach((v,i)=>{if(v?.family===family&&v.tier===tier)pair.push(i);});if(pair.length>=2)return {type:'move',from:pair[0],to:pair[1]};}
    if(s.board.includes(null))return {type:'supply',family};
    const unneeded=s.board.findIndex(v=>v&&v.family!==family&&!requirements.some(([f,t])=>v.family===f&&v.tier===t));
    if(unneeded>=0)return {type:'compost',index:unneeded};
  }
  return null;
}
