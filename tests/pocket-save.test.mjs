import test from 'node:test';
import assert from 'node:assert/strict';
import { pocketSaveKey, readPocketSave, writePocketSave, recordPocketBest, readPocketSound, writePocketSound, migratePocketSaves, POCKET_SOUND_KEY } from '../games/_shared/pocket-save.js';

class MemoryStorage {
  constructor(entries = {}) { this.items = new Map(Object.entries(entries)); this.writes = []; this.removals = []; this.failRead = false; this.failWrite = false; }
  getItem(key) { if (this.failRead) throw new Error('Storage blocked'); return this.items.get(key) ?? null; }
  setItem(key, value) { if (this.failWrite) throw new Error('Quota exceeded'); this.items.set(key, String(value)); this.writes.push([key, String(value)]); }
  removeItem(key) { this.items.delete(key); this.removals.push(key); }
  get length() { return this.items.size; }
  key(index) { return [...this.items.keys()][index] ?? null; }
}
test('legacy progress migrates only after a canonical write, with independent fallback defaults', () => {
  const storage = new MemoryStorage({ 'pp.pocket.portside-queue.v1': '{"level":3}' });
  const fallback = { level: 0, settings: { contrast: true }, coins: 0 };
  const progress = readPocketSave(storage, 'portside-queue', fallback);
  assert.deepEqual(progress, { level: 3, settings: { contrast: true }, coins: 0 });
  progress.settings.contrast = false; assert.equal(fallback.settings.contrast, true);
  assert.deepEqual(JSON.parse(storage.getItem(pocketSaveKey('portside-queue'))), { level: 3 });
  assert.equal(storage.getItem('pp.pocket.portside-queue.v1'), null);
});
test('canonical progress wins and consumes stale legacy so profile-style clearing cannot resurrect it', () => {
  const storage = new MemoryStorage({ 'pd.pocket.mossfire.v1': '{"room":1}', 'pp.pocket.mossfire.v1': '{"room":4}' });
  assert.deepEqual(readPocketSave(storage, 'mossfire', { room: 0 }), { room: 1 });
  assert.equal(storage.getItem('pp.pocket.mossfire.v1'), null);
  for (const key of storage.items.keys()) if (key.startsWith('pd.')) storage.removeItem(key);
  assert.deepEqual(readPocketSave(storage, 'mossfire', { room: 0 }), { room: 0 });
  assert.equal(storage.writes.length, 0);
});
test('a damaged canonical save discards older profile progress instead of falling back to legacy', () => {
  for (const broken of ['not-json', 'null', '[]', '3', '"text"']) {
    const storage = new MemoryStorage({ 'pd.pocket.brass-bloom.v1': broken, 'pp.pocket.brass-bloom.v1': '{"level":11}' });
    assert.deepEqual(readPocketSave(storage, 'brass-bloom', { level: 0 }), { level: 0 });
    assert.equal(storage.getItem('pp.pocket.brass-bloom.v1'), null);
    storage.removeItem('pd.pocket.brass-bloom.v1');
    assert.deepEqual(readPocketSave(storage, 'brass-bloom', { level: 0 }), { level: 0 });
  }
});
test('quota failure preserves legacy progress and returns readable progress without deleting anything', () => {
  const storage = new MemoryStorage({ 'pp.pocket.parcel-petal.v1': '{"chapter":5,"board":[1,2]}' }); storage.failWrite = true;
  const progress = readPocketSave(storage, 'parcel-petal', { chapter: 0, coins: 3 });
  assert.deepEqual(progress, { chapter: 5, board: [1, 2], coins: 3 });
  assert.notEqual(storage.getItem('pp.pocket.parcel-petal.v1'), null);
  assert.equal(storage.getItem(pocketSaveKey('parcel-petal')), null); assert.equal(storage.removals.length, 0);
});
test('null, missing or read-blocked storage returns a fresh fallback, including null', () => {
  assert.equal(readPocketSave(null, 'a', null), null); assert.deepEqual(readPocketSave(undefined, 'a'), {});
  const fallback = { nested: { n: 1 } }, storage = new MemoryStorage(); storage.failRead = true;
  const progress = readPocketSave(storage, 'a', fallback); progress.nested.n = 8;
  assert.equal(fallback.nested.n, 1); assert.equal(storage.removals.length, 0);
  assert.equal(writePocketSave(null, 'a', {}), false);
});
test('non-object legacy payloads are not accepted or destroyed without a persisted replacement', () => {
  for (const broken of ['null', '[]', '"saved"', 'false', '{']) {
    const storage = new MemoryStorage({ 'pp.pocket.a.v1': broken });
    assert.equal(readPocketSave(storage, 'a', null), null); assert.equal(storage.writes.length, 0); assert.equal(storage.getItem('pp.pocket.a.v1'), broken);
  }
});
test('write progress persists only JSON objects, then removes legacy; failed writes preserve prior data', () => {
  const storage = new MemoryStorage({ 'pp.pocket.a.v1': '{"level":2}' });
  assert.equal(writePocketSave(storage, 'a', { level: 4 }), true); assert.equal(storage.getItem('pd.pocket.a.v1'), '{"level":4}'); assert.equal(storage.getItem('pp.pocket.a.v1'), null);
  for (const invalid of [null, [], 'x', 1, new Date(0), { toJSON: () => null }]) assert.equal(writePocketSave(storage, 'a', invalid), false);
  const circular = {}; circular.self = circular; assert.equal(writePocketSave(storage, 'a', circular), false);
  storage.items.set('pp.pocket.a.v1', '{"level":3}'); storage.failWrite = true;
  assert.equal(writePocketSave(storage, 'a', { level: 9 }), false); assert.equal(storage.getItem('pd.pocket.a.v1'), '{"level":4}'); assert.equal(storage.getItem('pp.pocket.a.v1'), '{"level":3}');
});
test('fallback cloning works without structuredClone and preserves null', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'structuredClone');
  Object.defineProperty(globalThis, 'structuredClone', { value: undefined, configurable: true, writable: true });
  try { const fallback = { nested: [1, { ok: true }] }, result = readPocketSave(null, 'a', fallback); result.nested[1].ok = false; assert.equal(fallback.nested[1].ok, true); assert.equal(readPocketSave(null, 'a', null), null); }
  finally { if (descriptor) Object.defineProperty(globalThis, 'structuredClone', descriptor); else delete globalThis.structuredClone; }
});
test('best scores are strict finite numeric input, floored, capped and monotonic', () => {
  const storage = new MemoryStorage();
  for (const invalid of [NaN, Infinity, -Infinity, '12', -1, null, undefined, new Number(9)]) assert.equal(recordPocketBest(storage, 'a', invalid), false);
  assert.equal(storage.writes.length, 0); assert.equal(recordPocketBest(storage, 'a', 123.9), true); assert.equal(storage.getItem('pd.best.a'), '123');
  const writes = storage.writes.length; assert.equal(recordPocketBest(storage, 'a', 30), true); assert.equal(storage.writes.length, writes); assert.equal(storage.getItem('pd.best.a'), '123');
  assert.equal(recordPocketBest(storage, 'a', 20_000_000), true); assert.equal(storage.getItem('pd.best.a'), '10000000');
});
test('invalid or noncanonical old best values are sanitized without accepting invalid new scores', () => {
  for (const [old, score, expected] of [['junk', 4, '4'], ['Infinity', 0, '0'], ['-9', 0, '0'], ['3.9', 2, '3'], ['20000000', 2, '10000000'], ['', 2, '2']]) {
    const storage = new MemoryStorage({ 'pd.best.a': old }); assert.equal(recordPocketBest(storage, 'a', score), true); assert.equal(storage.getItem('pd.best.a'), expected);
  }
  const storage = new MemoryStorage({ 'pd.best.a': '99' }); storage.failWrite = true;
  assert.equal(recordPocketBest(storage, 'a', 100), false); assert.equal(storage.getItem('pd.best.a'), '99'); assert.equal(recordPocketBest(storage, 'a', 50), true);
  storage.failRead = true; assert.equal(recordPocketBest(storage, 'a', 100), false);
});
test('sound migration preserves the preference, canonical wins, and failed persistence keeps legacy', () => {
  assert.equal(POCKET_SOUND_KEY, 'pd.ui.pocket-sound');
  const storage = new MemoryStorage({ 'pp.pocket.sound': 'off' }); assert.equal(readPocketSound(storage), false); assert.equal(storage.getItem(POCKET_SOUND_KEY), 'off'); assert.equal(storage.getItem('pp.pocket.sound'), null);
  storage.items.set('pp.pocket.sound', 'on'); assert.equal(readPocketSound(storage), false); assert.equal(storage.getItem('pp.pocket.sound'), null);
  const quota = new MemoryStorage({ 'pp.pocket.sound': 'off' }); quota.failWrite = true;
  assert.equal(readPocketSound(quota), false); assert.equal(quota.getItem('pp.pocket.sound'), 'off'); assert.equal(quota.getItem(POCKET_SOUND_KEY), null);
});
test('sound defaults on, rejects nonboolean writes, and never revives another profile mute', () => {
  assert.equal(readPocketSound(null), true); const storage = new MemoryStorage({ [POCKET_SOUND_KEY]: 'damaged', 'pp.pocket.sound': 'off' });
  assert.equal(readPocketSound(storage), true); assert.equal(storage.getItem('pp.pocket.sound'), null); storage.removeItem(POCKET_SOUND_KEY); assert.equal(readPocketSound(storage), true);
  assert.equal(writePocketSound(storage, 'off'), false); assert.equal(writePocketSound(storage, false), true); assert.equal(storage.getItem(POCKET_SOUND_KEY), 'off');
  storage.items.set('pp.pocket.sound', 'on'); storage.failWrite = true; assert.equal(writePocketSound(storage, true), false); assert.equal(storage.getItem('pp.pocket.sound'), 'on');
});
test('all canonical game, best and sound data survive a pd-only profile export and import', () => {
  const source = new MemoryStorage({ 'pp.pocket.tempo-grove.v1': '{"track":2}', 'pp.pocket.sound': 'off' });
  readPocketSave(source, 'tempo-grove'); readPocketSound(source); recordPocketBest(source, 'tempo-grove', 4800);
  assert.equal(pocketSaveKey('tempo-grove'), 'pd.pocket.tempo-grove.v1');
  const exported = Object.fromEntries([...source.items].filter(([key]) => key.startsWith('pd.'))), imported = new MemoryStorage(exported);
  assert.deepEqual(readPocketSave(imported, 'tempo-grove'), { track: 2 }); assert.equal(readPocketSound(imported), false); assert.equal(imported.getItem('pd.best.tempo-grove'), '4800');
  assert.ok([...imported.items.keys()].every(key => key.startsWith('pd.')));
});
test('global migration snapshots and consumes all six games, including unopened progress, before a profile clear', () => {
  const ids = ['portside-queue', 'brass-bloom', 'moonlit-tiles', 'parcel-petal', 'tempo-grove', 'mossfire'];
  const entries = Object.fromEntries(ids.map((id, index) => [`pp.pocket.${id}.v1`, JSON.stringify({ oldProfile: true, level: index + 1 })]));
  entries['pp.pocket.future-game.v1'] = '{"chapter":8}'; entries['unrelated.preference'] = 'keep'; entries['pp.pocket.sound'] = 'off'; entries['pp.pocket.NOT-VALID.v1'] = '{"keep":true}';
  const storage = new MemoryStorage(entries); assert.equal(migratePocketSaves(storage), 7);
  for (const id of [...ids, 'future-game']) { assert.equal(storage.getItem(`pp.pocket.${id}.v1`), null); assert.notEqual(storage.getItem(pocketSaveKey(id)), null); }
  assert.equal(storage.getItem('unrelated.preference'), 'keep'); assert.equal(storage.getItem('pp.pocket.sound'), 'off'); assert.equal(storage.getItem('pp.pocket.NOT-VALID.v1'), '{"keep":true}');
  for (const key of [...storage.items.keys()]) if (key.startsWith('pd.')) storage.removeItem(key);
  storage.setItem(pocketSaveKey('moonlit-tiles'), '{"newProfile":true}');
  assert.equal(migratePocketSaves(storage), 0);
  for (const id of ids) assert.deepEqual(readPocketSave(storage, id, { empty: true }), id === 'moonlit-tiles' ? { empty: true, newProfile: true } : { empty: true });
});
test('global quota failures preserve every readable legacy save without deleting other keys', () => {
  const storage = new MemoryStorage({ 'pp.pocket.portside-queue.v1': '{"level":5}', 'pp.pocket.moonlit-tiles.v1': '{"level":8}', 'unrelated.setting': 'untouched' }); storage.failWrite = true;
  assert.equal(migratePocketSaves(storage), 0); assert.equal(storage.removals.length, 0); assert.equal(storage.items.size, 3);
  assert.deepEqual(readPocketSave(storage, 'portside-queue'), { level: 5 }); assert.deepEqual(readPocketSave(storage, 'moonlit-tiles'), { level: 8 });
  assert.equal(storage.getItem('unrelated.setting'), 'untouched');
});
test('global migration supports the known six games on non-enumerating storage adapters', () => {
  const storage = new MemoryStorage({ 'pp.pocket.brass-bloom.v1': '{"level":7}', 'pp.pocket.mossfire.v1': '{"room":3}' });
  const adapter = { getItem: storage.getItem.bind(storage), setItem: storage.setItem.bind(storage), removeItem: storage.removeItem.bind(storage) };
  assert.equal(migratePocketSaves(adapter), 2); assert.deepEqual(readPocketSave(storage, 'brass-bloom'), { level: 7 }); assert.deepEqual(readPocketSave(storage, 'mossfire'), { room: 3 });
  assert.equal(migratePocketSaves(null), 0);
});
