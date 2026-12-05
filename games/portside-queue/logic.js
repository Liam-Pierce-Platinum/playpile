export const COLORS = [
  { name: 'Coral', color: '#ee806d', dark: '#a74947', mark: 'A' },
  { name: 'Lagoon', color: '#47bea8', dark: '#207b7c', mark: 'B' },
  { name: 'Sunshine', color: '#f3c767', dark: '#ac7a38', mark: 'C' },
  { name: 'Lilac', color: '#aaa0df', dark: '#655fa4', mark: 'D' },
  { name: 'Bluebird', color: '#77b8e2', dark: '#3b77a4', mark: 'E' }
];
export const LEVEL_COUNT = 12;
function rng(seed) { let s = seed >>> 0; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
export function copy(state) { return JSON.parse(JSON.stringify(state)); }
export function createLevel(index = 0) {
  index = Math.max(0, Math.min(LEVEL_COUNT - 1, index | 0));
  const random = rng(7219 + index * 647), laneCount = index < 4 ? 3 : 4;
  const depth = index < 3 ? 2 : index < 8 ? 3 : 4, colorCount = Math.min(5, 3 + Math.floor(index / 4));
  const lanes = Array.from({ length: laneCount }, (_, l) => Array.from({ length: depth }, (_, d) => ({ id: `${l}-${d}`, color: (Math.floor(random() * colorCount) + l + d) % colorCount })));
  const working = lanes.map(a => a.slice()), plan = [], queue = [];
  while (working.some(a => a.length)) {
    const choices = working.map((a, i) => a.length ? i : -1).filter(i => i >= 0);
    const lane = choices[Math.floor(random() * choices.length)];
    plan.push(lane); const boat = working[lane].shift();
    queue.push(boat.color, boat.color, boat.color);
  }
  return { index, lanes, queue, bays: [], bayCount: index < 2 ? 3 : 2, moves: 0, departed: 0, total: laneCount * depth, status: 'playing', plan };
}
export function dispatch(state, lane) {
  if (state.status !== 'playing' || !state.lanes[lane]?.length || state.bays.length >= state.bayCount) return { ok: false, events: [] };
  const boat = state.lanes[lane].shift(); state.bays.push({ ...boat, boarded: 0 }); state.moves++;
  const events = [{ type: 'dispatch', boat: { ...boat }, lane }];
  let moving = true;
  while (moving && state.queue.length) {
    moving = false;
    const bay = state.bays.find(b => b.color === state.queue[0]);
    if (bay) {
      state.queue.shift(); bay.boarded++; moving = true;
      if (bay.boarded === 3) {
        state.bays.splice(state.bays.indexOf(bay), 1); state.departed++;
        events.push({ type: 'departure', boat: { ...bay } });
      }
    }
  }
  if (!state.queue.length && !state.bays.length && state.lanes.every(a => !a.length)) state.status = 'won';
  else if (state.bays.length === state.bayCount && !state.bays.some(b => b.color === state.queue[0])) state.status = 'lost';
  return { ok: true, events };
}
export function solve(state, maxNodes = 120000) {
  const seen = new Set(); let nodes = 0;
  function visit(s) {
    if (s.status === 'won') return [];
    if (s.status !== 'playing' || ++nodes > maxNodes) return null;
    const key = s.lanes.map(a => a.map(b => b.id).join(',')).join('|') + ';' + s.queue.length + ';' + s.bays.map(b => b.color).sort().join(',');
    if (seen.has(key)) return null; seen.add(key);
    const options = s.lanes.map((a, i) => a.length ? i : -1).filter(i => i >= 0).sort((a, b) => Number(s.lanes[b][0].color === s.queue[0]) - Number(s.lanes[a][0].color === s.queue[0]));
    for (const lane of options) { const next = copy(s); dispatch(next, lane); const rest = visit(next); if (rest) return [lane, ...rest]; }
    return null;
  }
  return visit(copy(state));
}
