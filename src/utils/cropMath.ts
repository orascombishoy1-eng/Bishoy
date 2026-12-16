import {
  CropRegion,
  CropSettings,
  CropShape,
  ExportFormat,
  PageRotation,
  PdfPoint,
  PdfRect,
  ResizeHandle,
} from '../types/crop';

/**
 * Converts a point from screen/canvas CSS pixels (relative to the rendered page canvas top-left)
 * into canonical unrotated PDF page points (72 DPI).
 */
export function screenToPdfPoint(
  screenPt: PdfPoint,
  scale: number,
  displayRotation: PageRotation,
  pdfWidthPt: number,
  pdfHeightPt: number
): PdfPoint {
  const sx = screenPt.x / scale;
  const sy = screenPt.y / scale;
  switch (displayRotation) {
    case 90:
      return {
        x: clamp(sy, 0, pdfWidthPt),
        y: clamp(pdfHeightPt - sx, 0, pdfHeightPt),
      };
    case 180:
      return {
        x: clamp(pdfWidthPt - sx, 0, pdfWidthPt),
        y: clamp(pdfHeightPt - sy, 0, pdfHeightPt),
      };
    case 270:
      return {
        x: clamp(pdfWidthPt - sy, 0, pdfWidthPt),
        y: clamp(sx, 0, pdfHeightPt),
      };
    case 0:
    default:
      return {
        x: clamp(sx, 0, pdfWidthPt),
        y: clamp(sy, 0, pdfHeightPt),
      };
  }
}

/**
 * Converts a point in canonical unrotated PDF page points (72 DPI)
 * into screen/canvas CSS pixels for the current scale and displayRotation.
 */
export function pdfToScreenPoint(
  pdfPt: PdfPoint,
  scale: number,
  displayRotation: PageRotation,
  pdfWidthPt: number,
  pdfHeightPt: number
): PdfPoint {
  switch (displayRotation) {
    case 90:
      return {
        x: (pdfHeightPt - pdfPt.y) * scale,
        y: pdfPt.x * scale,
      };
    case 180:
      return {
        x: (pdfWidthPt - pdfPt.x) * scale,
        y: (pdfHeightPt - pdfPt.y) * scale,
      };
    case 270:
      return {
        x: pdfPt.y * scale,
        y: (pdfWidthPt - pdfPt.x) * scale,
      };
    case 0:
    default:
      return {
        x: pdfPt.x * scale,
        y: pdfPt.y * scale,
      };
  }
}

export function pdfRectToScreenRect(
  rect: PdfRect,
  scale: number,
  displayRotation: PageRotation,
  pdfWidthPt: number,
  pdfHeightPt: number
): PdfRect {
  const p1 = pdfToScreenPoint({ x: rect.x, y: rect.y }, scale, displayRotation, pdfWidthPt, pdfHeightPt);
  const p2 = pdfToScreenPoint(
    { x: rect.x + rect.width, y: rect.y + rect.height },
    scale,
    displayRotation,
    pdfWidthPt,
    pdfHeightPt
  );
  const minX = Math.min(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const maxX = Math.max(p1.x, p2.x);
  const maxY = Math.max(p1.y, p2.y);
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function screenDeltaToPdfDelta(
  dx: number,
  dy: number,
  scale: number,
  displayRotation: PageRotation
): PdfPoint {
  const ux = dx / scale;
  const uy = dy / scale;
  switch (displayRotation) {
    case 90:
      return { x: uy, y: -ux };
    case 180:
      return { x: -ux, y: -uy };
    case 270:
      return { x: -uy, y: ux };
    case 0:
    default:
      return { x: ux, y: uy };
  }
}

export function clamp(val: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(val, min), max);
}

export function clampRectToPage(
  rect: PdfRect,
  pageWidthPt: number,
  pageHeightPt: number,
  minSizePt = 2
): PdfRect {
  const w = clamp(rect.width, minSizePt, pageWidthPt);
  const h = clamp(rect.height, minSizePt, pageHeightPt);
  const x = clamp(rect.x, 0, pageWidthPt - w);
  const y = clamp(rect.y, 0, pageHeightPt - h);
  return { x, y, width: w, height: h };
}

export function normalizeDragRect(
  startPt: PdfPoint,
  currentPt: PdfPoint,
  pageWidthPt: number,
  pageHeightPt: number,
  aspectRatio?: number | null
): PdfRect {
  const dx = currentPt.x - startPt.x;
  const dy = currentPt.y - startPt.y;
  let width = Math.abs(dx);
  let height = Math.abs(dy);

  if (aspectRatio && aspectRatio > 0) {
    if (width / Math.max(height, 0.0001) > aspectRatio) {
      height = width / aspectRatio;
    } else {
      width = height * aspectRatio;
    }
    // Constrain within page bounds from startPt in drag direction
    const maxW = dx >= 0 ? pageWidthPt - startPt.x : startPt.x;
    const maxH = dy >= 0 ? pageHeightPt - startPt.y : startPt.y;
    if (width > maxW) {
      width = maxW;
      height = width / aspectRatio;
    }
    if (height > maxH) {
      height = maxH;
      width = height * aspectRatio;
    }
  }

  const x = dx >= 0 ? startPt.x : startPt.x - width;
  const y = dy >= 0 ? startPt.y : startPt.y - height;

  return {
    x: clamp(x, 0, pageWidthPt),
    y: clamp(y, 0, pageHeightPt),
    width: clamp(width, 0, pageWidthPt),
    height: clamp(height, 0, pageHeightPt),
  };
}

export function createFixedDimensionRect(
  centerPt: PdfPoint,
  targetWidthPx: number,
  targetHeightPx: number,
  dpi: number,
  pageWidthPt: number,
  pageHeightPt: number
): PdfRect {
  const safeDpi = Math.max(1, dpi);
  const widthPt = Math.min(pageWidthPt, Math.max(2, (targetWidthPx * 72) / safeDpi));
  const heightPt = Math.min(pageHeightPt, Math.max(2, (targetHeightPx * 72) / safeDpi));
  const x = clamp(centerPt.x - widthPt / 2, 0, pageWidthPt - widthPt);
  const y = clamp(centerPt.y - heightPt / 2, 0, pageHeightPt - heightPt);
  return { x, y, width: widthPt, height: heightPt };
}

export function computePointsBoundingBox(points: PdfPoint[]): PdfRect {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

export function transformRectByHandle(
  initialRect: PdfRect,
  handle: ResizeHandle,
  deltaPdf: PdfPoint,
  pageWidthPt: number,
  pageHeightPt: number,
  lockAspectRatio = false,
  minSizePt = 4
): PdfRect {
  if (handle === 'move') {
    return {
      x: clamp(initialRect.x + deltaPdf.x, 0, pageWidthPt - initialRect.width),
      y: clamp(initialRect.y + deltaPdf.y, 0, pageHeightPt - initialRect.height),
      width: initialRect.width,
      height: initialRect.height,
    };
  }

  const left = initialRect.x;
  const top = initialRect.y;
  const right = initialRect.x + initialRect.width;
  const bottom = initialRect.y + initialRect.height;

  if (!lockAspectRatio) {
    let x = left;
    let y = top;
    let width = initialRect.width;
    let height = initialRect.height;

    if (handle.includes('w')) {
      const newX = clamp(left + deltaPdf.x, 0, right - minSizePt);
      width = right - newX;
      x = newX;
    }
    if (handle.includes('e')) {
      const newRight = clamp(right + deltaPdf.x, left + minSizePt, pageWidthPt);
      width = newRight - left;
    }
    if (handle.includes('n')) {
      const newY = clamp(top + deltaPdf.y, 0, bottom - minSizePt);
      height = bottom - newY;
      y = newY;
    }
    if (handle.includes('s')) {
      const newBottom = clamp(bottom + deltaPdf.y, top + minSizePt, pageHeightPt);
      height = newBottom - top;
    }

    return clampRectToPage({ x, y, width, height }, pageWidthPt, pageHeightPt, minSizePt);
  }

  const ratio = initialRect.width / Math.max(initialRect.height, 0.0001);
  const anchorLeft = handle.includes('w') ? right : left;
  const anchorTop = handle.includes('n') ? bottom : top;
  const maxW = handle.includes('w') ? right : pageWidthPt - left;
  const maxH = handle.includes('n') ? bottom : pageHeightPt - top;

  const minWFromH = minSizePt * ratio;
  const minW = Math.min(maxW, Math.max(minSizePt, minWFromH));
  const minH = minW / ratio;

  let width = initialRect.width;
  let height = initialRect.height;

  if (handle === 'n' || handle === 's') {
    const rawH = handle === 'n' ? initialRect.height - deltaPdf.y : initialRect.height + deltaPdf.y;
    height = clamp(rawH, minH, maxH);
    width = height * ratio;
    if (width > maxW) {
      width = maxW;
      height = width / ratio;
    }
  } else if (handle === 'e' || handle === 'w') {
    const rawW = handle === 'w' ? initialRect.width - deltaPdf.x : initialRect.width + deltaPdf.x;
    width = clamp(rawW, minW, maxW);
    height = width / ratio;
    if (height > maxH) {
      height = maxH;
      width = height * ratio;
    }
  } else {
    const rawW = handle.includes('w') ? initialRect.width - deltaPdf.x : initialRect.width + deltaPdf.x;
    const rawH = handle.includes('n') ? initialRect.height - deltaPdf.y : initialRect.height + deltaPdf.y;
    const candW = clamp(rawW, minW, maxW);
    const candH = clamp(rawH, minH, maxH);
    const relX = Math.abs(deltaPdf.x) / Math.max(initialRect.width, 1);
    const relY = Math.abs(deltaPdf.y) / Math.max(initialRect.height, 1);
    if (relX >= relY) {
      width = candW;
      height = width / ratio;
    } else {
      height = candH;
      width = height * ratio;
    }
    if (width > maxW) {
      width = maxW;
      height = width / ratio;
    }
    if (height > maxH) {
      height = maxH;
      width = height * ratio;
    }
    if (width < minW) {
      width = minW;
      height = width / ratio;
    }
    if (height < minH) {
      height = minH;
      width = height * ratio;
    }
  }

  const x = handle.includes('w') ? anchorLeft - width : anchorLeft;
  const y = handle.includes('n') ? anchorTop - height : anchorTop;

  return {
    x: clamp(x, 0, Math.max(0, pageWidthPt - width)),
    y: clamp(y, 0, Math.max(0, pageHeightPt - height)),
    width,
    height,
  };
}

export function scalePointsIntoRect(
  points: PdfPoint[],
  fromRect: PdfRect,
  toRect: PdfRect
): PdfPoint[] {
  const safeFromW = Math.max(fromRect.width, 0.0001);
  const safeFromH = Math.max(fromRect.height, 0.0001);
  return points.map((p) => ({
    x: toRect.x + ((p.x - fromRect.x) / safeFromW) * toRect.width,
    y: toRect.y + ((p.y - fromRect.y) / safeFromH) * toRect.height,
  }));
}

export function computeOutputPixelSize(rect: PdfRect, dpi: number): { widthPx: number; heightPx: number } {
  const scale = dpi / 72;
  return {
    widthPx: Math.max(1, Math.round(rect.width * scale)),
    heightPx: Math.max(1, Math.round(rect.height * scale)),
  };
}

export function estimateFileSizeBytes(
  widthPx: number,
  heightPx: number,
  format: ExportFormat,
  jpegQuality = 0.92
): number {
  const rawRgba = widthPx * heightPx * 4;
  switch (format) {
    case 'tiff':
      return rawRgba + 256; // Uncompressed lossless RGBA TIFF
    case 'png':
      return Math.max(512, Math.round(rawRgba * 0.28));
    case 'webp':
      return Math.max(512, Math.round(rawRgba * (0.04 + jpegQuality * 0.08)));
    case 'jpeg':
    default:
      return Math.max(512, Math.round(rawRgba * (0.05 + jpegQuality * 0.11)));
  }
}

export function parseAspectRatio(preset: string, customW = 1, customH = 1): number | null {
  if (preset === 'custom') {
    return customW > 0 && customH > 0 ? customW / customH : 1;
  }
  const parts = preset.split(':').map(Number);
  if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) {
    return parts[0] / parts[1];
  }
  return null;
}

export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned.length > 0 ? cleaned : 'crop';
}

export function resolveUniqueFilename(
  baseName: string,
  ext: string,
  usedNames: Set<string>
): string {
  const safeBase = sanitizeFileName(baseName);
  let candidate = `${safeBase}.${ext}`;
  let counter = 1;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${safeBase}_${String(counter).padStart(2, '0')}.${ext}`;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export function parsePageRange(input: string, maxPage: number): number[] {
  const pages = new Set<number>();
  const parts = input.split(/[,،\s]+/).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-');
      const start = Math.max(1, parseInt(startStr, 10));
      const end = Math.min(maxPage, parseInt(endStr, 10));
      if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end) {
        for (let p = start; p <= end; p++) pages.add(p);
      }
    } else {
      const p = parseInt(part, 10);
      if (!Number.isNaN(p) && p >= 1 && p <= maxPage) {
        pages.add(p);
      }
    }
  }
  return Array.from(pages).sort((a, b) => a - b);
}

/**
 * Pure pixel-scanning heuristic to detect non-white content bounding box or trim whitespace margins
 * from an RGBA ImageData buffer (rendered preview of a PDF page).
 */
export function detectContentRectFromRgba(
  rgba: Uint8ClampedArray,
  imgWidth: number,
  imgHeight: number,
  pageWidthPt: number,
  pageHeightPt: number,
  whiteThreshold = 244,
  paddingPt = 8
): PdfRect | null {
  let minX = imgWidth;
  let minY = imgHeight;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < imgHeight; y++) {
    const rowOffset = y * imgWidth * 4;
    for (let x = 0; x < imgWidth; x++) {
      const idx = rowOffset + x * 4;
      const a = rgba[idx + 3];
      if (a < 15) continue;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      if (r < whiteThreshold || g < whiteThreshold || b < whiteThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;

  const scaleX = pageWidthPt / imgWidth;
  const scaleY = pageHeightPt / imgHeight;

  return clampRectToPage(
    {
      x: minX * scaleX - paddingPt,
      y: minY * scaleY - paddingPt,
      width: (maxX - minX + 1) * scaleX + paddingPt * 2,
      height: (maxY - minY + 1) * scaleY + paddingPt * 2,
    },
    pageWidthPt,
    pageHeightPt
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildShapeDisplayName(shape: CropShape, index: number, lang: 'ar' | 'en'): string {
  const num = String(index).padStart(3, '0');
  if (lang === 'ar') {
    return `صورة ${num}`;
  }
  return `Image ${num}`;
}

export function toggleCropSelection(
  currentIds: string[],
  targetId: string,
  multiSelect: boolean
): string[] {
  if (!multiSelect) {
    return [targetId];
  }
  if (currentIds.includes(targetId)) {
    return currentIds.filter((id) => id !== targetId);
  }
  return [...currentIds, targetId];
}

export function translateCropRectAndPoints(
  rect: PdfRect,
  points: PdfPoint[] | undefined,
  screenDx: number,
  screenDy: number,
  displayRotation: PageRotation,
  pageWidthPt: number,
  pageHeightPt: number
): { rect: PdfRect; points?: PdfPoint[] } {
  const deltaPdf = screenDeltaToPdfDelta(screenDx, screenDy, 1, displayRotation);
  const nextRect: PdfRect = {
    x: clamp(rect.x + deltaPdf.x, 0, Math.max(0, pageWidthPt - rect.width)),
    y: clamp(rect.y + deltaPdf.y, 0, Math.max(0, pageHeightPt - rect.height)),
    width: rect.width,
    height: rect.height,
  };
  const nextPoints = points ? scalePointsIntoRect(points, rect, nextRect) : undefined;
  return { rect: nextRect, points: nextPoints };
}

export function buildDuplicatedCropBatch(
  existingCrops: CropRegion[],
  targets: CropRegion[],
  pageDimsMap: Record<number, { widthPt: number; heightPt: number }>,
  namingPattern: CropSettings['namingPattern'],
  lang: 'ar' | 'en',
  now = Date.now(),
  offsetPt = 14
): CropRegion[] {
  if (targets.length === 0) return [];

  const pageCounts = new Map<number, number>();
  for (const c of existingCrops) {
    pageCounts.set(c.pageNumber, (pageCounts.get(c.pageNumber) || 0) + 1);
  }
  let globalNum = existingCrops.length;

  return targets.map((src, idx) => {
    const dims = pageDimsMap[src.pageNumber] || { widthPt: 595, heightPt: 842 };
    const offsetRect = clampRectToPage(
      { ...src.rect, x: src.rect.x + offsetPt, y: src.rect.y + offsetPt },
      dims.widthPt,
      dims.heightPt
    );
    const offsetPoints = src.points
      ? scalePointsIntoRect(src.points, src.rect, offsetRect)
      : undefined;

    const indexOnPage = (pageCounts.get(src.pageNumber) || 0) + 1;
    pageCounts.set(src.pageNumber, indexOnPage);
    globalNum += 1;

    const defaultName =
      namingPattern === 'page_crop'
        ? `${lang === 'ar' ? 'صفحة' : 'P'}${src.pageNumber}_${String(indexOnPage).padStart(2, '0')}`
        : buildShapeDisplayName(src.shape, globalNum, lang);

    const px = computeOutputPixelSize(offsetRect, src.dpi);
    const est = estimateFileSizeBytes(px.widthPx, px.heightPx, src.format, src.jpegQuality);

    return {
      ...src,
      id: `crop_${now}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      indexOnPage,
      name: defaultName,
      rect: offsetRect,
      points: offsetPoints,
      outputWidthPx: px.widthPx,
      outputHeightPx: px.heightPx,
      estimatedBytes: est,
      actualBytes: undefined,
      thumbnailDataUrl: undefined,
      status: 'processing',
      createdAt: now,
      updatedAt: now,
    };
  });
}

export function applyBatchDpiAndFormat(
  crops: CropRegion[],
  dpi: number,
  format: ExportFormat,
  now = Date.now()
): CropRegion[] {
  const safeDpi = Math.round(clamp(Number.isFinite(dpi) ? dpi : 300, 72, 2400));
  return crops.map((crop) => {
    const px = computeOutputPixelSize(crop.rect, safeDpi);
    const est = estimateFileSizeBytes(px.widthPx, px.heightPx, format, crop.jpegQuality);
    return {
      ...crop,
      dpi: safeDpi,
      format,
      outputWidthPx: px.widthPx,
      outputHeightPx: px.heightPx,
      estimatedBytes: est,
      status: 'edited',
      updatedAt: now,
    };
  });
}
