import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePinchZoom,
  computeZoomScrollOffset,
  detectMultiFingerSwipeDirection,
  getTouchDistance,
  getTouchMidpoint,
  isDoubleTapMatch,
} from './touchGestures';

test('getTouchDistance and getTouchMidpoint compute exact two-finger geometry', () => {
  const p1 = { x: 100, y: 200 };
  const p2 = { x: 160, y: 280 };
  assert.equal(getTouchDistance(p1, p2), 100);
  assert.deepEqual(getTouchMidpoint(p1, p2), { x: 130, y: 240 });
});

test('computePinchZoom scales smoothly on spread and pinch and clamps to bounds', () => {
  // Spread fingers 100 -> 150 scales 1.0x to 1.5x
  assert.equal(computePinchZoom(1, 100, 150), 1.5);
  // Pinch fingers 200 -> 100 scales 1.5x to 0.75x
  assert.equal(computePinchZoom(1.5, 200, 100), 0.75);
  // Clamps to min and max zoom
  assert.equal(computePinchZoom(1, 200, 10, 0.25, 4), 0.25);
  assert.equal(computePinchZoom(2, 50, 500, 0.25, 4), 4);
});

test('computeZoomScrollOffset keeps pinch midpoint anchored', () => {
  // At scrollTop=100, finger at y=200 (content coord = 300 at 1x) -> at 2x content coord = 600 -> scrollTop = 400
  assert.equal(computeZoomScrollOffset(100, 200, 1, 2), 400);
  // Zooming out clamps at 0
  assert.equal(computeZoomScrollOffset(10, 50, 2, 0.5), 0);
});

test('isDoubleTapMatch detects rapid nearby taps and rejects slow/far taps', () => {
  const first = { time: 1000, x: 200, y: 300 };
  assert.equal(isDoubleTapMatch(first, { time: 1180, x: 210, y: 308 }), true);
  assert.equal(isDoubleTapMatch(first, { time: 1500, x: 205, y: 302 }), false);
  assert.equal(isDoubleTapMatch(first, { time: 1150, x: 260, y: 300 }), false);
  assert.equal(isDoubleTapMatch(first, { time: 1005, x: 200, y: 300 }), false);
  assert.equal(isDoubleTapMatch(null, { time: 1200, x: 200, y: 300 }), false);
});

test('detectMultiFingerSwipeDirection identifies horizontal swipes and ignores vertical drags', () => {
  assert.equal(detectMultiFingerSwipeDirection(90, 10), 'right');
  assert.equal(detectMultiFingerSwipeDirection(-85, -15), 'left');
  assert.equal(detectMultiFingerSwipeDirection(30, 5), null);
  assert.equal(detectMultiFingerSwipeDirection(70, 80), null);
});
