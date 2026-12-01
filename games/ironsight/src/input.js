// Choose controls from the current pointer, not the phone's primary-pointer query.
// A coarse-pointer Android device can still have a physical mouse attached.
export class Input {
  constructor(canvas, { touch = false, eventTarget = globalThis, documentTarget = globalThis.document } = {}) {
    this.canvas = canvas;
    this.document = documentTarget;
    this.mode = touch ? 'touch' : 'mouse';
    this.keys = new Set(); this.down = new Set();
    this.mouse = { dx: 0, dy: 0, l: false, r: false, lp: false, rp: false, wheel: 0 };
    this.touchX = this.touchY = 0;
    this.locked = false; this.pendingLock = false; this.wantsLock = false;
    this.lockError = null; this.requestToken = 0;

    eventTarget.addEventListener('pointerdown', e => {
      if (e.isTrusted === false) return;
      if (e.pointerType === 'touch' || e.pointerType === 'pen') this.setMode('touch', e);
      else if (e.pointerType === 'mouse' && !e.sourceCapabilities?.firesTouchEvents) {
        this.setMode('mouse', e);
        this.onMouseGesture?.(e);
      }
    }, true);
    eventTarget.addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys.add(e.code); this.down.add(e.code);
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
    });
    eventTarget.addEventListener('keyup', e => this.keys.delete(e.code));
    eventTarget.addEventListener('mousedown', e => {
      if (!this.acceptMouseInput(e)) return;
      if (e.button === 0) { this.mouse.l = true; this.mouse.lp = true; }
      if (e.button === 2) { this.mouse.r = true; this.mouse.rp = true; }
    });
    eventTarget.addEventListener('mouseup', e => {
      if (e.button === 0) this.mouse.l = false;
      if (e.button === 2) this.mouse.r = false;
    });
    eventTarget.addEventListener('mousemove', e => {
      if (!this.acceptMouseInput(e)) return;
      this.mouse.dx += e.movementX; this.mouse.dy += e.movementY;
    });
    eventTarget.addEventListener('wheel', e => {
      if (this.acceptMouseInput(e)) this.mouse.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    eventTarget.addEventListener('contextmenu', e => e.preventDefault());
    eventTarget.addEventListener('blur', () => this.clearHeld());
    documentTarget.addEventListener('visibilitychange', () => { if (documentTarget.hidden) this.clearHeld(); });
    documentTarget.addEventListener('pointerlockchange', () => {
      this.pendingLock = false; this.requestToken++;
      const locked = documentTarget.pointerLockElement === canvas;
      // A pending request may finish after the player has paused or touched the screen.
      if (locked && (!this.wantsLock || this.mode === 'touch')) { this.unlock(); return; }
      const wasLocked = this.locked;
      this.locked = locked;
      if (locked) this.lockError = null;
      else {
        this.clearHeld();
        if (wasLocked) this.onUnlock?.();
      }
    });
    documentTarget.addEventListener('pointerlockerror', () => {
      this.pendingLock = false; this.requestToken++;
      this.lockError = new Error('Mouse capture was refused. Click the game to try again.');
    });
  }
  setMode(mode, event) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.clearHeld();
    if (mode === 'touch') this.unlock();
    this.onModeChange?.(mode, event);
  }
  lock() {
    if (this.mode !== 'mouse' || this.locked || this.pendingLock) return;
    if (typeof this.canvas.requestPointerLock !== 'function') {
      this.lockError = new Error('This browser does not support mouse capture.');
      return;
    }
    this.wantsLock = true; this.pendingLock = true; this.lockError = null;
    const token = ++this.requestToken;
    const failed = error => {
      if (token !== this.requestToken) return;
      this.pendingLock = false;
      this.lockError = error;
    };
    try {
      // Standard capture works without platform-specific raw-movement support.
      // Call synchronously in the gesture; both Promise and legacy void APIs work.
      const result = this.canvas.requestPointerLock();
      if (result && typeof result.then === 'function') return Promise.resolve(result).then(() => {
        if (token === this.requestToken) this.pendingLock = false;
      }, failed);
    } catch (error) { failed(error); }
  }
  unlock() {
    this.wantsLock = false; this.pendingLock = false; this.requestToken++;
    // Native release is asynchronous; stop game input before its change event.
    this.clearHeld();
    try { if (this.document.pointerLockElement === this.canvas) this.document.exitPointerLock?.(); }
    catch (error) { this.lockError = error; }
  }
  acceptMouseInput(event) {
    return this.mode === 'mouse' && this.wantsLock && this.locked && !event.sourceCapabilities?.firesTouchEvents;
  }
  clearHeld() {
    this.keys.clear(); this.down.clear(); this.touchX = this.touchY = 0;
    this.mouse.dx = this.mouse.dy = this.mouse.wheel = 0;
    this.mouse.l = this.mouse.r = this.mouse.lp = this.mouse.rp = false;
  }
  pressed(code) { return this.down.has(code); }
  endFrame() {
    this.down.clear(); this.mouse.dx = this.mouse.dy = this.mouse.wheel = 0;
    this.mouse.lp = this.mouse.rp = false;
  }
}
