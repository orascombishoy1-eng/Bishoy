import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory, pushHistory, undoHistory, redoHistory } from './history';

test('step-by-step undo and redo preserve intermediate states', () => {
  let h = createHistory<string[]>([]);
  h = pushHistory(h, ['crop-1']);
  h = pushHistory(h, ['crop-1', 'crop-2']);
  h = pushHistory(h, ['crop-2']); // deleted crop-1

  assert.deepEqual(h.present, ['crop-2']);

  // Undo deletion -> restores crop-1 and crop-2
  h = undoHistory(h);
  assert.deepEqual(h.present, ['crop-1', 'crop-2']);

  // Undo crop-2 creation
  h = undoHistory(h);
  assert.deepEqual(h.present, ['crop-1']);

  // Redo crop-2 creation
  h = redoHistory(h);
  assert.deepEqual(h.present, ['crop-1', 'crop-2']);

  // Pushing new branch clears redo future
  h = pushHistory(h, ['crop-1', 'crop-2', 'crop-3']);
  assert.equal(h.future.length, 0);
  assert.deepEqual(h.present, ['crop-1', 'crop-2', 'crop-3']);
});
