import test from 'node:test';
import assert from 'node:assert/strict';
import { createLevel, removeBolt, solution, exposed, LEVEL_COUNT } from '../games/brass-bloom/logic.js';
test('all twelve botanical mechanisms clear through exposed bolts and drain all toolboxes', () => {
  for (let index = 0; index < LEVEL_COUNT; index++) {
    const state = createLevel(index);
    for (const id of solution(state)) assert.equal(removeBolt(state, id).ok, true, `level ${index}, bolt ${id}`);
    assert.equal(state.status, 'won'); assert.equal(state.buffer.length, 0); assert.equal(state.boxes.length, 0); assert.equal(state.matched, state.total);
  }
});
test('covered screws cannot be removed; released petals expose their own deeper column', () => {
  const state = createLevel(8), lower = state.plates[3];
  assert.equal(exposed(state, lower), false); assert.equal(removeBolt(state, lower.bolts[0].id).ok, false);
  const front = state.plates[0]; for (const bolt of front.bolts) { if (state.status === 'playing') removeBolt(state, bolt.id); }
  assert.equal(front.removed, true); assert.equal(exposed(state, lower), true);
});
test('five unmatched screws cause a real failure and reject later moves', () => {
  const state = createLevel(11);
  while (state.status === 'playing') {
    const choices = state.plates.filter(p => exposed(state, p)).flatMap(p => p.bolts.filter(b => !b.removed)).sort((a,b) => Number(state.boxes.some(q => q.color === a.color)) - Number(state.boxes.some(q => q.color === b.color)));
    removeBolt(state, choices[0].id);
  }
  assert.equal(state.status, 'lost'); assert.equal(state.buffer.length, 5);
  const before = JSON.stringify(state); assert.equal(removeBolt(state, state.plan.at(-1)).ok, false); assert.equal(JSON.stringify(state), before);
});
