import test from 'node:test';
import assert from 'node:assert/strict';
import { createLevel, dispatch, solve, copy, LEVEL_COUNT } from '../games/portside-queue/logic.js';
test('all twelve Portside departures have a genuine legal solution', () => {
  for (let index = 0; index < LEVEL_COUNT; index++) {
    const state = createLevel(index), path = solve(state); assert.ok(path?.length);
    for (const lane of path) assert.equal(dispatch(state, lane).ok, true);
    assert.equal(state.status, 'won'); assert.equal(state.departed, state.total); assert.equal(state.queue.length, 0);
  }
});
test('blocked bays lose rather than silently discarding passengers and undo snapshots stay independent', () => {
  let tested = false;
  for (let index = 0; index < LEVEL_COUNT && !tested; index++) {
    const state = createLevel(index), before = copy(state);
    const wrong = state.lanes.map((lane, n) => lane[0].color !== state.queue[0] ? n : -1).filter(n => n >= 0);
    if (wrong.length < state.bayCount) continue;
    for (const lane of wrong.slice(0, state.bayCount)) dispatch(state, lane);
    assert.equal(state.status, 'lost'); assert.equal(state.queue.length, before.queue.length); assert.equal(before.moves, 0);
    assert.equal(dispatch(state, 0).ok, false); tested = true;
  }
  assert.ok(tested, 'campaign should include a real bay-overflow failure opportunity');
});
