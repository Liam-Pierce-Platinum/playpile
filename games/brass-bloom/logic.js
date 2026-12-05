export const COLORS = [
  { name: 'Rose', color: '#eb8b83', dark: '#ab5356', mark: 'A' },
  { name: 'Mint', color: '#7bc7ac', dark: '#3b8777', mark: 'B' },
  { name: 'Honey', color: '#eac770', dark: '#a9803d', mark: 'C' },
  { name: 'Iris', color: '#a8a0dc', dark: '#6e659f', mark: 'D' },
  { name: 'Sky', color: '#8cbdd5', dark: '#507f9f', mark: 'E' }
];
export const LEVEL_COUNT = 12;
function rng(seed) { let s = seed >>> 0; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
export function copy(state) { return JSON.parse(JSON.stringify(state)); }
export function exposed(state, plate) { return !plate.removed && plate.blockedBy.every(id => state.plates.find(p => p.id === id)?.removed); }
export function createLevel(index = 0) {
  index = Math.max(0, Math.min(LEVEL_COUNT - 1, index | 0));
  const random = rng(8953 + index * 761), layers = 1 + Math.floor(index / 4), colorCount = Math.min(5, 3 + Math.floor(index / 4));
  const plates = [];
  for (let layer = 0; layer < layers; layer++) for (let column = 0; column < 3; column++) {
    const id = layer * 3 + column;
    plates.push({ id, layer, column, removed: false, blockedBy: layer ? [id - 3] : [], bolts: Array.from({ length: 3 }, (_, n) => ({ id: `${id}-${n}`, color: 0, removed: false })) });
  }
  const planned = [], working = copy({ plates });
  while (working.plates.some(p => !p.removed)) {
    const available = working.plates.filter(p => exposed(working, p)).flatMap(p => p.bolts.filter(b => !b.removed).map(b => ({ p, b })));
    const { p, b } = available[Math.floor(random() * available.length)];
    b.removed = true; planned.push(b.id); if (p.bolts.every(q => q.removed)) p.removed = true;
  }
  const boxQueue = []; let previous = -1;
  for (let group = 0; group < planned.length / 3; group++) {
    let color = Math.floor(random() * colorCount); if (color === previous) color = (color + 1) % colorCount;
    previous = color; boxQueue.push(color);
    for (const id of planned.slice(group * 3, group * 3 + 3)) plates.flatMap(p => p.bolts).find(b => b.id === id).color = color;
  }
  return { index, plates, boxes: boxQueue.splice(0, 2).map((color, i) => ({ color, count: 0, serial: i })), boxQueue, buffer: [], bufferCapacity: 5, moves: 0, matched: 0, total: planned.length, status: 'playing', plan: planned, nextSerial: 2 };
}
function settle(state, events) {
  let progress = true;
  while (progress) {
    progress = false;
    for (const box of state.boxes.slice()) if (box.count === 3) {
      const at = state.boxes.indexOf(box); events.push({ type: 'box', color: box.color });
      if (state.boxQueue.length) state.boxes.splice(at, 1, { color: state.boxQueue.shift(), count: 0, serial: state.nextSerial++ });
      else state.boxes.splice(at, 1);
      progress = true;
    }
    for (let n = 0; n < state.buffer.length; n++) {
      const box = state.boxes.find(b => b.color === state.buffer[n] && b.count < 3);
      if (box) { state.buffer.splice(n--, 1); box.count++; state.matched++; progress = true; }
    }
  }
}
export function removeBolt(state, id) {
  if (state.status !== 'playing') return { ok: false, events: [] };
  const plate = state.plates.find(p => p.bolts.some(b => b.id === id)), bolt = plate?.bolts.find(b => b.id === id);
  if (!plate || !bolt || bolt.removed || !exposed(state, plate)) return { ok: false, events: [] };
  bolt.removed = true; state.moves++; const events = [{ type: 'bolt', id, color: bolt.color }];
  const box = state.boxes.find(b => b.color === bolt.color && b.count < 3);
  if (box) { box.count++; state.matched++; } else state.buffer.push(bolt.color);
  if (plate.bolts.every(b => b.removed)) { plate.removed = true; events.push({ type: 'plate', id: plate.id, layer: plate.layer, column: plate.column }); }
  settle(state, events);
  if (state.plates.every(p => p.removed) && !state.buffer.length && !state.boxes.length) state.status = 'won';
  else if (state.buffer.length >= state.bufferCapacity) state.status = 'lost';
  return { ok: true, events };
}
export function solution(state) {
  if (state.status !== 'playing') return [];
  return state.plan.filter(id => !state.plates.flatMap(p => p.bolts).find(b => b.id === id).removed);
}
