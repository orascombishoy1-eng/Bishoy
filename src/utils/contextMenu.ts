export interface ContextMenuRect {
  left: number;
  top: number;
}

/**
 * Computes viewport-clamped fixed coordinates for a context menu so it never overflows
 * off the right, left, top, or bottom edges in either RTL or LTR layouts.
 */
export function clampContextMenuPosition(
  clientX: number,
  clientY: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 8
): ContextMenuRect {
  const maxLeft = Math.max(margin, viewportWidth - menuWidth - margin);
  const maxTop = Math.max(margin, viewportHeight - menuHeight - margin);

  const left = Math.min(Math.max(margin, clientX), maxLeft);
  const top = Math.min(Math.max(margin, clientY), maxTop);

  return { left, top };
}
