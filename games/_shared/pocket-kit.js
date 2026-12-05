import { MUSIC_PREF, musicOn } from './game-scores.js';
import { pocketSaveKey, migratePocketSaves, readPocketSave, writePocketSave, recordPocketBest, readPocketSound, writePocketSound, POCKET_SOUND_KEY } from './pocket-save.js';

// Keep the new canvas games playable on mobile browsers predating roundRect.
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, radius = 0) {
    const values = Array.isArray(radius) ? radius : [radius];
    let corners = values.length === 1 ? Array(4).fill(values[0]) : values.length === 2 ? [values[0], values[1], values[0], values[1]] : values.length === 3 ? [values[0], values[1], values[2], values[1]] : values.slice(0, 4);
    corners = corners.map(v => Math.max(0, Number(v) || 0));
    if (w < 0) { x += w; w = -w; corners = [corners[1], corners[0], corners[3], corners[2]]; }
    if (h < 0) { y += h; h = -h; corners = [corners[3], corners[2], corners[1], corners[0]]; }
    const ratio = Math.min(1, w / Math.max(1, corners[0] + corners[1]), w / Math.max(1, corners[2] + corners[3]), h / Math.max(1, corners[0] + corners[3]), h / Math.max(1, corners[1] + corners[2]));
    const [a, b, c, d] = corners.map(v => v * ratio);
    this.moveTo(x + a, y); this.lineTo(x + w - b, y); this.quadraticCurveTo(x + w, y, x + w, y + b); this.lineTo(x + w, y + h - c); this.quadraticCurveTo(x + w, y + h, x + w - c, y + h); this.lineTo(x + d, y + h); this.quadraticCurveTo(x, y + h, x, y + h - d); this.lineTo(x, y + a); this.quadraticCurveTo(x, y, x + a, y); this.closePath(); return this;
  };
}
const pocketStorage = () => { try { return window.localStorage; } catch { return null; } };

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const hit = (p, r) => p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;
export function seedRandom(seed = 1) { let n = seed >>> 0 || 1; return () => { n ^= n << 13; n ^= n >>> 17; n ^= n << 5; return (n >>> 0) / 4294967296; }; }
export function roundRect(ctx, x, y, w, h, radius = 12, fill, stroke) {
  if (w <= 0 || h <= 0) return;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(radius, w / 2, h / 2));
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}
export function text(ctx, value, x, y, size = 16, color = '#f7f1dc', align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px Arial,sans-serif`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(String(value), x, y);
}
export function button(ctx, label, r, { fill = '#24454c', color = '#f7f1dc', disabled = false, selected = false } = {}) {
  ctx.save(); ctx.globalAlpha = disabled ? .42 : 1;
  roundRect(ctx, r.x, r.y + 3, r.w, r.h, 12, '#0004');
  roundRect(ctx, r.x, r.y, r.w, r.h, 12, fill, selected ? '#fff' : '#ffffff2a');
  text(ctx, label, r.x + r.w / 2, r.y + r.h / 2, Math.min(15, r.w / Math.max(5, String(label).length) * 1.6), color, 'center', 700); ctx.restore();
}
export class Particles {
  constructor() { this.items = []; }
  emit(x, y, colors = ['#f5d589'], count = 12, speed = 100) {
    if (!Array.isArray(colors)) colors = [colors];
    for (let i = 0; i < count; i++) { const a = Math.random() * Math.PI * 2, v = speed * (.3 + Math.random() * .8); this.items.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .5 + Math.random() * .4, max: .9, size: 2 + Math.random() * 3, color: colors[i % colors.length] }); }
    this.items = this.items.slice(-220);
  }
  update(dt) { this.items = this.items.filter(p => { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 80 * dt; p.vx *= Math.exp(-dt * 2); return p.life > 0; }); }
  draw(ctx) { ctx.save(); for (const p of this.items) { ctx.globalAlpha = clamp(p.life / .4, 0, 1); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); } ctx.restore(); }
}

const SCORES = {
  'portside-queue': { bpm: 96, base: 50, roots: [0, 5, 2, 7], motif: [12, 16, 19, null, 21, 19, 16, 14, 12, null, 7, 9, 12, 16, 14, null], type: 'triangle', swing: .035 },
  'brass-bloom': { bpm: 104, base: 45, roots: [0, 5, 3, 7], motif: [12, null, 15, 19, 22, null, 19, 15, 12, 10, 7, null, 15, 19, 17, null], type: 'triangle', swing: 0 },
  'moonlit-tiles': { bpm: 72, base: 50, roots: [0, 7, 5, 2], motif: [24, null, 19, null, 16, 19, null, null, 21, null, 19, 16, 14, null, 12, null], type: 'sine', swing: 0 },
  'parcel-petal': { bpm: 88, base: 48, roots: [0, 9, 5, 7], motif: [12, 16, null, 19, 16, 14, 12, null, 9, 12, 16, null, 14, 12, 7, null], type: 'triangle', swing: .045 },
  mossfire: { bpm: 110, base: 50, roots: [0, 3, 5, 7], motif: [12, null, 15, 17, 19, 17, null, 15, 12, 10, 12, null, 19, 22, 19, 17], type: 'triangle', swing: 0 },
};

class PocketAudio {
  constructor(id, music) {
    this.id = id; this.musicEnabled = music && musicOn(); this.enabled = readPocketSound(pocketStorage()); this.voices = new Set(); this.playing = false; this.voicesCreated = 0;
  }
  get context() { return this._context; }
  now() { return this._context?.currentTime || 0; }
  selectPlaybackRoute() {
    if (!this.enabled || !this.playing || document.hidden) return;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios) return;
    clearTimeout(this.routeStopTimer);
    try {
      if (navigator.audioSession) {
        navigator.audioSession.type = 'playback';
        if (navigator.audioSession.type === 'playback') { this.legacyAudio?.pause(); return; }
      }
    } catch { /* Older WebKit uses the already-owned quiet media carrier below. */ }
    try {
      this.legacyAudio ??= new window.Audio(new URL('./pocket-ios-route.wav', import.meta.url).href);
      this.legacyAudio.loop = true;
      if (this.legacyAudio.paused && !this.legacyPlay) {
        const attempt = Promise.resolve(this.legacyAudio.play()); this.legacyPlay = attempt;
        attempt.then(() => { if (this.legacyPlay === attempt) this.legacyPlay = null; }, () => { if (this.legacyPlay === attempt) this.legacyPlay = null; });
      }
    } catch { /* The usual Web Audio route remains available. */ }
  }
  pausePlaybackRoute(immediate = false) {
    clearTimeout(this.routeStopTimer);
    const stop = () => { this.legacyPlay = null; this.legacyAudio?.pause(); };
    if (immediate) stop(); else this.routeStopTimer = setTimeout(stop, 800);
  }
  unlock() {
    try {
      this.selectPlaybackRoute();
      if (!this._context || this._context.state === 'closed') {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return Promise.resolve(false);
        this.hadRunning = false;
        const c = this._context = new Audio(); this.master = c.createGain(); this.master.gain.value = this.enabled ? .66 : 0;
        this.limiter = c.createDynamicsCompressor(); this.limiter.threshold.value = -12; this.limiter.knee.value = 12; this.limiter.ratio.value = 8; this.limiter.attack.value = .003; this.limiter.release.value = .16;
        this.analyser = c.createAnalyser(); this.analyser.fftSize = 256;
        this.limiter.connect(this.master); this.master.connect(this.analyser); this.analyser.connect(c.destination);
        c.addEventListener('statechange', () => {
          if (c !== this._context) return;
          if (c.state === 'running') { this.hadRunning = true; if (this.playing) this.startMusic(); }
          else if (this.playing && this.hadRunning) this.onInterrupt?.();
        });
        const primer = c.createBufferSource(); primer.buffer = c.createBuffer(1, 1, c.sampleRate); primer.connect(this.master); primer.onended = () => primer.disconnect(); primer.start();
      }
      const promise = this._context.state === 'running' ? Promise.resolve() : this._context.resume();
      return promise.then(() => { if (this._context.state === 'running') this.hadRunning = true; if (this.playing) this.startMusic(); return this._context.state === 'running'; }).catch(() => false);
    } catch { return Promise.resolve(false); }
  }
  setEnabled(value, persist = true) {
    this.enabled = Boolean(value);
    if (persist) writePocketSound(pocketStorage(), this.enabled);
    if (this.master) this.master.gain.setTargetAtTime(this.enabled ? .66 : 0, this.now(), .015);
    if (this.enabled) this.unlock(); else this.pausePlaybackRoute(true);
  }
  tone(freq, duration = .15, options = {}) {
    const c = this._context;
    if (!c || c.state !== 'running') return null;
    const when = Math.max(c.currentTime, options.when ?? c.currentTime), length = clamp(duration, .025, 8);
    const osc = c.createOscillator(), gain = c.createGain(); osc.type = options.type || 'sine'; osc.frequency.value = clamp(freq, 25, 12000);
    const volume = clamp(options.volume ?? .075, 0, .3);
    gain.gain.setValueAtTime(0, when); gain.gain.linearRampToValueAtTime(volume, when + .009); gain.gain.exponentialRampToValueAtTime(.0001, when + length);
    osc.connect(gain); gain.connect(this.limiter);
    const voice = { oscillator: osc, gain, music: Boolean(options.music), stop: () => { try { osc.stop(); } catch {} this.voices.delete(voice); } };
    this.voices.add(voice); this.voicesCreated++; this.lastSoundAt = c.currentTime;
    osc.onended = () => { this.voices.delete(voice); osc.disconnect(); gain.disconnect(); };
    osc.start(when); osc.stop(when + length + .02);
    if (this.voices.size > 160) this.voices.values().next().value.stop();
    return voice;
  }
  note(midi, duration = .15, options = {}) { return this.tone(440 * 2 ** ((midi - 69) / 12), duration, options); }
  stopVoices() { for (const voice of [...this.voices]) voice.stop(); }
  sfx(name, pitch = 1) {
    const sounds = { tap: [65, .065, 'triangle', .08], match: [77, .22, 'sine', .12], coin: [84, .15, 'sine', .09], error: [43, .14, 'triangle', .1], damage: [36, .2, 'sawtooth', .055], whoosh: [57, .09, 'triangle', .055], shoot: [73, .055, 'triangle', .055] };
    if (name === 'success') { [72, 76, 79, 84].forEach((n, i) => this.note(n, .35, { volume: .1, when: this.now() + i * .09 })); return; }
    const [n, d, type, volume] = sounds[name] || sounds.tap;
    this.tone(440 * 2 ** ((n - 69) / 12) * pitch, d, { type, volume });
    if (name === 'match') this.note(n + 7, .28, { volume: .07, when: this.now() + .055 });
  }
  setPlaying(value) { this.playing = value; if (value) { this.unlock(); this.startMusic(); } else { clearInterval(this.musicTimer); this.musicTimer = null; this.stopVoices(); this.pausePlaybackRoute(); } }
  startMusic() {
    if (this.musicTimer || !this.playing || !this.musicEnabled || !SCORES[this.id] || this._context?.state !== 'running') return;
    const s = SCORES[this.id], step = 30 / s.bpm; this.musicIndex = 0; this.nextMusic = this.now() + .04;
    const schedule = () => {
      while (this.nextMusic < this.now() + .18) {
        const i = this.musicIndex++, bar = Math.floor(i / 8), root = s.roots[Math.floor(bar / 2) % 4], phase = Math.floor(bar / 8) % 4;
        const at = this.nextMusic + (i % 2 ? s.swing : 0), degree = s.motif[i % s.motif.length];
        if (degree !== null && (phase !== 2 || i % 2 === 0)) this.note(s.base + root + degree + (phase === 3 && i % 8 < 2 ? 12 : 0), this.id === 'moonlit-tiles' ? .8 : .32, { type: s.type, volume: .035, when: at, music: true });
        if (i % 4 === 0) this.note(s.base + root - 12, .5, { type: 'sine', volume: .047, when: at, music: true });
        if (i % 8 === 0) { this.note(s.base + root + 4, 1.1, { volume: .018, when: at, music: true }); this.note(s.base + root + 7, 1.1, { volume: .018, when: at, music: true }); }
        if (this.id !== 'moonlit-tiles' && i % 4 === 2) this.tone(1150, .035, { type: 'triangle', volume: .009, when: at, music: true });
        this.nextMusic += step;
      }
    };
    schedule(); this.musicTimer = setInterval(schedule, 65);
  }
  setMusic(value) {
    this.musicEnabled = Boolean(value);
    clearInterval(this.musicTimer); this.musicTimer = null;
    if (!value) { for (const voice of [...this.voices]) if (voice.music) voice.stop(); } else if (this.playing) this.startMusic();
  }
}

const ICONS = {
  pause: '<path d="M8 5v14M16 5v14"/>',
  sound: '<path d="M11 5 6 9H3v6h3l5 4zM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/>',
  muted: '<path d="M11 5 6 9H3v6h3l5 4zM16 9l6 6M22 9l-6 6"/>',
  expand: '<path d="M9 3H3v6M15 3h6v6M21 15v6h-6M3 15v6h6"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

export class PocketGame {
  constructor(config) {
    migratePocketSaves(pocketStorage());
    this.config = config; this.id = config.id; this.mode = 'menu'; this.time = 0; this.clock = 0; this.width = 1; this.height = 1; this.pointerIds = new Set(); this.audio = new PocketAudio(config.id, config.music !== false); this.audio.onInterrupt = () => this.pause();
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.querySelector('[data-pocket-style]')) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = new URL('./pocket-kit.css?v=20261204', import.meta.url).href; link.dataset.pocketStyle = ''; document.head.append(link); }
    this.shell = document.createElement('main'); this.shell.className = 'pocket-shell' + (this.reducedMotion ? ' pocket-reduced' : ''); this.shell.style.setProperty('--accent', config.accent || '#b1e2b2'); this.shell.style.setProperty('--back', config.background || '#14252b');
    this.shell.innerHTML = '<header class="pocket-toolbar"><a class="pocket-brand" href="/" target="_top">PLAYPILE</a><span class="pocket-title"></span><button type="button" data-pocket-pause aria-label="Pause game">' + icon('pause') + '</button><button type="button" data-pocket-sound></button><button type="button" data-pocket-fullscreen aria-label="Enter full screen">' + icon('expand') + '</button></header><div class="pocket-stage"><canvas class="pocket-canvas" tabindex="0" role="img"></canvas><div class="pocket-overlay"><section class="pocket-panel" aria-label="Game menu"><p class="pocket-eyebrow">PLAYPILE POCKET ORIGINAL</p><h1></h1><p class="pocket-subtitle"></p><p class="pocket-instructions"></p><div class="pocket-score" hidden></div><div class="pocket-menu-content"></div><div class="pocket-actions"></div><p class="pocket-note">Progress saves on this device. No account needed.</p></section></div><div class="pocket-toast" role="status" hidden></div></div>';
    document.body.append(this.shell); this.stage = this.shell.querySelector('.pocket-stage'); this.canvas = this.shell.querySelector('canvas'); this.ctx = this.canvas.getContext('2d', { alpha: false }); this.menuContent = this.shell.querySelector('.pocket-menu-content'); this.overlay = this.shell.querySelector('.pocket-overlay'); this.actions = this.shell.querySelector('.pocket-actions');
    this.shell.querySelector('.pocket-title').textContent = config.title; this.canvas.setAttribute('aria-label', `${config.title}. ${config.instructions || ''}`);
    this.renderOverlay('menu');
    this.shell.querySelector('[data-pocket-pause]').onclick = () => { if (this.mode === 'playing') this.pause(); else if (this.mode === 'paused') this.resume(); else this.showMenu(); };
    this.soundButton = this.shell.querySelector('[data-pocket-sound]'); this.updateSoundButton(); this.soundButton.onclick = () => { this.audio.unlock(); this.audio.setEnabled(!this.audio.enabled); this.updateSoundButton(); };
    this.shell.querySelector('[data-pocket-fullscreen]').onclick = () => { this.audio.unlock(); this.toggleFullscreen(); };
    try { this.observeFullscreenDocument(window.frameElement ? window.parent.document : document); } catch { this.observeFullscreenDocument(document); }
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) this.canvas.addEventListener(type, e => {
      if (type === 'pointerdown') { e.preventDefault(); this.audio.unlock(); this.canvas.focus({ preventScroll: true }); try { this.canvas.setPointerCapture(e.pointerId); } catch {} this.pointerIds.add(e.pointerId); }
      const r = this.canvas.getBoundingClientRect(), p = { x: (e.clientX - r.left) * this.width / r.width, y: (e.clientY - r.top) * this.height / r.height, id: e.pointerId, pointerType: e.pointerType };
      if (this.mode === 'playing') this.pointer?.(type.slice(7).replace('down', 'down').replace('move', 'move'), p, e);
      if (type === 'pointerup' || type === 'pointercancel') { this.pointerIds.delete(e.pointerId); try { this.canvas.releasePointerCapture(e.pointerId); } catch {} }
    });
    this.canvas.addEventListener('lostpointercapture', e => { if (this.pointerIds.delete(e.pointerId)) this.pointer?.('cancel', { x: -1, y: -1, id: e.pointerId, pointerType: e.pointerType }, e); });
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.keyDown = e => { if (e.repeat && ['Escape', 'KeyP', 'KeyM'].includes(e.code)) return; if (e.code === 'KeyM') { this.audio.setEnabled(!this.audio.enabled); this.updateSoundButton(); return; } if (e.code === 'Escape' && this.fallbackTarget) { this.exitExpanded(); return; } if (['Escape', 'KeyP'].includes(e.code)) { if (this.mode === 'playing') this.pause(); else if (this.mode === 'paused') this.resume(); return; } if (this.mode === 'playing') this.key?.('down', e); };
    window.addEventListener('keydown', this.keyDown); window.addEventListener('keyup', e => { if (this.mode === 'playing') this.key?.('up', e); });
    window.addEventListener('blur', () => { if (this.mode === 'playing') this.pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.mode === 'playing') this.pause(); this.audio.pausePlaybackRoute(true); } });
    window.addEventListener('pagehide', () => { this.exitExpanded(); this.clearFullscreenObservers(); this.unwatchAccount(); if (this.mode === 'playing') this.pause(); else this.audio.setPlaying(false); this.audio.pausePlaybackRoute(true); });
    window.addEventListener('pageshow', () => { try { this.observeFullscreenDocument(window.frameElement ? window.parent.document : document); } catch { this.observeFullscreenDocument(document); } this.watchAccount(); });
    window.addEventListener('storage', e => { if (e.key === MUSIC_PREF) this.audio.setMusic(config.music !== false && musicOn()); if (e.key === POCKET_SOUND_KEY || e.key === null) { this.audio.setEnabled(readPocketSound(pocketStorage()), false); this.updateSoundButton(); } });
    window.__playpileMusic = { title: `${config.title} — original score`, wake: () => this.audio.unlock(), setEnabled: value => this.audio.setMusic(config.music !== false && value) };
    this.resizeObserver = new ResizeObserver(() => this.resize()); this.resizeObserver.observe(this.stage); this.resize();
    let last = performance.now(); const frame = now => { const dt = clamp((now - last) / 1000, 0, .05); last = now; this.clock += dt; if (this.mode === 'playing') { this.time += dt; this.update?.(dt); } const c = this.ctx; c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.fillStyle = config.background || '#14252b'; c.fillRect(0, 0, this.width, this.height); c.save(); this.draw?.(c, { w: this.width, h: this.height, time: this.time, clock: this.clock }); c.restore(); this.raf = requestAnimationFrame(frame); }; this.raf = requestAnimationFrame(frame);
    window.__pocketKit = this;
    this.watchAccount();
    if (window.self === window.top && /^(www\.)?playpile\.net$/.test(location.hostname)) import('/site/analytics.js').catch(() => {});
  }
  resize() { const r = this.stage.getBoundingClientRect(); this.width = Math.max(1, Math.floor(r.width)); this.height = Math.max(1, Math.floor(r.height - (parseFloat(getComputedStyle(this.stage).paddingBottom) || 0))); this.dpr = Math.min(window.devicePixelRatio || 1, 2); this.canvas.width = Math.round(this.width * this.dpr); this.canvas.height = Math.round(this.height * this.dpr); if (this.mode === 'playing' && this.ensurePlayableArea()) return; this.onResize?.(); }
  updateSoundButton() { this.soundButton.innerHTML = icon(this.audio.enabled ? 'sound' : 'muted'); this.soundButton.setAttribute('aria-label', this.audio.enabled ? 'Mute all sound' : 'Enable sound'); this.soundButton.setAttribute('aria-pressed', String(!this.audio.enabled)); }
  clearPointers() { for (const id of this.pointerIds) { this.pointer?.('cancel', { x: -1, y: -1, id, pointerType: 'touch' }, null); try { this.canvas.releasePointerCapture(id); } catch {} } this.pointerIds.clear(); }
  start() { this.clearPointers(); this.audio.unlock(); this.mode = 'playing'; this.time = 0; this.overlay.hidden = true; this.ensurePlayableArea(true); this.onStart?.(); this.audio.setPlaying(true); this.canvas.focus({ preventScroll: true }); }
  retry() { this.clearPointers(); this.audio.stopVoices(); this.audio.unlock(); this.mode = 'playing'; this.time = 0; this.overlay.hidden = true; this.ensurePlayableArea(true); (this.onRetry || this.onStart)?.(); this.audio.setPlaying(true); this.canvas.focus({ preventScroll: true }); }
  next() { this.clearPointers(); this.audio.unlock(); this.mode = 'playing'; this.time = 0; this.overlay.hidden = true; this.ensurePlayableArea(true); this.onNext?.(); this.audio.setPlaying(true); this.canvas.focus({ preventScroll: true }); }
  pause() { if (this.mode !== 'playing') return; this.clearPointers(); this.mode = 'paused'; this.onPause?.(); this.audio.setPlaying(false); this.renderOverlay('paused'); }
  resume() { if (this.mode !== 'paused') return; this.audio.unlock(); this.mode = 'playing'; this.overlay.hidden = true; this.ensurePlayableArea(true); this.onResume?.(); this.audio.setPlaying(true); this.canvas.focus({ preventScroll: true }); }
  showMenu() { this.clearPointers(); this.mode = 'menu'; this.audio.setPlaying(false); this.onMenu?.(); this.renderOverlay('menu'); }
  finish(result = {}) { if (this.mode !== 'playing') return; if (!this.canWriteCurrentSave()) { this.reloadForAccount(); return; } this.clearPointers(); recordPocketBest(pocketStorage(), this.id, result.bestScore ?? result.score); this.result = result; this.mode = 'result'; this.audio.setPlaying(false); this.renderOverlay('result'); if (result.won) this.audio.sfx('success'); else this.audio.sfx('error'); }
  renderOverlay(mode) {
    const c = this.config, result = this.result || {}, panel = this.shell.querySelector('.pocket-panel'); this.overlay.hidden = false; panel.dataset.mode = mode; panel.scrollTop = 0;
    panel.querySelector('h1').textContent = mode === 'paused' ? 'Take a breather' : mode === 'result' ? result.title || (result.won ? 'Lovely work!' : 'One more go?') : c.title;
    panel.querySelector('.pocket-subtitle').textContent = mode === 'paused' ? 'Your game is right where you left it' : mode === 'result' ? result.body || '' : c.subtitle || '';
    const instructions = panel.querySelector('.pocket-instructions'); instructions.textContent = mode === 'menu' ? c.instructions || '' : ''; instructions.hidden = mode !== 'menu';
    this.menuContent.hidden = mode !== 'menu'; const score = panel.querySelector('.pocket-score'); score.hidden = mode !== 'result' || result.score === undefined; score.textContent = result.score === undefined ? '' : String(result.score);
    this.actions.replaceChildren(); const add = (label, action, primary = false) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (primary) b.className = 'pocket-primary'; b.onclick = action; this.actions.append(b); };
    if (mode === 'menu') add(c.startLabel || 'Let’s play', () => this.start(), true);
    if (mode === 'paused') { add('Keep playing', () => this.resume(), true); add('Restart', () => this.retry()); add('Game menu', () => this.showMenu()); }
    if (mode === 'result') { if (result.won && typeof this.onNext === 'function' && result.nextLabel !== null) add(result.nextLabel || 'Next level', () => this.next(), true); add(result.retryLabel || 'Play again', () => this.retry(), !result.won || result.nextLabel === null); add('Game menu', () => this.showMenu()); }
  }
  toast(message) { const el = this.shell.querySelector('.pocket-toast'); el.textContent = message; el.hidden = false; clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => { el.hidden = true; }, 2600); }
  rawSave() { try { return pocketStorage()?.getItem(pocketSaveKey(this.id)) ?? null; } catch { return null; } }
  readSave(fallback = {}) { const value = readPocketSave(pocketStorage(), this.id, fallback); this.accountSave = this.rawSave(); return value; }
  writeSave(data) { if (!this.canWriteCurrentSave()) { this.reloadForAccount(); return false; } const saved = writePocketSave(pocketStorage(), this.id, data); if (saved) this.accountSave = this.rawSave(); else if (!this.warnedSave) { this.warnedSave = true; this.toast('Saving is unavailable in this browser session'); } return saved; }
  accountState() {
    const host = window.parent !== window ? window.parent : window, who = host.__playpileAccount?.who?.();
    const identity = who?.mode === 'cloud' ? ['cloud', who.email] : who?.mode === 'local' ? ['local', who.name] : ['guest'];
    return { host, identity: JSON.stringify(identity), save: this.rawSave() };
  }
  watchAccount() {
    try {
      const current = this.accountState();
      if (this.accountIdentity !== undefined && (this.accountIdentity !== current.identity || this.accountSave !== current.save)) { this.reloadForAccount(); return; }
      this.accountIdentity = current.identity; this.accountSave = current.save;
      if (this.accountHost === current.host && this.accountListener) return;
      this.unwatchAccount(); this.accountHost = current.host;
      this.accountListener = () => { const next = this.accountState(); if (next.identity !== this.accountIdentity || next.save !== this.accountSave) this.reloadForAccount(); };
      this.accountHost.addEventListener('pp-account', this.accountListener);
    } catch { /* A cross-origin embed has no access to PlayPile profiles. */ }
  }
  canWriteCurrentSave() { if (this.accountReloading) return false; if (this.accountIdentity === undefined) return true; try { const next = this.accountState(); return next.identity === this.accountIdentity && next.save === this.accountSave; } catch { return true; } }
  reloadForAccount() { if (this.accountReloading) return; this.accountReloading = true; this.pause(); this.unwatchAccount(); location.reload(); }
  unwatchAccount() { try { this.accountHost?.removeEventListener('pp-account', this.accountListener); } catch {} this.accountHost = null; this.accountListener = null; }
  observeFullscreenDocument(doc) {
    if (!this.fullscreenDocs) this.fullscreenDocs = new Map();
    const update = () => this.shell.querySelector('[data-pocket-fullscreen]').setAttribute('aria-label', doc.fullscreenElement ? 'Exit full screen' : 'Enter full screen');
    update(); if (this.fullscreenDocs.has(doc)) return;
    this.fullscreenDocs.set(doc, update); doc.addEventListener('fullscreenchange', update);
  }
  clearFullscreenObservers() { if (!this.fullscreenDocs) return; for (const [doc, update] of this.fullscreenDocs) doc.removeEventListener('fullscreenchange', update); this.fullscreenDocs.clear(); }
  playAreaTooSmall() {
    const r = this.stage.getBoundingClientRect(), height = r.height - (parseFloat(getComputedStyle(this.stage).paddingBottom) || 0);
    // Portrait puzzle boards need five usable touch rows; the normal 338x502
    // cabinet stays inline. Short landscape cabinets need their own viewport.
    return r.width < 300 || height < (r.width <= height * 1.25 ? 500 : 300);
  }
  ensurePlayableArea(userRequested = false) {
    if (userRequested) this.nativeFullscreenSeen = false;
    if (this.mode !== 'playing' || this.fallbackTarget) return false;
    let doc, target;
    try { const frame = window.frameElement; if (!frame) return false; doc = window.parent.document; target = frame.closest('.stage') || frame.parentElement; } catch { return false; }
    if (!target || doc.fullscreenElement || target.classList.contains('mfull')) { if (doc?.fullscreenElement) this.nativeFullscreenSeen = true; return false; }
    if (this.nativeFullscreenSeen) { this.nativeFullscreenSeen = false; if (this.playAreaTooSmall()) { this.pause(); return false; } }
    if (!this.playAreaTooSmall()) return false;
    this.expandCss(doc, target, true); return true;
  }
  expandCss(doc, target, automatic = false) {
    this.clearPointers(); this.fallbackTarget = target; this.fallbackOverflow = doc.body.style.overflow; this.fallbackBody = doc.body; this.autoExpanded = automatic;
    if (doc !== document) {
      let style = doc.querySelector('[data-pocket-expand-style]');
      if (!style) { style = doc.createElement('style'); style.dataset.pocketExpandStyle = ''; doc.head.append(style); }
      // Scope the temporary layout to this stage. Its normal cabinet is a grid
      // with a second tools row, so a fixed outer box alone is not sufficient.
      style.textContent = '.pocket-fallback-expanded{position:fixed!important;inset:0!important;display:block!important;width:100vw!important;height:100vh!important;height:100dvh!important;min-height:0!important;max-width:none!important;max-height:none!important;aspect-ratio:auto!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;overflow:hidden!important;z-index:2147483600!important;background:#14252b!important}.pocket-fallback-expanded>.stage-controls{display:none!important}.pocket-fallback-expanded>iframe{display:block!important;width:100%!important;height:100%!important;min-height:0!important;max-height:none!important;border:0!important}';
    }
    doc.body.style.overflow = 'hidden'; target.classList.add('pocket-fallback-expanded'); target.getBoundingClientRect(); this.resize();
    this.shell.querySelector('[data-pocket-fullscreen]').setAttribute('aria-label', 'Exit expanded view');
  }
  async toggleFullscreen() {
    if (this.fallbackTarget) { this.exitExpanded(); return; }
    let doc = document, target = this.shell;
    try { if (window.frameElement) { doc = window.parent.document; target = window.frameElement.closest('.stage') || window.frameElement.parentElement; } } catch {}
    this.observeFullscreenDocument(doc);
    try { if (doc.fullscreenElement) { this.nativeFullscreenSeen = true; await doc.exitFullscreen(); return; } if (target.requestFullscreen) { await target.requestFullscreen(); this.nativeFullscreenSeen = true; return; } } catch {}
    this.expandCss(doc, target);
  }
  exitExpanded() { if (!this.fallbackTarget) return; if (this.mode === 'playing') this.pause(); this.fallbackTarget.classList.remove('pocket-fallback-expanded'); if (this.fallbackBody) this.fallbackBody.style.overflow = this.fallbackOverflow; this.fallbackTarget = null; this.fallbackBody = null; this.fallbackOverflow = undefined; this.autoExpanded = false; this.shell.querySelector('[data-pocket-fullscreen]').setAttribute('aria-label', 'Enter full screen'); }
}
