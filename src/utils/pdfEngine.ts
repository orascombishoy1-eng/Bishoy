import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { CropRegion, ExportFormat, PageRotation, PdfRect } from '../types/crop';
import { computeOutputPixelSize, detectContentRectFromRgba } from './cropMath';
import { encodeRgbaToTiff, injectPngDpi } from './tiffEncoder';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfDocumentProxy = pdfjsLib.PDFDocumentProxy;
export type PdfPageProxy = pdfjsLib.PDFPageProxy;

export interface PageDimensions {
  widthPt: number;
  heightPt: number;
  naturalRotate: number;
}

const MAX_CANVAS_DIM = 16384;

export async function loadPdfDocument(
  data: Uint8Array,
  onProgress?: (loaded: number, total: number) => void
): Promise<PdfDocumentProxy> {
  // Always clone buffer so PDF.js worker transfer never detaches caller's Uint8Array
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    cMapPacked: true,
    enableXfa: false,
  });
  if (onProgress) {
    loadingTask.onProgress = (p: { loaded: number; total: number }) => {
      onProgress(p.loaded, p.total || data.byteLength);
    };
  }
  return await loadingTask.promise;
}

export async function getPageDimensions(
  pdfDoc: PdfDocumentProxy,
  pageNumber: number
): Promise<PageDimensions> {
  const page = await pdfDoc.getPage(pageNumber);
  const vp = page.getViewport({ scale: 1 });
  return {
    widthPt: vp.width,
    heightPt: vp.height,
    naturalRotate: page.rotate || 0,
  };
}

export async function renderPageToCanvas(
  pdfDoc: PdfDocumentProxy,
  pageNumber: number,
  scale: number,
  displayRotation: PageRotation,
  canvas: HTMLCanvasElement,
  dpr = Math.min(window.devicePixelRatio || 1, 2),
  signal?: AbortSignal
): Promise<{ widthCss: number; heightCss: number; widthPt: number; heightPt: number; cancel: () => void }> {
  let activeTask: { cancel: () => void } | null = null;
  let cancelled = Boolean(signal?.aborted);

  const onAbort = () => {
    cancelled = true;
    activeTask?.cancel();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const page = await pdfDoc.getPage(pageNumber);
  if (cancelled) {
    signal?.removeEventListener('abort', onAbort);
    throw new DOMException('Aborted', 'AbortError');
  }

  const effectiveDpr = scale > 2 ? Math.min(dpr, 1.5) : dpr;
  const unrotatedVp = page.getViewport({ scale: 1 });
  const totalRotation = ((page.rotate || 0) + displayRotation) % 360;
  const cssViewport = page.getViewport({ scale, rotation: totalRotation });
  const renderViewport = page.getViewport({ scale: scale * effectiveDpr, rotation: totalRotation });

  const targetW = Math.max(1, Math.floor(renderViewport.width));
  const targetH = Math.max(1, Math.floor(renderViewport.height));

  // Keep existing bitmap smoothly scaled to target CSS bounds while offscreen render completes
  canvas.style.width = `${cssViewport.width}px`;
  canvas.style.height = `${cssViewport.height}px`;

  const offscreen = document.createElement('canvas');
  offscreen.width = targetW;
  offscreen.height = targetH;

  const renderTask = page.render({
    canvas: offscreen,
    viewport: renderViewport,
    background: '#ffffff',
  });
  activeTask = renderTask;

  try {
    await renderTask.promise;
    if (!cancelled) {
      if (canvas.width !== targetW) canvas.width = targetW;
      if (canvas.height !== targetH) canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(offscreen, 0, 0);
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
    offscreen.width = 0;
    offscreen.height = 0;
  }

  return {
    widthCss: cssViewport.width,
    heightCss: cssViewport.height,
    widthPt: unrotatedVp.width,
    heightPt: unrotatedVp.height,
    cancel: onAbort,
  };
}

export async function renderPageThumbnail(
  pdfDoc: PdfDocumentProxy,
  pageNumber: number,
  maxDimension = 180
): Promise<string> {
  const page = await pdfDoc.getPage(pageNumber);
  const vp1 = page.getViewport({ scale: 1 });
  const scale = Math.min(maxDimension / vp1.width, maxDimension / vp1.height, 1);
  const vp = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));

  await page.render({
    canvas,
    viewport: vp,
    background: '#ffffff',
  }).promise;

  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

export async function autoDetectPageContent(
  pdfDoc: PdfDocumentProxy,
  pageNumber: number
): Promise<PdfRect | null> {
  const page = await pdfDoc.getPage(pageNumber);
  const vp1 = page.getViewport({ scale: 1 });
  const scanScale = Math.min(1.5, 900 / Math.max(vp1.width, vp1.height));
  const vp = page.getViewport({ scale: scanScale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));

  await page.render({
    canvas,
    viewport: vp,
    background: '#ffffff',
  }).promise;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const rect = detectContentRectFromRgba(
    imgData.data,
    canvas.width,
    canvas.height,
    vp1.width,
    vp1.height,
    244,
    8
  );
  canvas.width = 0;
  canvas.height = 0;
  return rect;
}

export interface ExtractedCropResult {
  blob: Blob;
  dataUrl: string;
  thumbnailDataUrl: string;
  widthPx: number;
  heightPx: number;
  bytes: number;
  effectiveDpi: number;
}

function buildThumbnailFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  maxDim = 240,
  preserveAlpha = false
): string {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ratio = Math.min(1, maxDim / Math.max(w, h));
  const tw = Math.max(1, Math.round(w * ratio));
  const th = Math.max(1, Math.round(h * ratio));

  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = tw;
  thumbCanvas.height = th;
  const tCtx = thumbCanvas.getContext('2d');
  if (tCtx) {
    tCtx.imageSmoothingEnabled = true;
    tCtx.imageSmoothingQuality = 'high';
    if (!preserveAlpha) {
      tCtx.fillStyle = '#ffffff';
      tCtx.fillRect(0, 0, tw, th);
    }
    tCtx.drawImage(sourceCanvas, 0, 0, tw, th);
  }
  const url = preserveAlpha
    ? thumbCanvas.toDataURL('image/png')
    : thumbCanvas.toDataURL('image/jpeg', 0.82);
  thumbCanvas.width = 0;
  thumbCanvas.height = 0;
  return url;
}

function applyShapeMask(
  canvas: HTMLCanvasElement,
  crop: CropRegion,
  scale: number,
  fillExteriorWhite: boolean
) {
  if (crop.shape === 'rect') return;
  const w = canvas.width;
  const h = canvas.height;
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mCtx = maskCanvas.getContext('2d');
  if (!mCtx) return;

  mCtx.fillStyle = '#000000';
  mCtx.beginPath();
  if (crop.shape === 'circle' || crop.shape === 'ellipse') {
    mCtx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if ((crop.shape === 'polygon' || crop.shape === 'freeform') && crop.points && crop.points.length >= 3) {
    crop.points.forEach((pt, idx) => {
      const lx = (pt.x - crop.rect.x) * scale;
      const ly = (pt.y - crop.rect.y) * scale;
      if (idx === 0) mCtx.moveTo(lx, ly);
      else mCtx.lineTo(lx, ly);
    });
    mCtx.closePath();
  } else {
    mCtx.rect(0, 0, w, h);
  }
  mCtx.fill();

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(maskCanvas, 0, 0);
  if (fillExteriorWhite) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  maskCanvas.width = 0;
  maskCanvas.height = 0;
}

async function canvasToFormatBlob(
  canvas: HTMLCanvasElement,
  format: ExportFormat,
  dpi: number,
  jpegQuality: number
): Promise<Blob> {
  if (format === 'tiff') {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const tiffBytes = encodeRgbaToTiff(imgData.data, canvas.width, canvas.height, dpi);
    return new Blob([tiffBytes.buffer as ArrayBuffer], { type: 'image/tiff' });
  }

  const mime =
    format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  const quality = format === 'png' ? undefined : jpegQuality;

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode image'));
      },
      mime,
      quality
    );
  });

  if (format === 'png') {
    const arr = new Uint8Array(await rawBlob.arrayBuffer());
    const withDpi = injectPngDpi(arr, dpi);
    return new Blob([withDpi.buffer as ArrayBuffer], { type: 'image/png' });
  }

  return rawBlob;
}

export async function extractCropFromPdf(
  pdfDoc: PdfDocumentProxy,
  crop: CropRegion,
  overrideOptions?: {
    dpi?: number;
    format?: ExportFormat;
    jpegQuality?: number;
    transparentBackground?: boolean;
  }
): Promise<ExtractedCropResult> {
  const requestedDpi = overrideOptions?.dpi ?? crop.dpi;
  const format = overrideOptions?.format ?? crop.format;
  const jpegQuality = overrideOptions?.jpegQuality ?? crop.jpegQuality;
  const transparentBackground = overrideOptions?.transparentBackground ?? crop.transparentBackground;

  const page = await pdfDoc.getPage(crop.pageNumber);
  const rawSize = computeOutputPixelSize(crop.rect, requestedDpi);

  // Respect browser max canvas limit while preserving exact aspect ratio
  let effectiveDpi = requestedDpi;
  let outW = rawSize.widthPx;
  let outH = rawSize.heightPx;
  if (outW > MAX_CANVAS_DIM || outH > MAX_CANVAS_DIM) {
    const factor = Math.min(MAX_CANVAS_DIM / outW, MAX_CANVAS_DIM / outH);
    outW = Math.max(1, Math.floor(outW * factor));
    outH = Math.max(1, Math.floor(outH * factor));
    effectiveDpi = Math.max(72, Math.round(requestedDpi * factor));
  }

  const scale = effectiveDpi / 72;
  const viewport = page.getViewport({
    scale,
    offsetX: -crop.rect.x * scale,
    offsetY: -crop.rect.y * scale,
  });

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;

  const useTransparentCanvas = transparentBackground && format !== 'jpeg';
  await page.render({
    canvas,
    viewport,
    intent: 'print',
    background: useTransparentCanvas ? 'rgba(0,0,0,0)' : '#ffffff',
  }).promise;

  // Apply non-rectangular shape mask cleanly
  applyShapeMask(canvas, crop, scale, format === 'jpeg');

  const blob = await canvasToFormatBlob(canvas, format, effectiveDpi, jpegQuality);
  const preserveThumbAlpha = useTransparentCanvas || (crop.shape !== 'rect' && format !== 'jpeg');
  const thumbnailDataUrl = buildThumbnailFromCanvas(canvas, 240, preserveThumbAlpha);
  // Preview data URL for editor modal (avoid creating giant base64 strings for huge TIFFs)
  const previewDataUrl =
    format === 'tiff'
      ? canvas.toDataURL('image/png')
      : await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || thumbnailDataUrl));
          reader.readAsDataURL(blob);
        });

  canvas.width = 0;
  canvas.height = 0;

  return {
    blob,
    dataUrl: previewDataUrl,
    thumbnailDataUrl,
    widthPx: outW,
    heightPx: outH,
    bytes: blob.size,
    effectiveDpi,
  };
}

/**
 * Lightweight thumbnail extractor capped to a small preview canvas so resizing or enlarging crops
 * at high DPI (300-1200 DPI) never stalls the UI thread.
 */
export async function extractCropThumbnail(
  pdfDoc: PdfDocumentProxy,
  crop: CropRegion,
  maxPreviewDim = 320
): Promise<{ thumbnailDataUrl: string; widthPx: number; heightPx: number }> {
  const page = await pdfDoc.getPage(crop.pageNumber);
  const fullPx = computeOutputPixelSize(crop.rect, crop.dpi);
  const safeW = Math.max(1, crop.rect.width);
  const safeH = Math.max(1, crop.rect.height);
  const previewScale = Math.min(4, maxPreviewDim / Math.max(safeW, safeH));
  const outW = Math.max(1, Math.round(safeW * previewScale));
  const outH = Math.max(1, Math.round(safeH * previewScale));

  const viewport = page.getViewport({
    scale: previewScale,
    offsetX: -crop.rect.x * previewScale,
    offsetY: -crop.rect.y * previewScale,
  });

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;

  const useTransparentCanvas = crop.transparentBackground && crop.format !== 'jpeg';
  await page.render({
    canvas,
    viewport,
    intent: 'display',
    background: useTransparentCanvas ? 'rgba(0,0,0,0)' : '#ffffff',
  }).promise;

  applyShapeMask(canvas, crop, previewScale, crop.format === 'jpeg');
  const preserveThumbAlpha = useTransparentCanvas || (crop.shape !== 'rect' && crop.format !== 'jpeg');
  const thumbnailDataUrl = buildThumbnailFromCanvas(canvas, 240, preserveThumbAlpha);

  canvas.width = 0;
  canvas.height = 0;

  return {
    thumbnailDataUrl,
    widthPx: fullPx.widthPx,
    heightPx: fullPx.heightPx,
  };
}
