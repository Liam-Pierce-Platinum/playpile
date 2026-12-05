import { PocketGame, clamp, roundRect, text, hit, Particles } from '../_shared/pocket-kit.js';
import { COLORS, LEVEL_COUNT, createLevel, removeBolt, solution, exposed, copy } from './logic.js';
const kit = new PocketGame({ id: 'brass-bloom', title: 'Brass & Bloom', subtitle: 'A tiny mechanical garden to take apart.', instructions: 'Tap an exposed screw. Match its color and letter to a toolbox. Three screws fill a box; a new box then slides in. Five unmatched screws fill the tray, so plan ahead. Undo and hints are free.', accent: '#efd295', background: '#243c3b', soundTheme: 'workshop' });
let saved = kit.readSave({ unlocked: 1, level: 0, stars: {} });
saved.unlocked = clamp(Math.floor(Number(saved.unlocked)) || 1, 1, LEVEL_COUNT); saved.level = clamp(Math.floor(Number(saved.level)) || 0, 0, saved.unlocked - 1);
saved.stars = saved.stars && typeof saved.stars === 'object' && !Array.isArray(saved.stars) ? Object.fromEntries(Object.entries(saved.stars).filter(([key,value]) => /^\d+$/.test(key) && Number(key) < LEVEL_COUNT && value === true)) : {};
let level = saved.level, state = createLevel(level), history = [], layout = {}, boltsFlying = [], petalsFalling = [], pending = 0, hintId = '', hintTime = 0;
const particles = new Particles();
function menuLevels() {
  kit.menuContent.innerHTML = ''; const note = document.createElement('p'); note.className = 'bloom-menu-note'; note.textContent = `${saved.unlocked} of 12 mechanisms open · no timers, just a little tinkering`;
  const grid = document.createElement('div'); grid.className = 'bloom-levels';
  for (let n = 0; n < LEVEL_COUNT; n++) { const b = document.createElement('button'); b.type = 'button'; b.textContent = `${n + 1}${saved.stars[n] ? ' ✦' : ''}`; b.disabled = n >= saved.unlocked; b.setAttribute('aria-label', `Mechanism ${n + 1}${b.disabled ? ', locked' : ''}`); b.setAttribute('aria-pressed', String(n === level)); b.onclick = () => { level = n; saved.level = n; kit.writeSave(saved); state = createLevel(level); menuLevels(); }; grid.append(b); }
  kit.menuContent.append(note, grid);
}
menuLevels();
function reset() { state = createLevel(level); history = []; boltsFlying = []; petalsFalling = []; pending = 0; hintId = ''; saved.level = level; kit.writeSave(saved); menuLevels(); }
kit.onStart = reset; kit.onRetry = reset; kit.onMenu = menuLevels;
kit.onNext = () => { level = Math.min(LEVEL_COUNT - 1, level + 1); reset(); };
function finish() {
  if (state.status === 'won') {
    saved.unlocked = Math.max(saved.unlocked, Math.min(LEVEL_COUNT, level + 2)); saved.stars[level] = true; kit.writeSave(saved); menuLevels(); kit.audio.sfx('success');
    kit.finish({ won: true, title: level === LEVEL_COUNT - 1 ? 'The garden is yours' : 'Beautifully unbolted', body: level === LEVEL_COUNT - 1 ? 'Every mechanism is unwound. The whole workshop is open if you fancy another quiet afternoon.' : 'Every screw is home and every petal is free. There is another curious little machine on the bench.', score: state.matched * 100, nextLabel: level < LEVEL_COUNT - 1 ? 'Next mechanism' : null });
  } else kit.finish({ won: false, title: 'The tray is full', body: 'Too many screws are waiting for their box. Try the colors already on the bench first. A fresh attempt is always free.', score: state.matched * 100, nextLabel: null });
}
function choose(id) {
  if (pending || state.status !== 'playing') return;
  const before = copy(state), source = layout.bolts.find(b => b.id === id), result = removeBolt(state, id);
  if (!result.ok) { kit.audio.sfx('error'); return; }
  history.push(before); hintId = ''; kit.audio.sfx(result.events.some(e => e.type === 'box') ? 'match' : 'tap', .8 + (state.moves % 3) * .13);
  const event = result.events[0]; if (source) {
    const target = layout.boxes.find(b => b.color === event.color) || layout.tray;
    boltsFlying.push({ x: source.x, y: source.y, tx: target.x + target.w / 2, ty: target.y + target.h / 2, color: event.color, t: 0 });
    particles.emit(source.x, source.y, ['#f6dca1', COLORS[event.color].color], 8, 45);
  }
  for (const event of result.events) if (event.type === 'plate') {
    const p = layout.plates.find(p => p.id === event.id); if (p) petalsFalling.push({ ...p, t: 0 });
  }
  if (state.status !== 'playing') { pending = state.status === 'won' ? .85 : .35; if (state.status === 'lost') kit.audio.sfx('error'); }
}
function undo() { if (!history.length || pending) return; state = history.pop(); boltsFlying = []; petalsFalling = []; hintId = ''; kit.audio.sfx('whoosh'); }
function hint() { const next = solution(state)[0]; if (next) { hintId = next; hintTime = 4; kit.toast('That glowing screw has a box ready for it.'); kit.audio.sfx('coin'); } }
kit.pointer = (type, p) => {
  if (type !== 'down' || kit.mode !== 'playing' || pending) return;
  if (hit(p, layout.undo)) return undo(); if (hit(p, layout.hint)) return hint(); if (hit(p, layout.menu)) return kit.showMenu();
  const b = layout.bolts.filter(b => b.exposed && (Math.hypot(p.x-b.x,p.y-b.y)<=b.r || Math.hypot(p.x-b.badgeX,p.y-b.y)<=10)).sort((a,b)=>Math.hypot(p.x-a.x,p.y-a.y)-Math.hypot(p.x-b.x,p.y-b.y))[0]; if (b) choose(b.id);
};
kit.key = (type, e) => { if (type !== 'down' || kit.mode !== 'playing') return; if (e.code === 'KeyU') undo(); if (e.code === 'KeyH') hint(); };
kit.update = dt => { particles.update(dt); for (const b of boltsFlying) b.t += dt; boltsFlying = boltsFlying.filter(b => b.t < .6); for (const p of petalsFalling) p.t += dt; petalsFalling = petalsFalling.filter(p => p.t < .8); hintTime -= dt; if (hintTime <= 0) hintId = ''; if (pending > 0) { pending -= dt; if (pending <= 0) { pending = 0; finish(); } } };
const rr = (c, x, y, w, h, r, fill, stroke) => roundRect(c, x, y, w, h, r, fill, stroke);
const label = (c, s, x, y, size = 14, color = '#f6e6c7', align = 'left', weight = 600) => text(c, s, x, y, size, color, align, weight);
function petalPath(c, w, h) { c.beginPath(); c.moveTo(0, -h * .5); c.bezierCurveTo(w * .74, -h * .41, w * .59, h * .25, 0, h * .5); c.bezierCurveTo(-w * .59, h * .25, -w * .74, -h * .41, 0, -h * .5); c.closePath(); }
function petal(c, geo, alpha = 1, cleared = false) {
  c.save(); c.translate(geo.x, geo.y); c.rotate(geo.angle); c.globalAlpha *= alpha;
  c.shadowColor = '#081e20aa'; c.shadowBlur = 12; c.shadowOffsetY = 7; petalPath(c, geo.w, geo.h); c.fillStyle = '#89683c'; c.fill(); c.shadowBlur = 0; c.shadowOffsetY = 0;
  const frame = c.createLinearGradient(-geo.w / 2, 0, geo.w / 2, 0); frame.addColorStop(0, '#a88545'); frame.addColorStop(.35, '#efd391'); frame.addColorStop(.7, '#bd985b'); frame.addColorStop(1, '#89663a'); petalPath(c, geo.w, geo.h); c.fillStyle = frame; c.fill();
  c.save(); c.scale(.86, .945); petalPath(c, geo.w, geo.h); const glass = c.createLinearGradient(-30, -90, 30, 90); glass.addColorStop(0, ['#8fb8a1','#b0a8ba','#a7c7c1'][geo.column]); glass.addColorStop(.6, ['#527d72','#6d7e86','#538581'][geo.column]); glass.addColorStop(1, '#355b55'); c.fillStyle = glass; c.fill(); c.strokeStyle = '#f1dda777'; c.lineWidth = 1.6; c.stroke(); c.clip();
  c.strokeStyle = '#e9d8a566'; c.lineWidth = 1;
  for (let n = -3; n <= 3; n++) { c.beginPath(); c.moveTo(0, n * geo.h / 8); c.quadraticCurveTo(geo.w * .13, n * geo.h / 8 - 10, geo.w * .48, n * geo.h / 8 - 24); c.moveTo(0, n * geo.h / 8); c.quadraticCurveTo(-geo.w * .13, n * geo.h / 8 - 10, -geo.w * .48, n * geo.h / 8 - 24); c.stroke(); }
  c.strokeStyle = '#f4edcf55'; c.lineWidth = 4; c.beginPath(); c.moveTo(-geo.w * .3, -geo.h * .3); c.lineTo(-geo.w * .16, geo.h * .25); c.stroke(); c.restore();
  if (cleared) { c.fillStyle = '#e7d3a5'; for (const yy of [-(geo.boltStep||geo.h*.27),0,geo.boltStep||geo.h*.27]) { c.beginPath(); c.arc(0, yy, 10, 0, 7); c.fill(); c.fillStyle = '#314d46'; c.beginPath(); c.arc(0, yy, 5, 0, 7); c.fill(); c.fillStyle = '#e7d3a5'; } }
  c.restore();
}
function screw(c, x, y, color, radius = 18, angle = 0, alpha = 1, glow = false, mark = false) {
  const a = COLORS[color]; c.save(); c.translate(x, y); c.rotate(angle); c.globalAlpha *= alpha;
  if (glow) { c.shadowColor = '#ffe4a1'; c.shadowBlur = 19; c.fillStyle = '#fff1b255'; c.beginPath(); c.arc(0, 0, radius + 6, 0, 7); c.fill(); c.shadowBlur = 0; }
  c.fillStyle = '#162c2d77'; c.beginPath(); c.ellipse(1, 5, radius + 2, radius, 0, 0, 7); c.fill();
  c.fillStyle = '#d8be82'; c.beginPath(); for (let n = 0; n < 6; n++) { const a = n / 6 * Math.PI * 2; const xx = Math.cos(a) * (radius + 2), yy = Math.sin(a) * (radius + 2); if (n) c.lineTo(xx, yy); else c.moveTo(xx, yy); } c.closePath(); c.fill();
  const g = c.createLinearGradient(-radius, -radius, radius, radius); g.addColorStop(0, '#fff1d6'); g.addColorStop(.18, a.color); g.addColorStop(.7, a.color); g.addColorStop(1, a.dark);
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, radius - 1, 0, 7); c.fill(); c.strokeStyle = a.dark; c.lineWidth = 1.4; c.stroke();
  c.strokeStyle = '#f9e6bfaa'; c.lineWidth = 1.3; c.beginPath(); c.arc(0, 0, radius - 4, Math.PI, Math.PI * 1.8); c.stroke();
  c.strokeStyle = a.dark; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(-radius * .38, 0); c.lineTo(radius * .38, 0); c.moveTo(0, -radius * .38); c.lineTo(0, radius * .38); c.stroke();
  c.restore();
  if (mark) { c.save();c.globalAlpha*=alpha;c.fillStyle='#f5e7bc';c.strokeStyle=a.dark;c.lineWidth=1;c.beginPath();c.arc(x+radius+4,y,10,0,7);c.fill();c.stroke();label(c,a.mark,x+radius+4,y+.5,14,'#29493e','center',800);c.restore(); }
}
function toolbox(c, rect, box) {
  const a = COLORS[box.color];
  rr(c, rect.x, rect.y + 4, rect.w, rect.h, 13, '#172b28'); rr(c, rect.x, rect.y, rect.w, rect.h, 13, '#b69b64'); rr(c, rect.x + 4, rect.y + 5, rect.w - 8, rect.h - 10, 10, '#344d42');
  rr(c, rect.x + rect.w * .32, rect.y - 5, rect.w * .36, 9, 4, '#d7bd81');
  label(c, `${a.mark} · ${a.name}`, rect.x + rect.w / 2, rect.y + 20, 13, '#f1dfb8', 'center', 750);
  const spacing = Math.min(38, rect.w / 3.8), y = rect.y + rect.h - 24;
  for (let n = 0; n < 3; n++) { const x = rect.x + rect.w / 2 + (n - 1) * spacing; c.fillStyle = '#192f2c'; c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill(); c.strokeStyle = a.color; c.lineWidth = 2; c.stroke(); if (n < box.count) screw(c, x, y, box.color, 9); }
}
function control(c, name, r, enabled = true, glow = false) { rr(c, r.x, r.y + 3, r.w, r.h, 13, '#142d2d'); rr(c, r.x, r.y, r.w, r.h - 2, 13, enabled ? glow ? '#fff0b4' : '#e5d2a4' : '#5d6f61'); label(c, name, r.x + r.w / 2, r.y + r.h / 2 + 4, 14, enabled ? '#354b40' : '#c9d3c0', 'center', 750); }
kit.draw = (c, { w, h, clock }) => {
  const wide = w > h * 1.25, side = wide ? Math.min(270, w * .31) : 0, compactWide = wide && h < 320;
  const g = c.createRadialGradient(w * .48, h * .3, 10, w * .5, h * .5, Math.max(w, h) * .8); g.addColorStop(0, '#567166'); g.addColorStop(.7, '#2d4942'); g.addColorStop(1, '#1b3433'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#aab89a0d'; c.lineWidth = 1; for (let y = 0; y < h; y += 20) { c.beginPath(); for (let x = 0; x <= w; x += 15) { const yy = y + Math.sin(x * .02 + y) * 2; x ? c.lineTo(x, yy) : c.moveTo(x, yy); } c.stroke(); }
  // A few scattered washers and a quiet sprig make this a bench, not a blank board.
  for (let n = 0; n < 8; n++) { const x = (n * 137 + 17) % Math.max(1, w), y = (n * 97 + 58) % Math.max(1, h - 70); c.strokeStyle = '#d8c38a2b'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 3 + n % 3, 0, 7); c.stroke(); }
  c.save(); c.translate(w - 14, h - 180); c.rotate(-.3); c.strokeStyle = '#a6bd8a44'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 70); c.lineTo(-12, -50); c.stroke(); for (let n = 0; n < 6; n++) { c.save(); c.translate(-n * 2, 45 - n * 15); c.rotate(n % 2 ? -.6 : .7); c.fillStyle = '#86aa7f3b'; c.beginPath(); c.ellipse(n % 2 ? -12 : 12, 0, 15, 5, -.3, 0, 7); c.fill(); c.restore(); } c.restore();
  if(compactWide){label(c,`MECH ${String(level+1).padStart(2,'0')}`,w-side-7,20,12,'#d8d4b2','left',800);label(c,`${state.matched}/${state.total}`,w-18,20,14,'#fff0ce','right',750);}else{label(c, `MECHANISM ${String(level + 1).padStart(2, '0')}`, 18, 28, 14, '#d8d4b2', 'left', 800);label(c, `${state.matched} / ${state.total} sorted`, wide ? w - side - 28 : w - 18, 28, 17, '#fff0ce', 'right', 750);}
  const boxArea = wide ? { x: w - side - 10, y: compactWide?43:60, w: side - 2, h: compactWide?62:77 } : { x: 17, y: 58, w: w - 34, h: 77 };
  layout.boxes = [];
  for (let n = 0; n < 2; n++) {
    const r = { x: boxArea.x + n * (boxArea.w + 8) / 2, y: boxArea.y, w: (boxArea.w - 8) / 2, h: boxArea.h };
    const box = state.boxes[n]; if (box) { toolbox(c, r, box); layout.boxes.push({ ...r, color: box.color }); }
    else { rr(c, r.x, r.y, r.w, r.h, 13, '#243e36', '#6f8b6966'); label(c, 'ALL SORTED', r.x + r.w / 2, r.y + r.h / 2 + 5, 12, '#b7c8a0', 'center', 750); }
  }
  const previewX = wide ? w - side - 6 : 22, previewY = wide ? compactWide?Math.min(237,h-23):250 : 152;
  label(c,'NEXT BOXES',previewX,previewY,11,'#c9d0ae','left',800);
  const previewCount=wide?Math.max(1,Math.min(4,Math.floor((side-100)/27))):4;
  for(let n=0;n<Math.min(previewCount,state.boxQueue.length);n++){const a=COLORS[state.boxQueue[n]],xx=previewX+104+n*27;rr(c,xx-10,previewY-10,21,20,5,a.color);label(c,a.mark,xx,previewY,11,'#304b43','center',800);}
  const board = wide ? { x: 18, y: compactWide?12:59, w: w - side - 49, h: h - (compactWide?88:130) } : { x: 18, y: 175, w: w - 36, h: h - 322 };
  const plateH = clamp(board.h * .9, compactWide?160:176, 272), plateW = clamp(board.w / 3 * .83, 60, 108), centerY = board.y + board.h / 2, boltStep=Math.max(44,plateH*.27);
  layout.bolts = []; layout.plates = [];
  // A leather mat catches the metal and holds the fan of glass leaves.
  rr(c, board.x - 3, board.y - 4, board.w + 6, board.h + 12, 24, '#223d32aa', '#b5a67744');
  c.setLineDash([3, 6]); rr(c, board.x + 5, board.y + 3, board.w - 10, board.h - 2, 19, null, '#d8bb7e33'); c.setLineDash([]);
  const hubX=board.x+board.w/2,hubY=Math.min(centerY+plateH*.39,h-90),stemY=Math.min(board.y+board.h-6,h-70);
  c.save();c.strokeStyle='#b79759';c.lineWidth=5;c.lineCap='round';c.beginPath();c.moveTo(hubX,hubY);c.lineTo(hubX,stemY);
  for(let col=0;col<3;col++){const xx=board.x+board.w*(col+.5)/3;c.moveTo(xx,centerY+plateH*.43);c.quadraticCurveTo(xx,hubY+20,hubX,hubY+16);}c.stroke();
  c.strokeStyle='#f0d28d66';c.lineWidth=1.5;c.beginPath();c.moveTo(hubX-1,hubY);c.lineTo(hubX-1,stemY);c.stroke();
  c.translate(hubX,hubY);c.rotate(clock*.025);c.fillStyle='#b59454';c.beginPath();for(let n=0;n<32;n++){const a=n/32*Math.PI*2,r=n%4<2?24:20;const xx=Math.cos(a)*r,yy=Math.sin(a)*r;n?c.lineTo(xx,yy):c.moveTo(xx,yy);}c.closePath();c.fill();c.strokeStyle='#ebcf8d';c.lineWidth=1;c.stroke();c.fillStyle='#385a4c';c.beginPath();c.arc(0,0,15,0,7);c.fill();c.stroke();
  c.strokeStyle='#bca465';c.lineWidth=4;for(let n=0;n<5;n++){const a=n*Math.PI*2/5;c.beginPath();c.moveTo(Math.cos(a)*5,Math.sin(a)*5);c.lineTo(Math.cos(a)*14,Math.sin(a)*14);c.stroke();}c.fillStyle='#ebd193';c.beginPath();c.arc(0,0,6,0,7);c.fill();c.restore();
  for(const [xx,yy] of [[board.x+13,board.y+13],[board.x+board.w-13,board.y+13],[board.x+13,board.y+board.h-10],[board.x+board.w-13,board.y+board.h-10]]){c.fillStyle='#a88c54';c.beginPath();c.arc(xx,yy,3.5,0,7);c.fill();c.strokeStyle='#e6c98a';c.lineWidth=1;c.beginPath();c.moveTo(xx-1.5,yy);c.lineTo(xx+1.5,yy);c.stroke();}
  for (const p of state.plates.slice().sort((a, b) => b.layer - a.layer)) {
    if (p.removed) continue;
    const isExposed = exposed(state, p), front = state.plates.filter(q => q.column === p.column && !q.removed).sort((a, b) => a.layer - b.layer)[0];
    const behind = p.layer - front.layer;
    const geo = { id: p.id, column: p.column, x: board.x + board.w * ((p.column + .5) / 3) + behind * 4, y: centerY - behind * 12, w: plateW, h: plateH, boltStep, angle: (p.column - 1) * .105 + behind * .04 };
    layout.plates.push(geo); petal(c, geo, isExposed ? 1 : .42);
    for (let n = 0; n < p.bolts.length; n++) {
      const b = p.bolts[n]; if (b.removed) continue;
      const localY = (n - 1) * boltStep, xx = geo.x - Math.sin(geo.angle) * localY, yy = geo.y + Math.cos(geo.angle) * localY;
      if (isExposed) {
        screw(c, xx, yy, b.color, clamp(plateW * .24, 16, 23), .08 * Math.sin(clock + n), 1, b.id === hintId, true);
        layout.bolts.push({ id: b.id, x: xx, y: yy, r: Math.max(22,Math.min(Math.max(23,plateW*.28),boltStep*.48)), badgeX:xx+clamp(plateW*.24,16,23)+4, exposed: true, color: b.color });
      } else { c.fillStyle = '#c6ad7388'; c.beginPath(); c.arc(xx, yy, 12, 0, 7); c.fill(); c.strokeStyle = '#405a4e'; c.lineWidth = 2; c.beginPath(); c.moveTo(xx - 4, yy); c.lineTo(xx + 4, yy); c.stroke(); }
    }
  }
  const tray = wide ? { x: w - side - 10, y: compactWide?Math.min(151,h-94):167, w: side - 2, h: compactWide?50:57 } : { x: 18, y: h - 128, w: w - 36, h: 55 };
  layout.tray = tray;
  label(c, `WAITING TRAY · ${state.buffer.length} / 5`, tray.x + 3, tray.y - 10, 12, state.buffer.length >= 4 ? '#ffc18c' : '#cbd4b4', 'left', 800);
  rr(c, tray.x, tray.y + 3, tray.w, tray.h, 12, '#192d29'); rr(c, tray.x, tray.y, tray.w, tray.h, 12, '#816d48');
  const spacing = Math.min(54, (tray.w - 10) / 5);
  for (let n = 0; n < 5; n++) { const x = tray.x + tray.w / 2 + (n - 2) * spacing, y = tray.y + 25; c.fillStyle = '#293f33'; c.beginPath(); c.arc(x, y, compactWide?13:15, 0, 7); c.fill(); c.strokeStyle = '#b7a173'; c.lineWidth = 1; c.stroke(); if (n < state.buffer.length) {if(compactWide){c.fillStyle=COLORS[state.buffer[n]].color;c.beginPath();c.arc(x,y,12,0,7);c.fill();label(c,COLORS[state.buffer[n]].mark,x,y,14,'#29493e','center',800);}else screw(c, x, y, state.buffer[n], 12, 0, 1, false, true);} }
  const controlsW = wide ? board.w : w - 36, controlsX = wide ? board.x : 18, bw = (controlsW - 18) / 3;
  layout.undo = { x: controlsX, y: h - 58, w: bw, h: 44 }; layout.hint = { x: controlsX + bw + 9, y: h - 58, w: bw, h: 44 }; layout.menu = { x: controlsX + (bw + 9) * 2, y: h - 58, w: bw, h: 44 };
  control(c, 'Undo', layout.undo, !!history.length); control(c, 'Hint', layout.hint, true, !!hintId); control(c, 'Workshop', layout.menu);
  for (const p of petalsFalling) { const t = p.t / .8; petal(c, { ...p, y: p.y + t * t * 260, angle: p.angle + t * .8 }, 1 - t, true); }
  for (const b of boltsFlying) { const t = b.t / .6, eased = 1 - Math.pow(1 - t, 3), x = b.x + (b.tx - b.x) * eased, y = b.y + (b.ty - b.y) * eased - Math.sin(t * Math.PI) * 55; screw(c, x, y, b.color, 13 * (1 - t * .35), t * Math.PI * 3, 1 - t * .3); }
  particles.draw(c);
};
window.__game = { get state() { return copy(state); }, get hitboxes() { return copy(layout); }, get solution() { return solution(state); }, get selectedLevel() { return level; }, get saved() { return copy(saved); }, get kit() { return { mode: kit.mode, width: kit.width, height: kit.height, soundState: kit.audio.context?.state }; } };
