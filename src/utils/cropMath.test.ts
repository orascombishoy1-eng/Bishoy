import test from 'node:test';
import assert from 'node:assert/strict';
import {
  screenToPdfPoint,
  pdfToScreenPoint,
  pdfRectToScreenRect,
  normalizeDragRect,
  createFixedDimensionRect,
  computeOutputPixelSize,
  transformRectByHandle,
  detectContentRectFromRgba,
  resolveUniqueFilename,
  parsePageRange,
  toggleCropSelection,
  translateCropRectAndPoints,
  buildDuplicatedCropBatch,
  applyBatchDpiAndFormat,
} from './cropMath';
import type { CropRegion } from '../types/crop';

test('screenToPdfPoint and pdfToScreenPoint are exact inverses across all rotations and zoom levels', () => {
  const pdfW = 595;
  const pdfH = 842;
  const rotations = [0, 90, 180, 270] as const;
  const scales = [0.5, 1, 2.25];
  const samplePts = [
    { x: 0, y: 0 },
    { x: 120.5, y: 340.25 },
    { x: 595, y: 842 },
  ];

  for (const rot of rotations) {
    for (const scale of scales) {
      for (const pt of samplePts) {
        const screen = pdfToScreenPoint(pt, scale, rot, pdfW, pdfH);
        const roundTrip = screenToPdfPoint(screen, scale, rot, pdfW, pdfH);
        assert.ok(Math.abs(roundTrip.x - pt.x) < 1e-6, `X mismatch at rot=${rot}, scale=${scale}`);
        assert.ok(Math.abs(roundTrip.y - pt.y) < 1e-6, `Y mismatch at rot=${rot}, scale=${scale}`);
      }
    }
  }
});

test('pdfRectToScreenRect maintains canonical PDF area regardless of zoom level', () => {
  const canonical = { x: 100, y: 200, width: 150, height: 80 };
  const s1 = pdfRectToScreenRect(canonical, 1.0, 0, 595, 842);
  const s2 = pdfRectToScreenRect(canonical, 2.5, 0, 595, 842);
  assert.equal(s1.width, 150);
  assert.equal(s1.height, 80);
  assert.equal(s2.width, 375);
  assert.equal(s2.height, 200);
});

test('normalizeDragRect enforces aspect ratio lock (e.g. 16:9 and 1:1)', () => {
  const rect169 = normalizeDragRect({ x: 50, y: 50 }, { x: 250, y: 350 }, 595, 842, 16 / 9);
  assert.ok(Math.abs(rect169.width / rect169.height - 16 / 9) < 1e-4);

  const rect11 = normalizeDragRect({ x: 300, y: 400 }, { x: 100, y: 250 }, 595, 842, 1);
  assert.ok(Math.abs(rect11.width - rect11.height) < 1e-4);
  assert.ok(rect11.x >= 0 && rect11.y >= 0);
});

test('createFixedDimensionRect maps requested pixels and DPI accurately to PDF points', () => {
  // At 300 DPI, 300px = 72pt, 600px = 144pt
  const rect = createFixedDimensionRect({ x: 300, y: 400 }, 300, 600, 300, 595, 842);
  assert.equal(Math.round(rect.width), 72);
  assert.equal(Math.round(rect.height), 144);

  const outPx = computeOutputPixelSize(rect, 300);
  assert.equal(outPx.widthPx, 300);
  assert.equal(outPx.heightPx, 600);
});

test('transformRectByHandle resizes all edges independently and preserves aspect when locked', () => {
  const init = { x: 100, y: 100, width: 200, height: 100 };

  const moved = transformRectByHandle(init, 'move', { x: 50, y: -20 }, 595, 842);
  assert.deepEqual(moved, { x: 150, y: 80, width: 200, height: 100 });

  const expandedRight = transformRectByHandle(init, 'e', { x: 40, y: 0 }, 595, 842);
  assert.deepEqual(expandedRight, { x: 100, y: 100, width: 240, height: 100 });

  const shrunkTop = transformRectByHandle(init, 'n', { x: 0, y: 25 }, 595, 842);
  assert.deepEqual(shrunkTop, { x: 100, y: 125, width: 200, height: 75 });

  const lockedSE = transformRectByHandle(init, 'se', { x: 100, y: 10 }, 595, 842, true);
  assert.ok(Math.abs(lockedSE.width / lockedSE.height - 2) < 1e-4);

  // Vertical-only drag on NW corner under lockAspectRatio still expands smoothly and keeps (right, bottom) anchor
  const circleInit = { x: 450, y: 200, width: 100, height: 100 };
  const lockedNWVert = transformRectByHandle(circleInit, 'nw', { x: 0, y: -60 }, 595, 842, true);
  assert.equal(lockedNWVert.width, 160);
  assert.equal(lockedNWVert.height, 160);
  assert.equal(lockedNWVert.x + lockedNWVert.width, 550);
  assert.equal(lockedNWVert.y + lockedNWVert.height, 300);

  // Top edge drag clamped by right page boundary preserves bottom anchor instead of jumping upward
  const lockedNClamped = transformRectByHandle(circleInit, 'n', { x: 0, y: -120 }, 595, 842, true);
  assert.equal(lockedNClamped.width, 145);
  assert.equal(lockedNClamped.height, 145);
  assert.equal(lockedNClamped.y + lockedNClamped.height, 300);
});

test('detectContentRectFromRgba trims white margins accurately', () => {
  const w = 100;
  const h = 100;
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
  // Paint a dark rectangle from x=[20..60], y=[30..70]
  for (let y = 30; y <= 70; y++) {
    for (let x = 20; x <= 60; x++) {
      const i = (y * w + x) * 4;
      rgba[i] = 20;
      rgba[i + 1] = 20;
      rgba[i + 2] = 20;
      rgba[i + 3] = 255;
    }
  }
  const detected = detectContentRectFromRgba(rgba, w, h, 500, 500, 240, 0);
  assert.ok(detected !== null);
  assert.equal(detected.x, 100);
  assert.equal(detected.y, 150);
  assert.equal(detected.width, 205);
  assert.equal(detected.height, 205);
});

test('resolveUniqueFilename prevents duplicate names case-insensitively', () => {
  const used = new Set<string>();
  assert.equal(resolveUniqueFilename('Chart/01', 'png', used), 'Chart_01.png');
  assert.equal(resolveUniqueFilename('Chart/01', 'png', used), 'Chart_01_01.png');
  assert.equal(resolveUniqueFilename('chart_01', 'png', used), 'chart_01_02.png');
});

test('parsePageRange parses ranges and comma lists correctly', () => {
  assert.deepEqual(parsePageRange('1-3, 5, 10-12, 99', 15), [1, 2, 3, 5, 10, 11, 12]);
});

test('toggleCropSelection supports single select and Ctrl multi-select toggling', () => {
  assert.deepEqual(toggleCropSelection([], 'c1', false), ['c1']);
  assert.deepEqual(toggleCropSelection(['c1'], 'c2', false), ['c2']);
  assert.deepEqual(toggleCropSelection(['c1'], 'c2', true), ['c1', 'c2']);
  assert.deepEqual(toggleCropSelection(['c1', 'c2'], 'c3', true), ['c1', 'c2', 'c3']);
  assert.deepEqual(toggleCropSelection(['c1', 'c2'], 'c1', true), ['c2']);
});

test('translateCropRectAndPoints moves rect & polygon points while clamping to page and respecting rotation', () => {
  const rect = { x: 100, y: 120, width: 80, height: 60 };
  const pts = [
    { x: 100, y: 120 },
    { x: 180, y: 120 },
    { x: 140, y: 180 },
  ];
  const movedRight = translateCropRectAndPoints(rect, pts, 10, -5, 0, 595, 842);
  assert.deepEqual(movedRight.rect, { x: 110, y: 115, width: 80, height: 60 });
  assert.deepEqual(movedRight.points, [
    { x: 110, y: 115 },
    { x: 190, y: 115 },
    { x: 150, y: 175 },
  ]);

  // Clamping at right edge preserves width & height
  const clamped = translateCropRectAndPoints({ x: 510, y: 10, width: 80, height: 60 }, undefined, 25, -20, 0, 595, 842);
  assert.deepEqual(clamped.rect, { x: 515, y: 0, width: 80, height: 60 });

  // Under 90deg clockwise rotation, moving visually down (screenDy=+10) moves PDF x=+10,
  // and moving visually right (screenDx=+10) moves PDF y=-10
  const rotatedDown = translateCropRectAndPoints(rect, undefined, 0, 10, 90, 595, 842);
  assert.deepEqual(rotatedDown.rect, { x: 110, y: 120, width: 80, height: 60 });
  const rotatedRight = translateCropRectAndPoints(rect, undefined, 10, 0, 90, 595, 842);
  assert.deepEqual(rotatedRight.rect, { x: 100, y: 110, width: 80, height: 60 });
});

test('buildDuplicatedCropBatch duplicates multiple selected crops with unique names, offsets, and scaled points', () => {
  const c1: CropRegion = {
    id: 'c1',
    pageNumber: 1,
    indexOnPage: 1,
    name: 'صورة 001',
    shape: 'rect',
    rect: { x: 50, y: 60, width: 100, height: 80 },
    dpi: 300,
    format: 'png',
    jpegQuality: 0.92,
    transparentBackground: false,
    outputWidthPx: 417,
    outputHeightPx: 333,
    estimatedBytes: 1000,
    status: 'ready',
    createdAt: 1,
    updatedAt: 1,
  };
  const c2: CropRegion = {
    id: 'c2',
    pageNumber: 1,
    indexOnPage: 2,
    name: 'صورة 002',
    shape: 'polygon',
    rect: { x: 510, y: 760, width: 80, height: 80 },
    points: [
      { x: 510, y: 760 },
      { x: 590, y: 760 },
      { x: 550, y: 840 },
    ],
    dpi: 150,
    format: 'jpeg',
    jpegQuality: 0.85,
    transparentBackground: false,
    outputWidthPx: 167,
    outputHeightPx: 167,
    estimatedBytes: 500,
    status: 'ready',
    createdAt: 2,
    updatedAt: 2,
  };

  const dupes = buildDuplicatedCropBatch(
    [c1, c2],
    [c1, c2],
    { 1: { widthPt: 595, heightPt: 842 } },
    'sequential',
    'ar',
    12345
  );

  assert.equal(dupes.length, 2);
  assert.notEqual(dupes[0].id, c1.id);
  assert.notEqual(dupes[1].id, c2.id);
  assert.notEqual(dupes[0].id, dupes[1].id);
  assert.equal(dupes[0].name, 'صورة 003');
  assert.equal(dupes[1].name, 'صورة 004');
  assert.equal(dupes[0].indexOnPage, 3);
  assert.equal(dupes[1].indexOnPage, 4);
  assert.deepEqual(dupes[0].rect, { x: 64, y: 74, width: 100, height: 80 });
  // Clamped near bottom-right corner without shrinking width/height
  assert.deepEqual(dupes[1].rect, { x: 515, y: 762, width: 80, height: 80 });
  assert.deepEqual(dupes[1].points, [
    { x: 515, y: 762 },
    { x: 595, y: 762 },
    { x: 555, y: 842 },
  ]);
  assert.equal(dupes[1].format, 'jpeg');
  assert.equal(dupes[1].dpi, 150);
});

test('applyBatchDpiAndFormat updates DPI, format, pixel dimensions, and estimates for all crops', () => {
  const c1: CropRegion = {
    id: 'c1',
    pageNumber: 1,
    indexOnPage: 1,
    name: 'صورة 001',
    shape: 'rect',
    rect: { x: 10, y: 20, width: 72, height: 72 },
    dpi: 300,
    format: 'png',
    jpegQuality: 0.92,
    transparentBackground: false,
    outputWidthPx: 300,
    outputHeightPx: 300,
    estimatedBytes: 1000,
    status: 'ready',
    createdAt: 1,
    updatedAt: 1,
  };
  const c2: CropRegion = {
    ...c1,
    id: 'c2',
    indexOnPage: 2,
    name: 'صورة 002',
    rect: { x: 100, y: 120, width: 144, height: 72 },
    dpi: 150,
    format: 'webp',
    outputWidthPx: 300,
    outputHeightPx: 150,
  };

  const updated = applyBatchDpiAndFormat([c1, c2], 600, 'jpeg', 9999);
  assert.equal(updated.length, 2);
  assert.equal(updated[0].dpi, 600);
  assert.equal(updated[0].format, 'jpeg');
  assert.equal(updated[0].outputWidthPx, 600);
  assert.equal(updated[0].outputHeightPx, 600);
  assert.equal(updated[1].dpi, 600);
  assert.equal(updated[1].format, 'jpeg');
  assert.equal(updated[1].outputWidthPx, 1200);
  assert.equal(updated[1].outputHeightPx, 600);
  assert.deepEqual(updated[0].rect, c1.rect);
  assert.equal(updated[0].name, c1.name);
  assert.equal(updated[0].status, 'edited');
  assert.equal(updated[0].updatedAt, 9999);

  // Clamping out-of-range DPI
  const clamped = applyBatchDpiAndFormat([c1], 5000, 'tiff', 10000);
  assert.equal(clamped[0].dpi, 2400);
  assert.equal(clamped[0].format, 'tiff');
});
