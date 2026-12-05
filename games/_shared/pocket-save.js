// All current progress uses the profile-portable pd.* namespace. Legacy pp.*
// entries are consumed only after their replacement has been persisted.
export const POCKET_SOUND_KEY = 'pd.ui.pocket-sound';
const LEGACY_SOUND_KEY = 'pp.pocket.sound';
const MAX_BEST = 10_000_000;
const KNOWN_POCKET_IDS = ['portside-queue', 'brass-bloom', 'moonlit-tiles', 'parcel-petal', 'tempo-grove', 'mossfire'];
export const pocketSaveKey = id => `pd.pocket.${id}.v1`;
const legacySaveKey = id => `pp.pocket.${id}.v1`;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function clone(value) {
  if (typeof globalThis.structuredClone === 'function') {
    try { return globalThis.structuredClone(value); } catch { /* JSON data also works in older engines. */ }
  }
  if (value === undefined) return undefined;
  try { return JSON.parse(JSON.stringify(value)); } catch { return null; }
}
function read(storage, key) {
  try {
    if (typeof storage?.getItem !== 'function') return { ok: false, value: null };
    return { ok: true, value: storage.getItem(key) ?? null };
  } catch { return { ok: false, value: null }; }
}
function persist(storage, key, value) {
  try {
    if (typeof storage?.setItem !== 'function') return false;
    storage.setItem(key, value); return true;
  } catch { return false; }
}
function discard(storage, key) {
  try { storage?.removeItem?.(key); } catch { /* Storage restrictions must not stop play. */ }
}
function parseObject(raw) {
  if (typeof raw !== 'string') return null;
  try { const data = JSON.parse(raw); return isObject(data) ? data : null; } catch { return null; }
}
function withFallback(data, fallback) {
  const fresh = clone(fallback);
  return data ? { ...(isObject(fresh) ? fresh : {}), ...data } : fresh;
}
export function readPocketSave(storage, id, fallback = {}) {
  const key = pocketSaveKey(id), legacy = legacySaveKey(id), current = read(storage, key);
  if (!current.ok) return clone(fallback);
  if (current.value !== null) {
    // A canonical entry, even a damaged one, belongs to the active profile.
    // Never resurrect a different profile's older save after a profile clear.
    discard(storage, legacy);
    return withFallback(parseObject(current.value), fallback);
  }
  const old = read(storage, legacy), data = old.ok ? parseObject(old.value) : null;
  if (!data) return clone(fallback);
  if (persist(storage, key, JSON.stringify(data))) discard(storage, legacy);
  // Quota/blocked writes still allow the existing progress to be played.
  return withFallback(data, fallback);
}
export function migratePocketSaves(storage) {
  const ids = new Set(); let enumerated = false;
  try {
    const length = storage?.length;
    if (Number.isInteger(length) && length >= 0 && typeof storage?.key === 'function') {
      // Snapshot before removing entries: Storage.key indexes shift on removal.
      const keys = Array.from({ length }, (_, index) => storage.key(index));
      for (const key of keys) { const match = typeof key === 'string' && /^pp\.pocket\.([a-z0-9-]+)\.v1$/.exec(key); if (match) ids.add(match[1]); }
      enumerated = true;
    }
  } catch { /* Restricted storage and small test adapters may not enumerate. */ }
  if (!enumerated) for (const id of KNOWN_POCKET_IDS) ids.add(id);
  let consumed = 0;
  for (const id of ids) {
    const before = read(storage, legacySaveKey(id));
    if (!before.ok || before.value === null) continue;
    readPocketSave(storage, id, null);
    const after = read(storage, legacySaveKey(id));
    if (after.ok && after.value === null) consumed++;
  }
  return consumed;
}
export function writePocketSave(storage, id, data) {
  if (!isObject(data)) return false;
  let serialized;
  try { serialized = JSON.stringify(data); if (!parseObject(serialized)) return false; } catch { return false; }
  if (!persist(storage, pocketSaveKey(id), serialized)) return false;
  discard(storage, legacySaveKey(id)); return true;
}
export function recordPocketBest(storage, id, score) {
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0) return false;
  const key = `pd.best.${id}`, current = read(storage, key);
  if (!current.ok) return false;
  const numeric = current.value !== null && String(current.value).trim() !== '' ? Number(current.value) : NaN;
  const previous = Number.isFinite(numeric) && numeric >= 0 ? Math.min(MAX_BEST, Math.floor(numeric)) : 0;
  const next = Math.max(previous, Math.min(MAX_BEST, Math.floor(score)));
  if (current.value === String(previous) && next === previous) return true;
  return persist(storage, key, String(next));
}
export function readPocketSound(storage) {
  const current = read(storage, POCKET_SOUND_KEY);
  if (!current.ok) return true;
  if (current.value !== null) {
    discard(storage, LEGACY_SOUND_KEY);
    return current.value !== 'off';
  }
  const old = read(storage, LEGACY_SOUND_KEY);
  if (!old.ok || !['on', 'off'].includes(old.value)) return true;
  if (persist(storage, POCKET_SOUND_KEY, old.value)) discard(storage, LEGACY_SOUND_KEY);
  return old.value === 'on';
}
export function writePocketSound(storage, enabled) {
  if (typeof enabled !== 'boolean') return false;
  if (!persist(storage, POCKET_SOUND_KEY, enabled ? 'on' : 'off')) return false;
  discard(storage, LEGACY_SOUND_KEY); return true;
}
