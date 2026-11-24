import assert from 'node:assert/strict';
import test from 'node:test';
import { canLoadGameMenu, watchGameActivation } from '../site/player-launch.js';

class Events {
  listeners = new Map();
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  fire(type, values = {}) { for (const fn of [...(this.listeners.get(type) || [])]) fn({ isTrusted: true, ...values }); }
}

test('native menus load directly, while large downloads and unavailable dev servers keep the load choice', () => {
  assert.equal(canLoadGameMenu({ how: 'local' }, false), true);
  assert.equal(canLoadGameMenu({ how: 'mounted', web: 'ironsight/' }, true), true);
  assert.equal(canLoadGameMenu({ how: 'mounted', web: 'ironsight/' }, false), false);
  assert.equal(canLoadGameMenu({ how: 'mounted' }, true), false);
  assert.equal(canLoadGameMenu({ how: 'unity' }, true), false);
});

test('opening and reloading a native menu do not award a play; its first real interaction awards exactly one', () => {
  const frame = new Events(), doc = new Events();
  frame.contentDocument = doc;
  let plays = 0;
  const watcher = watchGameActivation(frame, () => plays++);
  frame.fire('load');
  assert.equal(plays, 0);
  doc.fire('pointerdown', { isTrusted: false });
  assert.equal(plays, 0);
  doc.fire('pointerdown');
  doc.fire('touchstart');
  doc.fire('keydown');
  frame.fire('load');
  doc.fire('keydown');
  assert.equal(plays, 1);
  watcher.dispose();
});

test('changing solo/online sessions detaches the old document and permits the next genuine start', () => {
  const frame = new Events(), first = new Events(), next = new Events();
  frame.contentDocument = first;
  let plays = 0;
  const watcher = watchGameActivation(frame, () => plays++);
  frame.fire('load');
  watcher.reset();
  first.fire('keydown');
  assert.equal(plays, 0);
  frame.contentDocument = next;
  frame.fire('load');
  next.fire('keydown');
  assert.equal(plays, 1);
  watcher.reset();
  watcher.activate(); // Explicit large-download start or connected online match.
  frame.fire('load');
  next.fire('pointerdown');
  assert.equal(plays, 2);
  watcher.dispose();
  assert.equal(frame.listeners.get('load').size, 0);
});

test('a cross-origin frame cannot crash the surrounding game page', () => {
  const frame = new Events();
  Object.defineProperty(frame, 'contentDocument', { get() { throw new Error('Cross-origin frame'); } });
  let plays = 0;
  const watcher = watchGameActivation(frame, () => plays++);
  assert.doesNotThrow(() => frame.fire('load'));
  watcher.activate();
  assert.equal(plays, 1);
  watcher.dispose();
});

test('Back restores an unplayed native menu and keeps first-input activation working', () => {
  const frame = new Events(), first = new Events(), restored = new Events(), lifecycle = new Events();
  frame.contentDocument = first;
  let plays = 0, disposed = 0;
  const watcher = watchGameActivation(frame, () => plays++, { lifecycle, onDispose: () => disposed++ });
  frame.fire('load');
  lifecycle.fire('pagehide', { persisted: true });
  frame.contentDocument = restored;
  lifecycle.fire('pageshow', { persisted: true });
  first.fire('pointerdown');
  assert.equal(plays, 0, 'the old document must be detached after restore');
  restored.fire('pointerdown');
  assert.equal(plays, 1, 'the restored game accepts its first real input');
  assert.equal(disposed, 0);
  watcher.dispose();
});

test('Back preserves an active play clock without awarding another play; a final exit cleans it up', () => {
  const frame = new Events(), doc = new Events(), lifecycle = new Events();
  frame.contentDocument = doc;
  let plays = 0, clockRunning = false;
  watchGameActivation(frame, () => { plays++; clockRunning = true; }, { lifecycle, onDispose: () => { clockRunning = false; } });
  frame.fire('load');
  doc.fire('keydown');
  lifecycle.fire('pagehide', { persisted: true });
  assert.equal(clockRunning, true, 'browser freezes the existing timer while cached');
  lifecycle.fire('pageshow', { persisted: true });
  frame.fire('load');
  doc.fire('keydown');
  assert.equal(plays, 1, 'restoring or reloading a started game never awards another play');
  assert.equal(clockRunning, true);
  lifecycle.fire('pagehide', { persisted: false });
  assert.equal(clockRunning, false);
  assert.equal(frame.listeners.get('load').size, 0);
  assert.equal(lifecycle.listeners.get('pageshow').size, 0);
});

function controllerBrowser() {
  const lifecycle = new Events(), frame = new Events(), game = new Events();
  const timers = new Map();
  let timerId = 0, focused = true;
  const page = { visibilityState: 'visible', hasFocus: () => focused, activeElement: frame };
  const pad = { connected: true, buttons: [{ pressed: false, value: 0 }], axes: [0, 0] };
  Object.assign(frame, { contentDocument: game, ownerDocument: page, hidden: false });
  Object.assign(lifecycle, {
    document: page,
    navigator: { getGamepads: () => [null, pad] },
    setInterval(fn, delay) { assert.equal(delay, 1000); timers.set(++timerId, fn); return timerId; },
    clearInterval(id) { timers.delete(id); },
  });
  return { lifecycle, frame, game, page, pad, timers, focus: value => { focused = value; },
    tick() { for (const fn of [...timers.values()]) fn(); } };
}

test('a connected idle controller and axis drift never award a play, nor does hidden or unfocused input', () => {
  const b = controllerBrowser();
  let plays = 0;
  const watcher = watchGameActivation(b.frame, () => plays++, { lifecycle: b.lifecycle });
  b.frame.fire('load');
  b.tick();
  b.pad.axes = [-0.2, 0.2];
  b.pad.buttons[0].value = 0.2;
  b.tick();
  assert.equal(plays, 0, 'neutral input and drift at the threshold are ignored');
  b.pad.buttons[0].pressed = true;
  b.pad.connected = false;
  b.tick();
  b.pad.connected = true;
  b.frame.hidden = true;
  b.tick();
  b.frame.hidden = false;
  b.page.visibilityState = 'hidden';
  b.tick();
  b.page.visibilityState = 'visible';
  b.focus(false);
  b.tick();
  b.focus(true);
  b.page.activeElement = {};
  b.tick();
  assert.equal(plays, 0, 'disconnected, hidden, background and non-game focus are ignored');
  b.page.activeElement = b.frame;
  b.tick();
  b.tick();
  assert.equal(plays, 1, 'a pressed button in the focused visible game starts one play');
  assert.equal(b.timers.size, 0, 'polling stops after first activation');
  watcher.dispose();
});

test('analog buttons and axis movement activate once per real game session and stop polling on reset or DOM input', () => {
  const b = controllerBrowser();
  let plays = 0;
  const watcher = watchGameActivation(b.frame, () => plays++, { lifecycle: b.lifecycle });
  b.frame.fire('load');
  b.pad.buttons[0].value = 0.21;
  b.tick();
  b.game.fire('pointerdown');
  assert.equal(plays, 1);
  watcher.reset();
  assert.equal(b.timers.size, 0);
  b.tick();
  assert.equal(plays, 1, 'reset cannot count a controller against the old game document');
  b.frame.fire('load');
  b.pad.buttons[0].value = 0;
  b.pad.axes = [-0.21];
  b.tick();
  b.tick();
  assert.equal(plays, 2, 'genuine stick input starts the next loaded session once');
  watcher.reset();
  b.frame.fire('load');
  assert.equal(b.timers.size, 1);
  b.game.fire('keydown');
  assert.equal(b.timers.size, 0, 'keyboard activation also clears the controller poll');
  b.tick();
  assert.equal(plays, 3);
  watcher.dispose();
});

test('history restoration replaces a pending controller poll without duplication and final exit clears it', () => {
  const b = controllerBrowser();
  let plays = 0;
  watchGameActivation(b.frame, () => plays++, { lifecycle: b.lifecycle });
  b.frame.fire('load');
  assert.equal(b.timers.size, 1);
  b.lifecycle.fire('pagehide', { persisted: true });
  b.page.visibilityState = 'hidden';
  b.pad.axes = [1];
  b.tick();
  assert.equal(plays, 0);
  b.lifecycle.fire('pageshow', { persisted: true });
  assert.equal(b.timers.size, 1, 'a restored menu has one poll, replacing its frozen poll');
  b.page.visibilityState = 'visible';
  b.tick();
  assert.equal(plays, 1);
  b.lifecycle.fire('pagehide', { persisted: true });
  b.lifecycle.fire('pageshow', { persisted: true });
  assert.equal(b.timers.size, 0, 'a restored active game needs no first-input poll');
  assert.equal(plays, 1);
  b.lifecycle.fire('pagehide', { persisted: false });
  assert.equal(b.timers.size, 0);
});

test('blocked controller access cannot break native keyboard or touch starts', () => {
  const b = controllerBrowser();
  let plays = 0;
  const watcher = watchGameActivation(b.frame, () => plays++, { lifecycle: b.lifecycle });
  b.lifecycle.navigator.getGamepads = () => { throw new Error('Permissions policy'); };
  b.frame.fire('load');
  assert.doesNotThrow(() => b.tick());
  assert.equal(plays, 0);
  b.game.fire('touchstart');
  assert.equal(plays, 1);
  assert.equal(b.timers.size, 0);
  watcher.dispose();
});
