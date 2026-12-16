export interface TouchPoint {
  x: number;
  y: number;
}

export interface TapRecord {
  time: number;
  x: number;
  y: number;
}

export function getTouchDistance(p1: TouchPoint, p2: TouchPoint): number {
  return Math.hypot(p2.x - p1.x, p2.y - p1.y);
}

export function getTouchMidpoint(p1: TouchPoint, p2: TouchPoint): TouchPoint {
  return {
    x: (p1.x + p2.x) / 2,
    y: (p1.y + p2.y) / 2,
  };
}

export function computePinchZoom(
  startZoom: number,
  startDist: number,
  currentDist: number,
  minZoom = 0.25,
  maxZoom = 4
): number {
  if (startDist <= 0 || currentDist <= 0) return startZoom;
  const raw = startZoom * (currentDist / startDist);
  const clamped = Math.min(maxZoom, Math.max(minZoom, raw));
  return Math.round(clamped * 100) / 100;
}

/**
 * Computes the adjusted scroll position so the point at `viewportCoord` (relative to scroll container)
 * stays anchored under the user's fingers as zoom changes from `oldZoom` to `newZoom`.
 */
export function computeZoomScrollOffset(
  scrollPos: number,
  viewportCoord: number,
  oldZoom: number,
  newZoom: number
): number {
  if (oldZoom <= 0 || newZoom <= 0) return scrollPos;
  const ratio = newZoom / oldZoom;
  return Math.max(0, (scrollPos + viewportCoord) * ratio - viewportCoord);
}

export function isDoubleTapMatch(
  prevTap: TapRecord | null,
  nextTap: TapRecord,
  maxDelayMs = 340,
  maxDistPx = 32
): boolean {
  if (!prevTap) return false;
  const dt = nextTap.time - prevTap.time;
  if (dt < 25 || dt > maxDelayMs) return false;
  const dist = Math.hypot(nextTap.x - prevTap.x, nextTap.y - prevTap.y);
  return dist <= maxDistPx;
}

export function detectMultiFingerSwipeDirection(
  dx: number,
  dy: number,
  thresholdPx = 65
): 'left' | 'right' | null {
  if (Math.abs(dx) < thresholdPx) return null;
  if (Math.abs(dx) < Math.abs(dy) * 1.4) return null;
  return dx > 0 ? 'right' : 'left';
}
