import { PocketGame, clamp, roundRect, text, hit, Particles } from '../_shared/pocket-kit.js';
import { COLORS, LEVEL_COUNT, createLevel, dispatch, solve, copy } from './logic.js';

const kit = new PocketGame({ id: 'portside-queue', title: 'Portside Queue', subtitle: 'A little harbor. A very particular queue.', instructions: 'Tap the front boat in a lane. Passengers board boats with the same color and letter. Keep a loading bay free for whoever is next. Undo and hints are always free.', accent: '#a7d9bc', background: '#173e4b', soundTheme: 'surf' });
let saved = kit.readSave({ unlocked: 1, level: 0, stars: {} });
saved.unlocked = clamp(Math.floor(Number(saved.unlocked)) || 1, 1, LEVEL_COUNT); saved.level = clamp(Math.floor(Number(saved.level)) || 0, 0, saved.unlocked - 1);
saved.stars = saved.stars && typeof saved.stars === 'object' && !Array.isArray(saved.stars) ? Object.fromEntries(Object.entries(saved.stars).filter(([key,value]) => /^\d+$/.test(key) && Number(key) < LEVEL_COUNT && value === true)) : {};
let level = saved.level, state = createLevel(level), history = [], pending = 0, hintLane = -1, hintTime = 0, ghosts = [], layout = {}, hovered = null;
const particles = new Particles();
function menuLevels() {
  kit.menuContent.innerHTML = '';
  const note = document.createElement('p'); note.className = 'portside-menu-note'; note.textContent = `${saved.unlocked} of 12 departures open · progress stays in this browser`;
  const grid = document.createElement('div'); grid.className = 'portside-levels';
  for (let n = 0; n < LEVEL_COUNT; n++) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = `${n + 1}${saved.stars[n] ? ' ★' : ''}`; b.disabled = n >= saved.unlocked; b.setAttribute('aria-label', `Departure ${n + 1}${b.disabled ? ', locked' : ''}`); b.setAttribute('aria-pressed', String(level === n));
    b.onclick = () => { level = n; saved.level = n; kit.writeSave(saved); state = createLevel(level); menuLevels(); };
    grid.append(b);
  }
  kit.menuContent.append(note, grid);
}
menuLevels();
function reset() { state = createLevel(level); history = []; pending = 0; ghosts = []; hintLane = -1; if (level === 0 && !saved.stars[0]) { hintLane = solve(state)[0]; hintTime = 5; } saved.level = level; kit.writeSave(saved); menuLevels(); }
kit.onStart = reset; kit.onRetry = reset;
kit.onNext = () => { level = Math.min(LEVEL_COUNT - 1, level + 1); reset(); };
kit.onMenu = menuLevels;
function finish() {
  if (state.status === 'won') {
    saved.unlocked = Math.max(saved.unlocked, Math.min(LEVEL_COUNT, level + 2)); saved.stars[level] = true; kit.writeSave(saved); menuLevels();
    kit.audio.sfx('success');
    kit.finish({ won: true, title: level === LEVEL_COUNT - 1 ? 'A harbor full of happy endings' : 'All aboard!', body: level === LEVEL_COUNT - 1 ? 'You cleared every departure. Revisit any harbor and see how neatly you can run it.' : `${state.total} boats away and nobody left behind. The next departure has a fresh little tangle to untie.`, score: state.total * 100, nextLabel: level < LEVEL_COUNT - 1 ? 'Next departure' : null });
  } else kit.finish({ won: false, title: 'The bays are full', body: 'The next passengers need a different boat. Try sending their color first and save a bay for the unexpected.', score: state.departed * 100, nextLabel: null });
}
function choose(lane) {
  if (pending || state.status !== 'playing') return;
  const previous = copy(state), result = dispatch(state, lane);
  if (!result.ok) { kit.audio.sfx('error'); return; }
  history.push(previous); hintLane = -1; kit.audio.sfx(result.events.some(e => e.type === 'departure') ? 'match' : 'tap');
  const source = layout.lanes?.[lane];
  for (const event of result.events) if (event.type === 'departure' && source) {
    ghosts.push({ x: source.x + source.w / 2, y: source.y + source.h / 2, color: event.boat.color, t: 0, lane });
    particles.emit(source.x + source.w / 2, source.y + source.h / 2, [COLORS[event.boat.color].color, '#fff3ce'], 10, 50);
  }
  if (state.status !== 'playing') { pending = state.status === 'won' ? .85 : .35; if (state.status === 'lost') kit.audio.sfx('error'); }
}
function undo() { if (!history.length || pending) return; state = history.pop(); ghosts = []; hintLane = -1; kit.audio.sfx('whoosh'); }
function hint() { const path = solve(state); if (path?.length) { hintLane = path[0]; hintTime = 4; kit.toast(`Try the front ${COLORS[state.lanes[hintLane][0].color].name.toLowerCase()} boat in lane ${hintLane + 1}.`); kit.audio.sfx('coin'); } }
kit.pointer = (type, p) => {
  if (type === 'move') hovered = p;
  if (type !== 'down' || kit.mode !== 'playing' || pending) return;
  if (hit(p, layout.undo)) return undo(); if (hit(p, layout.hint)) return hint(); if (hit(p, layout.menu)) return kit.showMenu();
  const lane = layout.lanes.findIndex(r => hit(p, r)); if (lane >= 0 && state.lanes[lane].length) choose(lane);
};
kit.key = (type, e) => { if (type !== 'down' || kit.mode !== 'playing') return; if (/Digit[1-4]/.test(e.code)) choose(Number(e.code.slice(-1)) - 1); if (e.code === 'KeyU') undo(); if (e.code === 'KeyH') hint(); };
kit.update = dt => { particles.update(dt); ghosts.forEach(g => g.t += dt); ghosts = ghosts.filter(g => g.t < .85); hintTime -= dt; if (hintTime <= 0) hintLane = -1; if (pending > 0) { pending -= dt; if (pending <= 0) { pending = 0; finish(); } } };

function rr(c, x, y, w, h, r, fill, stroke) { roundRect(c, x, y, w, h, r, fill, stroke); }
function label(c, s, x, y, size = 14, color = '#f5eedb', align = 'left', weight = 600) { text(c, s, x, y, size, color, align, weight); }
function boat(c, x, y, w, h, color, alpha = 1, clock = 0) {
  const a = COLORS[color]; c.save(); c.globalAlpha *= alpha; c.translate(x, y + Math.sin(clock * 2 + color) * 1.2);
  c.fillStyle = '#082f3a66'; c.beginPath(); c.ellipse(2, h * .42, w * .58, h * .18, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = a.dark; c.beginPath(); c.moveTo(-w * .5, -h * .35); c.lineTo(w * .5, -h * .35); c.lineTo(w * .44, h * .34); c.quadraticCurveTo(0, h * .69, -w * .44, h * .34); c.closePath(); c.fill();
  c.fillStyle = a.color; c.beginPath(); c.moveTo(-w * .48, -h * .44); c.lineTo(w * .48, -h * .44); c.lineTo(w * .4, h * .22); c.quadraticCurveTo(0, h * .53, -w * .4, h * .22); c.closePath(); c.fill();
  c.strokeStyle = '#fff7dcaa'; c.lineWidth = 2; c.beginPath(); c.moveTo(-w * .37, -h * .3); c.lineTo(-w * .3, h * .19); c.quadraticCurveTo(0, h * .42, w * .3, h * .19); c.lineTo(w * .37, -h * .3); c.stroke();
  rr(c, -w * .33, -h * .35, w * .66, h * .56, Math.min(9, w * .14), '#fff0d5');
  rr(c, -w * .24, -h * .27, w * .48, h * .18, 4, '#355a69');
  c.fillStyle = '#8bc6d2'; c.beginPath(); c.moveTo(-w * .2, -h * .24); c.lineTo(w * .18, -h * .24); c.lineTo(-w * .03, -h * .12); c.lineTo(-w * .2, -h * .12); c.fill();
  c.strokeStyle = '#fff3d7'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -h * .27); c.lineTo(0, -h * .1); c.stroke();
  rr(c, -w * .2, -h * .025, w * .4, h * .24, 4, a.color);
  label(c, a.mark, 0, h * .16, Math.max(14, w * .22), '#183f4a', 'center', 800);
  c.fillStyle = '#fae6ad'; for (const xx of [-w * .38, w * .38]) { c.beginPath(); c.arc(xx, -h * .4, 2, 0, 7); c.fill(); }
  c.restore();
}
function person(c, x, y, color, n, clock, small = false) {
  const a = COLORS[color], s = small ? .8 : 1; c.save(); c.translate(x, y + Math.sin(clock * 2 + n) * 1.2); c.scale(s, s);
  c.fillStyle = '#153a4455'; c.beginPath(); c.ellipse(0, 30, 10, 4, 0, 0, 7); c.fill();
  c.strokeStyle = '#35536b'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(-4, 19); c.lineTo(-5, 28); c.moveTo(4, 19); c.lineTo(5, 28); c.stroke();
  rr(c, -9, 2, 18, 19, 5, a.color); label(c, a.mark, 0, 16, 10, '#153d48', 'center', 800);
  c.strokeStyle = '#e4b28b'; c.lineWidth = 4; c.beginPath(); c.moveTo(-9, 6); c.lineTo(-12, 16); c.moveTo(9, 6); c.lineTo(12, 16); c.stroke();
  c.fillStyle = '#efc6a1'; c.beginPath(); c.arc(0, -4, 8, 0, 7); c.fill();
  c.fillStyle = n % 2 ? '#5f443c' : '#293b47'; c.beginPath(); c.arc(0, -6, 8, Math.PI, Math.PI * 2); c.fill();
  c.fillStyle = '#29424c'; c.fillRect(-3, -4, 1.5, 2); c.fillRect(2, -4, 1.5, 2);
  c.restore();
}
function control(c, name, rect, enabled = true, selected = false) { rr(c, rect.x, rect.y + 3, rect.w, rect.h, 13, '#0b2935'); rr(c, rect.x, rect.y, rect.w, rect.h - 2, 13, enabled ? selected ? '#ffe0a0' : '#dce9d9' : '#5b7478'); label(c, name, rect.x + rect.w / 2, rect.y + rect.h / 2 + 4, 14, enabled ? '#21434b' : '#d0dcd5', 'center', 750); }
function harborOffice(c, x, y, scale) {
  c.save(); c.translate(x, y); c.scale(scale, scale);
  c.fillStyle = '#153b4266'; c.beginPath(); c.ellipse(7, 32, 65, 12, 0, 0, 7); c.fill();
  c.fillStyle = '#caa574'; c.beginPath(); c.moveTo(41,-10); c.lineTo(57,-22); c.lineTo(57,21); c.lineTo(41,32); c.fill();
  rr(c,-43,-14,84,47,3,'#f1dab0'); c.fillStyle='#ba6759'; c.beginPath(); c.moveTo(-50,-14); c.lineTo(-6,-40); c.lineTo(47,-15); c.closePath(); c.fill();
  c.fillStyle='#8d4e49'; c.beginPath(); c.moveTo(-6,-40); c.lineTo(12,-50); c.lineTo(60,-25); c.lineTo(47,-15); c.fill();
  rr(c,-14,4,25,29,2,'#4c766f'); rr(c,-35,0,15,15,2,'#618f8c'); rr(c,20,0,15,15,2,'#618f8c');
  c.fillStyle='#faf0d4';c.fillRect(-29,0,2,15);c.fillRect(26,0,2,15);c.fillRect(-35,6,15,2);c.fillRect(20,6,15,2);
  rr(c,-34,-19,62,12,3,'#324f56');label(c,'PORTSIDE',-3,-12,8,'#f4e6ba','center',800);
  c.fillStyle='#dba35e';c.beginPath();c.moveTo(-47,14);c.lineTo(-29,9);c.lineTo(-20,21);c.lineTo(-43,26);c.fill();
  for(const [xx,yy] of [[-56,26],[60,18]]){rr(c,xx-7,yy,14,10,2,'#9a7954');c.fillStyle='#5c9476';c.beginPath();c.arc(xx,yy-4,10,0,7);c.fill();c.fillStyle='#85b78a';c.beginPath();c.arc(xx-3,yy-8,6,0,7);c.fill();}
  c.restore();
}
kit.draw = (c, { w, h, clock }) => {
  const wide = w > h * 1.25, side = wide ? Math.min(260, w * .31) : 0, compactWide = wide && h < 320;
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#397b85'); g.addColorStop(.5, '#246477'); g.addColorStop(1, '#123d58'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#a3e3ce22'; c.lineWidth = 2;
  for (let y = 12; y < h; y += 31) { c.beginPath(); for (let x = -20; x <= w + 20; x += 10) { const yy = y + Math.sin(x * .027 + clock * .7 + y) * 3; if (x === -20) c.moveTo(x, yy); else c.lineTo(x, yy); } c.stroke(); }
  for (let n = 0; n < 7; n++) { const x = (n * 119 + clock * 3) % (w + 30) - 15, y = 38 + n * 47 % Math.max(50, h - 80); c.fillStyle = '#c5e6d029'; c.fillRect(x, y, 17, 2); }
  label(c, `DEPARTURE ${String(level + 1).padStart(2, '0')}`, 18, 28, 14, '#b7e0d0', 'left', 800);
  label(c, `${state.departed} / ${state.total} away`, wide ? w - side - 28 : w - 18, 28, 17, '#fff2d5', 'right', 750);
  const q = wide ? { x: w - side - 8, y: 48, w: side - 8, h: 82 } : { x: 16, y: h < 600 ? 48 : 55, w: w - 32, h: h < 600 ? 80 : 94 };
  rr(c, q.x, q.y + 4, q.w, q.h, 18, '#133d4b66'); rr(c, q.x, q.y, q.w, q.h, 18, '#e6d7b2');
  c.fillStyle = '#bfa978'; for (let n = 1; n < 6; n++) c.fillRect(q.x + 8, q.y + n * q.h / 6, q.w - 16, 1);
  label(c, 'NEXT PASSENGERS', q.x + 12, q.y + 20, 12, '#48625f', 'left', 800);
  const count = Math.max(3, Math.min(10, Math.floor((q.w - 22) / 29))), step = Math.min(33, (q.w - 22) / count);
  for (let n = 0; n < Math.min(count, state.queue.length); n++) person(c, q.x + 18 + n * step, q.y + (q.h < 88 ? 42 : 47), state.queue[n], n, clock, q.h < 88);
  if (state.queue.length) { rr(c, q.x + 7, q.y + 28, step * Math.min(3, count), q.h - 34, 10, null, '#247d7b99'); }
  else label(c, 'Everyone made it!', q.x + q.w / 2, q.y + 56, 17, '#2a665f', 'center', 800);
  const bayY = wide ? 151 : h - 156, bayH = wide ? Math.max(44, Math.min(68, (h - 221) / state.bayCount)) : 78;
  const deck = wide ? { x: 18, y: 60, w: w - side - 53, h: h - 135 } : { x: 20, y: q.y + q.h + 22, w: w - 40, h: bayY - (q.y + q.h + 22) - 21 };
  rr(c, deck.x - 7, deck.y + 8, deck.w + 14, deck.h + 10, 14, '#092f42aa');
  rr(c, deck.x - 7, deck.y, deck.w + 14, deck.h + 7, 14, '#c7ae79');
  c.strokeStyle = '#9b815461'; c.lineWidth = 1; for (let x = deck.x + 6; x < deck.x + deck.w; x += 17) { c.beginPath(); c.moveTo(x, deck.y + 5); c.lineTo(x, deck.y + deck.h); c.stroke(); }
  const laneW = deck.w / state.lanes.length, maxDepth = Math.max(1, ...state.lanes.map(a => a.length));
  const boatH = clamp(deck.h / (maxDepth + .55), 38, wide ? 69 : 89), boatW = clamp(laneW * .7, 48, 79);
  const rowStep = Math.max(boatH * .9, (deck.h - boatH * 1.04) / (maxDepth + .2));
  const spare = deck.h - boatH * (maxDepth + .6), office = spare > 100;
  if (office) harborOffice(c, deck.x + deck.w / 2, deck.y + Math.min(66, spare * .4), Math.min(1, deck.w / 260));
  layout.lanes = [];
  for (let l = 0; l < state.lanes.length; l++) {
    const xx = deck.x + laneW * (l + .5), frontY = deck.y + deck.h - boatH * .55;
    const slipTop = deck.y + (office ? Math.min(99, spare * .68) : 25), slipH = deck.y + deck.h + 2 - slipTop;
    const water = c.createLinearGradient(0,slipTop,0,slipTop+slipH);water.addColorStop(0,'#3c7f85');water.addColorStop(1,'#226171');
    rr(c,deck.x+laneW*l+8,slipTop,laneW-16,slipH,9,water,'#8f784d');
    c.strokeStyle='#a4ded42b';c.lineWidth=1.5;for(let yy=slipTop+14;yy<slipTop+slipH;yy+=24){c.beginPath();c.moveTo(xx-laneW*.25,yy);c.quadraticCurveTo(xx,yy+Math.sin(clock+yy)*3,xx+laneW*.25,yy);c.stroke();}
    c.fillStyle = '#695d3d55'; c.fillRect(deck.x + laneW * l + 2, deck.y + 7, 3, deck.h - 15);
    label(c, String(l + 1), xx, deck.y + 15, 11, '#756347', 'center', 800);
    for (let n = state.lanes[l].length - 1; n >= 0; n--) {
      const b = state.lanes[l][n]; const yy = frontY - n * rowStep;
      if (n === 0 && hintLane === l) { c.save(); c.shadowColor = '#fff5b2'; c.shadowBlur = 18; rr(c, xx - boatW * .63, yy - boatH * .55, boatW * 1.26, boatH * 1.1, 16, '#fff0ad55', '#fff0b3'); c.restore(); }
      boat(c, xx, yy, boatW, boatH, b.color, n ? .73 : 1, clock);
    }
    layout.lanes.push({ x: xx - Math.max(boatW / 2, 24), y: frontY - Math.max(boatH * .52, 23), w: Math.max(boatW, 48), h: Math.max(boatH, 48) });
    if (!state.lanes[l].length) { c.strokeStyle = '#a58f5d'; c.lineWidth = 2; c.setLineDash([5, 6]); c.strokeRect(xx - 19, frontY - 22, 38, 40); c.setLineDash([]); }
    c.fillStyle = '#716444'; c.beginPath(); c.arc(xx - laneW * .39, deck.y + deck.h + 2, 4, 0, 7); c.fill();
  }
  if (wide) label(c, 'LOADING BAYS', w - side + 3, bayY - 8, 12, '#d3e9d8', 'left', 800);
  else label(c, 'LOADING BAYS · KEEP ONE FREE', 20, bayY - 7, 12, '#cee5d5', 'left', 800);
  layout.bays = [];
  for (let n = 0; n < state.bayCount; n++) {
    const r = compactWide ? { x: w-side-8+n*(side)/state.bayCount, y:bayY, w:side/state.bayCount-8, h:h-bayY-16 } : wide ? { x: w - side - 8, y: bayY + n * (bayH + 7), w: side - 8, h: bayH } : { x: 16 + n * (w - 24) / state.bayCount, y: bayY, w: (w - 24) / state.bayCount - 8, h: bayH };
    layout.bays.push({...r});
    rr(c, r.x, r.y, r.w, r.h, 14, '#103b4f77', '#7cc5c077');
    const b = state.bays[n];
    if (b) { const rows=wide&&!compactWide;c.save(); c.translate(r.x + (rows ? 45 : r.w / 2), r.y + r.h / 2 - (rows ? 0 : 7)); c.rotate(-Math.PI / 2); boat(c, 0, 0, 34, compactWide?Math.min(55,r.w-9):55, b.color, 1, clock); c.restore(); label(c, rows ? `Waiting for ${COLORS[b.color].mark}` : compactWide ? `Wait ${COLORS[b.color].mark}` : `Waiting · ${COLORS[b.color].mark}`, rows ? r.x + 80 : r.x + r.w / 2, rows ? r.y + r.h / 2 + 5 : r.y + r.h - 8, 12, '#f3e8ce', rows ? 'left' : 'center', 700); }
    else { label(c, 'FREE', r.x + r.w / 2, r.y + r.h / 2 + 5, 13, '#9ccbc4', 'center', 700); c.strokeStyle = '#83b4ae55'; c.beginPath(); c.arc(r.x + r.w / 2, r.y + r.h / 2 - 12, 5, 0, 7); c.stroke(); }
  }
  const controlsW = wide ? deck.w : w - 32, controlsX = wide ? deck.x : 16, gap = 9, bw = (controlsW - gap * 2) / 3;
  layout.undo = { x: controlsX, y: h - 58, w: bw, h: 44 }; layout.hint = { x: controlsX + bw + gap, y: h - 58, w: bw, h: 44 }; layout.menu = { x: controlsX + (bw + gap) * 2, y: h - 58, w: bw, h: 44 };
  control(c, 'Undo', layout.undo, !!history.length); control(c, 'Hint', layout.hint, true, hintLane >= 0); control(c, 'Departures', layout.menu);
  for (const g of ghosts) { const t = g.t / .85, x = g.x + Math.sin(t * Math.PI) * 30 + t * (w - g.x + 70), y = g.y + Math.sin(t * Math.PI / 2) * 120; boat(c, x, y, 46, 65, g.color, 1 - t * .4, clock); }
  particles.draw(c);
};
window.__game = { get state() { return copy(state); }, get hitboxes() { return copy(layout); }, get solution() { return solve(state); }, get selectedLevel() { return level; }, get saved() { return copy(saved); }, get kit() { return { mode: kit.mode, width: kit.width, height: kit.height, soundState: kit.audio.context?.state }; } };
