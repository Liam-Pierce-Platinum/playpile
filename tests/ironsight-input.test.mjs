import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../games/ironsight/src/input.js';

class Events {
  listeners = new Map();
  addEventListener(type, handler, options) {
    const list = this.listeners.get(type) || [];
    list.push({ handler, capture: options === true || options?.capture });
    this.listeners.set(type, list);
  }
  emit(type, values = {}) {
    const event = { type, isTrusted: true, preventDefault() { this.defaultPrevented = true; }, ...values };
    for (const { handler } of [...(this.listeners.get(type) || [])].sort((a, b) => Number(b.capture) - Number(a.capture))) handler(event);
    return event;
  }
}
function setup(touch = false, request) {
  const events = new Events(), document = new Events(), calls = [];
  document.pointerLockElement = null;
  const canvas = {};
  document.exitPointerLock = () => {
    document.exits = (document.exits || 0) + 1;
    document.pointerLockElement = null;
    document.emit('pointerlockchange');
  };
  canvas.requestPointerLock = (...args) => {
    calls.push(args);
    if (request) return request({ document, canvas });
    document.pointerLockElement = canvas;
    document.emit('pointerlockchange');
    return Promise.resolve();
  };
  const input = new Input(canvas, { touch, eventTarget: events, documentTarget: document });
  return { input, events, document, canvas, calls };
}

test('a physical mouse on a coarse-pointer phone acquires standard pointer lock during its gesture', () => {
  const { input, events, calls } = setup(true);
  const order = [];
  input.onModeChange = mode => order.push(mode);
  input.onMouseGesture = () => { order.push('gesture'); input.lock(); };
  input.lock();
  assert.equal(calls.length, 0, 'touch play must not capture the cursor');
  events.emit('pointerdown', { pointerType: 'mouse', button: 0 });
  assert.deepEqual(order, ['mouse', 'gesture']);
  assert.equal(input.mode, 'mouse');
  assert.equal(input.locked, true);
  assert.deepEqual(calls, [[]], 'raw movement must not be required');
  events.emit('mousemove', { movementX: 12, movementY: -4 });
  events.emit('mousedown', { button: 0 });
  events.emit('keydown', { code: 'KeyW' });
  assert.equal(input.mouse.dx, 12);
  assert.equal(input.mouse.dy, -4);
  assert.equal(input.mouse.l, true);
  assert.equal(input.keys.has('KeyW'), true);
});

test('touch and its compatibility mouse events do not switch to mouse controls', () => {
  const { input, events, calls } = setup(true);
  input.onMouseGesture = () => input.lock();
  events.emit('pointerdown', { pointerType: 'touch' });
  events.emit('mousedown', { button: 0, sourceCapabilities: { firesTouchEvents: true } });
  events.emit('pointerdown', { pointerType: 'mouse', sourceCapabilities: { firesTouchEvents: true } });
  events.emit('pointerdown', { pointerType: 'mouse', isTrusted: false });
  events.emit('keydown', { code: 'Space' });
  assert.equal(input.mode, 'touch');
  assert.equal(calls.length, 0);
});

test('real touch releases mouse capture and clears held input before restoring touch controls', () => {
  const { input, events, document } = setup();
  input.lock();
  events.emit('keydown', { code: 'KeyW' });
  events.emit('mousedown', { button: 0 });
  input.touchX = 1;
  let restored = false;
  input.onModeChange = mode => {
    assert.equal(input.locked, false);
    assert.equal(input.mouse.l, false);
    assert.equal(input.keys.size, 0);
    assert.equal(input.touchX, 0);
    restored = mode === 'touch';
  };
  events.emit('pointerdown', { pointerType: 'touch' });
  assert.equal(restored, true);
  assert.equal(document.pointerLockElement, null);
  assert.equal(input.mode, 'touch');
});

test('desktop mouse unlock clears firing and movement, then a later gesture can recapture', () => {
  const { input, events, document, calls } = setup();
  let pauses = 0;
  input.onUnlock = () => pauses++;
  input.lock();
  events.emit('keydown', { code: 'KeyW' });
  events.emit('mousedown', { button: 2 });
  document.pointerLockElement = null;
  document.emit('pointerlockchange');
  assert.equal(pauses, 1);
  assert.equal(input.keys.size, 0);
  assert.equal(input.mouse.r, false);
  input.onMouseGesture = () => input.lock();
  events.emit('pointerdown', { pointerType: 'mouse', button: 0 });
  assert.equal(input.locked, true);
  assert.equal(calls.length, 2);
});

test('one in-flight Promise request is allowed and rejection is handled without blocking retry', async () => {
  let reject;
  const { input, calls, canvas, document } = setup(false, () => new Promise((resolve, fail) => { reject = fail; }));
  const pending = input.lock();
  input.lock();
  assert.equal(calls.length, 1);
  assert.equal(input.pendingLock, true);
  const failure = new Error('NotAllowedError');
  reject(failure);
  await pending;
  assert.equal(input.pendingLock, false);
  assert.equal(input.lockError, failure);
  canvas.requestPointerLock = () => { document.pointerLockElement = canvas; document.emit('pointerlockchange'); };
  input.lock();
  assert.equal(input.locked, true);
  assert.equal(input.lockError, null);
});

test('synchronous pointer-lock errors remain retryable', () => {
  const { input, calls } = setup(false, () => { throw new Error('refused'); });
  assert.doesNotThrow(() => input.lock());
  assert.equal(input.pendingLock, false);
  assert.match(input.lockError.message, /refused/);
  input.lock();
  assert.equal(calls.length, 2);
});

test('legacy void APIs wait for lock events; error events permit another request', () => {
  const { input, calls, document, canvas } = setup(false, () => undefined);
  input.lock(); input.lock();
  assert.equal(calls.length, 1);
  assert.equal(input.pendingLock, true);
  document.emit('pointerlockerror');
  assert.equal(input.pendingLock, false);
  assert.match(input.lockError.message, /refused/);
  input.lock();
  document.pointerLockElement = canvas;
  document.emit('pointerlockchange');
  assert.equal(calls.length, 2);
  assert.equal(input.locked, true);
  assert.equal(input.pendingLock, false);
});

test('missing pointer-lock support does not throw or leave a pending request', () => {
  const { input, canvas } = setup();
  delete canvas.requestPointerLock;
  assert.doesNotThrow(() => input.lock());
  assert.equal(input.pendingLock, false);
  assert.match(input.lockError.message, /does not support/);
});

test('a late lock grant after switching to touch is immediately released', async () => {
  let resolve;
  const { input, events, document, canvas } = setup(false, () => new Promise(done => { resolve = done; }));
  const pending = input.lock();
  events.emit('pointerdown', { pointerType: 'touch' });
  document.pointerLockElement = canvas;
  document.emit('pointerlockchange');
  resolve(); await pending;
  assert.equal(input.mode, 'touch');
  assert.equal(input.locked, false);
  assert.equal(document.pointerLockElement, null);
  assert.equal(document.exits, 1);
});

test('a late lock grant after pausing is released instead of capturing a menu', async () => {
  let resolve;
  const { input, document, canvas } = setup(false, () => new Promise(done => { resolve = done; }));
  const pending = input.lock();
  input.unlock();
  document.pointerLockElement = canvas;
  document.emit('pointerlockchange');
  resolve(); await pending;
  assert.equal(input.locked, false);
  assert.equal(document.pointerLockElement, null);
});

test('an old Promise rejection cannot cancel a newer legacy request', async () => {
  let reject;
  const { input, canvas, document } = setup(false, () => new Promise((resolve, fail) => { reject = fail; }));
  const old = input.lock();
  document.emit('pointerlockerror');
  canvas.requestPointerLock = () => undefined;
  input.lock();
  reject(new Error('old request'));
  await old;
  assert.equal(input.pendingLock, true);
  assert.doesNotMatch(input.lockError?.message || '', /old request/);
});

test('a touchscreen PC can alternate real touch and mouse without disabling mouse look', () => {
  const { input, events } = setup();
  let restored = 0;
  input.onModeChange = mode => { if (mode === 'touch') restored++; };
  input.onMouseGesture = () => input.lock();
  events.emit('pointerdown', { pointerType: 'pen' });
  assert.equal(input.mode, 'touch');
  assert.equal(restored, 1);
  events.emit('pointerdown', { pointerType: 'mouse', button: 0 });
  assert.equal(input.mode, 'mouse');
  assert.equal(input.locked, true);
});

test('blur and hidden documents clear held controls and unlocked mouse movement is ignored', () => {
  const { input, events, document } = setup();
  events.emit('mousemove', { movementX: 8, movementY: 9 });
  assert.equal(input.mouse.dx, 0);
  input.lock();
  events.emit('keydown', { code: 'KeyW' });
  events.emit('mousedown', { button: 0 });
  events.emit('blur');
  assert.equal(input.keys.size, 0); assert.equal(input.mouse.l, false);
  events.emit('keydown', { code: 'KeyA' });
  document.hidden = true; document.emit('visibilitychange');
  assert.equal(input.keys.size, 0);
});

test('a delayed native exit cannot let touch compatibility mouse events re-arm fire or camera input', () => {
  const { input, events, document, canvas } = setup();
  input.lock();
  document.exitPointerLock = () => { document.exits = (document.exits || 0) + 1; };
  events.emit('keydown', { code: 'KeyW' });
  events.emit('mousedown', { button: 0 });
  events.emit('pointerdown', { pointerType: 'touch' });
  assert.equal(input.mode, 'touch');
  assert.equal(input.locked, true, 'browser has not delivered its release event yet');
  assert.equal(document.pointerLockElement, canvas);
  const compatibility = { sourceCapabilities: { firesTouchEvents: true } };
  events.emit('mousedown', { button: 0, ...compatibility });
  events.emit('mousedown', { button: 2, ...compatibility });
  events.emit('mousemove', { movementX: 30, movementY: -20, ...compatibility });
  events.emit('wheel', { deltaY: 8, ...compatibility });
  // Also reject late real-mouse events while the selected mode is touch.
  events.emit('mousedown', { button: 0 });
  events.emit('mousemove', { movementX: 3, movementY: 4 });
  assert.equal(input.keys.size, 0);
  assert.deepEqual(input.mouse, { dx: 0, dy: 0, l: false, r: false, lp: false, rp: false, wheel: 0 });
  document.pointerLockElement = null;
  document.emit('pointerlockchange');
  assert.equal(input.locked, false);
});

test('touch compatibility mouse events are ignored even while real mouse capture remains active', () => {
  const { input, events } = setup();
  input.lock();
  const compatibility = { sourceCapabilities: { firesTouchEvents: true } };
  events.emit('mousedown', { button: 0, ...compatibility });
  events.emit('mousemove', { movementX: 8, movementY: 9, ...compatibility });
  events.emit('wheel', { deltaY: 1, ...compatibility });
  assert.deepEqual(input.mouse, { dx: 0, dy: 0, l: false, r: false, lp: false, rp: false, wheel: 0 });
});

test('an explicit unlock stops held and new mouse input before a delayed release event', () => {
  const { input, events, document } = setup();
  input.lock();
  document.exitPointerLock = () => {};
  events.emit('mousedown', { button: 0 });
  events.emit('keydown', { code: 'KeyW' });
  input.unlock();
  assert.equal(input.locked, true, 'native capture is still pending release');
  assert.equal(input.wantsLock, false);
  events.emit('mousedown', { button: 2 });
  events.emit('mousemove', { movementX: 8, movementY: 9 });
  events.emit('wheel', { deltaY: 1 });
  assert.equal(input.keys.size, 0);
  assert.deepEqual(input.mouse, { dx: 0, dy: 0, l: false, r: false, lp: false, rp: false, wheel: 0 });
});
