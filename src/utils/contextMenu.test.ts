import test from 'node:test';
import assert from 'node:assert/strict';
import { clampContextMenuPosition } from './contextMenu.ts';

test('clampContextMenuPosition keeps coordinates inside viewport bounds', () => {
  const normal = clampContextMenuPosition(300, 250, 310, 340, 1440, 900);
  assert.deepEqual(normal, { left: 300, top: 250 });

  const bottomRightEdge = clampContextMenuPosition(1420, 880, 310, 340, 1440, 900);
  assert.deepEqual(bottomRightEdge, { left: 1122, top: 552 });

  const topLeftEdge = clampContextMenuPosition(-10, 2, 310, 340, 1440, 900);
  assert.deepEqual(topLeftEdge, { left: 8, top: 8 });
});
