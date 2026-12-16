import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, Check, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import { CropRegion, CropShape, PdfPoint, PdfRect, ResizeHandle, UiLang } from '../types/crop';
import {
  clampRectToPage,
  computeOutputPixelSize,
  pdfRectToScreenRect,
  scalePointsIntoRect,
  screenDeltaToPdfDelta,
  transformRectByHandle,
} from '../utils/cropMath';
import {
  extractCropFromPdf,
  getPageDimensions,
  PdfDocumentProxy,
  renderPageToCanvas,
} from '../utils/pdfEngine';
import {
  computePinchZoom,
  computeZoomScrollOffset,
  getTouchDistance,
  getTouchMidpoint,
  isDoubleTapMatch,
  TapRecord,
} from '../utils/touchGestures';
import { t } from '../utils/i18n';

interface CropEditorModalProps {
  lang: UiLang;
  pdfDoc: PdfDocumentProxy;
  crop: CropRegion;
  crops?: CropRegion[];
  onSelectCrop?: (crop: CropRegion) => void;
  onApply: (updated: {
    rect: PdfRect;
    points?: PdfPoint[];
    shape: CropShape;
    dpi: number;
    transparentBackground: boolean;
    thumbnailDataUrl: string;
    outputWidthPx: number;
    outputHeightPx: number;
    actualBytes: number;
  }) => void;
  onClose: () => void;
}

export const CropEditorModal: React.FC<CropEditorModalProps> = ({
  lang,
  pdfDoc,
  crop,
  crops = [],
  onSelectCrop,
  onApply,
  onClose,
}) => {
  const [draftRect, setDraftRect] = useState<PdfRect>(crop.rect);
  const [draftPoints, setDraftPoints] = useState<PdfPoint[] | undefined>(crop.points);
  const [draftShape, setDraftShape] = useState<CropShape>(crop.shape);
  const [draftDpi, setDraftDpi] = useState<number>(crop.dpi);
  const [draftTransparent, setDraftTransparent] = useState<boolean>(crop.transparentBackground);
  const [editorZoom, setEditorZoom] = useState<number>(0.85);
  const [pageSize, setPageSize] = useState<{ widthPt: number; heightPt: number }>({
    widthPt: 595,
    heightPt: 842,
  });

  const [previewUrl, setPreviewUrl] = useState<string>(crop.thumbnailDataUrl || '');
  const [previewStats, setPreviewStats] = useState<{
    widthPx: number;
    heightPx: number;
    bytes: number;
  }>({
    widthPx: crop.outputWidthPx,
    heightPx: crop.outputHeightPx,
    bytes: crop.actualBytes ?? crop.estimatedBytes,
  });
  const [isExtracting, setIsExtracting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const editorScrollRef = useRef<HTMLDivElement | null>(null);
  const isModalMultiTouchRef = useRef<boolean>(false);
  type ModalHandleDrag = {
    handle: ResizeHandle;
    startScreen: PdfPoint;
    initialRect: PdfRect;
    initialPoints?: PdfPoint[];
  };
  const [handleDrag, setHandleDrag] = useState<ModalHandleDrag | null>(null);
  const handleDragRef = useRef<ModalHandleDrag | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const rafDragRef = useRef<number | null>(null);
  const latestDragClientRef = useRef<PdfPoint | null>(null);
  const editorZoomRef = useRef(editorZoom);
  editorZoomRef.current = editorZoom;
  const pageSizeRef = useRef(pageSize);
  pageSizeRef.current = pageSize;
  const draftShapeRef = useRef(draftShape);
  draftShapeRef.current = draftShape;

  // Sync editor draft state whenever user navigates to a different cropped image
  useEffect(() => {
    setDraftRect(crop.rect);
    setDraftPoints(crop.points);
    setDraftShape(crop.shape);
    setDraftDpi(crop.dpi);
    setDraftTransparent(crop.transparentBackground);
    setPreviewUrl(crop.thumbnailDataUrl || '');
    setPreviewStats({
      widthPx: crop.outputWidthPx,
      heightPx: crop.outputHeightPx,
      bytes: crop.actualBytes ?? crop.estimatedBytes,
    });
    setHandleDrag(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crop.id]);

  useEffect(() => {
    let active = true;
    getPageDimensions(pdfDoc, crop.pageNumber).then((dims) => {
      if (active) setPageSize({ widthPt: dims.widthPt, heightPt: dims.heightPt });
    });
    return () => {
      active = false;
    };
  }, [pdfDoc, crop.pageNumber]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const controller = new AbortController();
    renderPageToCanvas(
      pdfDoc,
      crop.pageNumber,
      editorZoom,
      0,
      canvas,
      Math.min(window.devicePixelRatio || 1, 2),
      controller.signal
    ).catch(() => {});
    return () => {
      controller.abort();
    };
  }, [pdfDoc, crop.pageNumber, editorZoom]);

  // Re-extract high-DPI preview directly from original PDF only after handle drag finishes
  useEffect(() => {
    if (handleDrag) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsExtracting(true);
      try {
        const res = await extractCropFromPdf(pdfDoc, {
          ...crop,
          rect: draftRect,
          points: draftPoints,
          shape: draftShape,
          dpi: draftDpi,
          transparentBackground: draftTransparent,
        });
        if (!cancelled) {
          setPreviewUrl(res.dataUrl);
          setPreviewStats({
            widthPx: res.widthPx,
            heightPx: res.heightPx,
            bytes: res.bytes,
          });
        }
      } catch {
        // ignore intermediate cancel
      } finally {
        if (!cancelled) setIsExtracting(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pdfDoc, crop, draftRect, draftPoints, draftShape, draftDpi, draftTransparent, handleDrag]);

  const cssW = pageSize.widthPt * editorZoom;
  const cssH = pageSize.heightPt * editorZoom;
  const sr = pdfRectToScreenRect(draftRect, editorZoom, 0, pageSize.widthPt, pageSize.heightPt);

  const releaseModalCapture = () => {
    activePointerIdRef.current = null;
  };

  const applyDragAtClient = (drag: ModalHandleDrag, clientX: number, clientY: number) => {
    const dx = clientX - drag.startScreen.x;
    const dy = clientY - drag.startScreen.y;
    const deltaPdf = screenDeltaToPdfDelta(dx, dy, editorZoomRef.current, 0);
    const nextRect = transformRectByHandle(
      drag.initialRect,
      drag.handle,
      deltaPdf,
      pageSizeRef.current.widthPt,
      pageSizeRef.current.heightPt,
      draftShapeRef.current === 'circle'
    );
    const nextPts = drag.initialPoints
      ? scalePointsIntoRect(drag.initialPoints, drag.initialRect, nextRect)
      : undefined;
    setDraftRect(nextRect);
    setDraftPoints(nextPts);
  };

  const endModalDrag = (clientX?: number, clientY?: number) => {
    if (rafDragRef.current !== null) {
      window.cancelAnimationFrame(rafDragRef.current);
      rafDragRef.current = null;
    }
    const drag = handleDragRef.current;
    if (drag && clientX !== undefined && clientY !== undefined) {
      applyDragAtClient(drag, clientX, clientY);
    }
    handleDragRef.current = null;
    latestDragClientRef.current = null;
    setHandleDrag(null);
    releaseModalCapture();
  };

  const isDraggingModalHandle = Boolean(handleDrag);
  useEffect(() => {
    if (!isDraggingModalHandle) return;

    const flush = () => {
      rafDragRef.current = null;
      const drag = handleDragRef.current;
      const pt = latestDragClientRef.current;
      if (!drag || !pt) return;
      applyDragAtClient(drag, pt.x, pt.y);
    };

    const onWinMove = (ev: PointerEvent) => {
      if (activePointerIdRef.current !== null && ev.pointerId !== activePointerIdRef.current) return;
      latestDragClientRef.current = { x: ev.clientX, y: ev.clientY };
      if (rafDragRef.current === null) {
        rafDragRef.current = window.requestAnimationFrame(flush);
      }
    };

    const onWinUp = (ev: PointerEvent) => {
      if (activePointerIdRef.current !== null && ev.pointerId !== activePointerIdRef.current) return;
      endModalDrag(ev.clientX, ev.clientY);
    };

    const onWinCancel = () => {
      endModalDrag();
    };

    window.addEventListener('pointermove', onWinMove, { passive: true });
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinCancel);
    window.addEventListener('blur', onWinCancel);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinCancel);
      window.removeEventListener('blur', onWinCancel);
    };
  }, [isDraggingModalHandle]);

  // Pinch-to-zoom, 2-finger pan, and double-tap zoom toggle inside CropEditorModal
  useEffect(() => {
    const container = editorScrollRef.current;
    if (!container) return;

    let lastTap: TapRecord | null = null;
    let tapStart: { x: number; y: number; time: number; moved: boolean } | null = null;
    let pinch: {
      startDist: number;
      startZoom: number;
      lastZoom: number;
      lastMidX: number;
      lastMidY: number;
    } | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1 && !isModalMultiTouchRef.current) {
        const target = e.target as HTMLElement | null;
        if (target?.closest?.('[data-handle]')) {
          tapStart = null;
          return;
        }
        tapStart = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          time: Date.now(),
          moved: false,
        };
        return;
      }
      if (e.touches.length >= 2) {
        isModalMultiTouchRef.current = true;
        tapStart = null;
        lastTap = null;
        if (handleDragRef.current) {
          endModalDrag();
        }
        if (e.cancelable) e.preventDefault();
        const p1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        const p2 = { x: e.touches[1].clientX, y: e.touches[1].clientY };
        const startDist = Math.max(10, getTouchDistance(p1, p2));
        const mid = getTouchMidpoint(p1, p2);
        const startZoom = editorZoomRef.current;
        pinch = {
          startDist,
          startZoom,
          lastZoom: startZoom,
          lastMidX: mid.x,
          lastMidY: mid.y,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1 && tapStart) {
        if (Math.hypot(e.touches[0].clientX - tapStart.x, e.touches[0].clientY - tapStart.y) > 10) {
          tapStart.moved = true;
        }
        return;
      }
      if (e.touches.length >= 2 && pinch) {
        if (e.cancelable) e.preventDefault();
        const p1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        const p2 = { x: e.touches[1].clientX, y: e.touches[1].clientY };
        const dist = Math.max(10, getTouchDistance(p1, p2));
        const mid = getTouchMidpoint(p1, p2);

        container.scrollLeft -= mid.x - pinch.lastMidX;
        container.scrollTop -= mid.y - pinch.lastMidY;
        pinch.lastMidX = mid.x;
        pinch.lastMidY = mid.y;

        if (Math.abs(dist - pinch.startDist) > 6) {
          const nextZoom = computePinchZoom(pinch.startZoom, pinch.startDist, dist, 0.4, 4);
          if (Math.abs(nextZoom - pinch.lastZoom) >= 0.01) {
            const rect = container.getBoundingClientRect();
            container.scrollLeft = computeZoomScrollOffset(
              container.scrollLeft,
              mid.x - rect.left,
              pinch.lastZoom,
              nextZoom
            );
            container.scrollTop = computeZoomScrollOffset(
              container.scrollTop,
              mid.y - rect.top,
              pinch.lastZoom,
              nextZoom
            );
            pinch.lastZoom = nextZoom;
            setEditorZoom(nextZoom);
          }
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length > 0) return;
      const wasMulti = isModalMultiTouchRef.current;
      isModalMultiTouchRef.current = false;
      pinch = null;
      if (!wasMulti && tapStart && !tapStart.moved && Date.now() - tapStart.time < 280 && e.changedTouches.length > 0) {
        const t0 = e.changedTouches[0];
        const tap = { time: Date.now(), x: t0.clientX, y: t0.clientY };
        if (isDoubleTapMatch(lastTap, tap, 340, 32)) {
          if (e.cancelable) e.preventDefault();
          lastTap = null;
          setEditorZoom((z) => (z > 1.25 ? 0.85 : 1.6));
        } else {
          lastTap = tap;
        }
      }
      tapStart = null;
    };

    const onTouchCancel = () => {
      isModalMultiTouchRef.current = false;
      pinch = null;
      tapStart = null;
    };

    container.addEventListener('touchstart', onTouchStart, { passive: false });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: false });
    container.addEventListener('touchcancel', onTouchCancel);
    return () => {
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  const startDrag = (e: React.PointerEvent, handle: ResizeHandle) => {
    if (e.pointerType === 'touch' && isModalMultiTouchRef.current) return;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    const nextDrag: ModalHandleDrag = {
      handle,
      startScreen: { x: e.clientX, y: e.clientY },
      initialRect: draftRect,
      initialPoints: draftPoints,
    };
    handleDragRef.current = nextDrag;
    setHandleDrag(nextDrag);
  };

  const updateNumericRect = (patch: Partial<PdfRect>) => {
    const next = clampRectToPage(
      { ...draftRect, ...patch },
      pageSize.widthPt,
      pageSize.heightPt,
      4
    );
    if (draftPoints) {
      setDraftPoints(scalePointsIntoRect(draftPoints, draftRect, next));
    }
    setDraftRect(next);
  };

  const handleReset = () => {
    setDraftRect(crop.rect);
    setDraftPoints(crop.points);
    setDraftShape(crop.shape);
    setDraftDpi(crop.dpi);
    setDraftTransparent(crop.transparentBackground);
  };

  const handleConfirm = async () => {
    setIsExtracting(true);
    try {
      const res = await extractCropFromPdf(pdfDoc, {
        ...crop,
        rect: draftRect,
        points: draftPoints,
        shape: draftShape,
        dpi: draftDpi,
        transparentBackground: draftTransparent,
      });
      onApply({
        rect: draftRect,
        points: draftPoints,
        shape: draftShape,
        dpi: draftDpi,
        transparentBackground: draftTransparent,
        thumbnailDataUrl: res.thumbnailDataUrl,
        outputWidthPx: res.widthPx,
        outputHeightPx: res.heightPx,
        actualBytes: res.bytes,
      });
    } finally {
      setIsExtracting(false);
    }
  };

  const handles: { id: ResizeHandle; cx: number; cy: number; cursor: string; isCorner: boolean }[] = [
    { id: 'n', cx: sr.x + sr.width / 2, cy: sr.y, cursor: 'ns-resize', isCorner: false },
    { id: 'e', cx: sr.x + sr.width, cy: sr.y + sr.height / 2, cursor: 'ew-resize', isCorner: false },
    { id: 's', cx: sr.x + sr.width / 2, cy: sr.y + sr.height, cursor: 'ns-resize', isCorner: false },
    { id: 'w', cx: sr.x, cy: sr.y + sr.height / 2, cursor: 'ew-resize', isCorner: false },
    { id: 'nw', cx: sr.x, cy: sr.y, cursor: 'nwse-resize', isCorner: true },
    { id: 'ne', cx: sr.x + sr.width, cy: sr.y, cursor: 'nesw-resize', isCorner: true },
    { id: 'se', cx: sr.x + sr.width, cy: sr.y + sr.height, cursor: 'nwse-resize', isCorner: true },
    { id: 'sw', cx: sr.x, cy: sr.y + sr.height, cursor: 'nesw-resize', isCorner: true },
  ];
  const minModalDim = Math.min(sr.width, sr.height);
  const isModalCoarse =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const fullModalHit = isModalCoarse ? 28 : 22;
  const edgeModalHit = minModalDim < 48 ? Math.max(10, Math.floor(minModalDim * 0.42)) : fullModalHit;
  const cornerModalHit = minModalDim < 48 ? Math.max(12, Math.floor(minModalDim * 0.52)) : fullModalHit;

  const livePx = computeOutputPixelSize(draftRect, draftDpi);
  const currentCropIndex = crops.findIndex((c) => c.id === crop.id);
  const canNavigate = crops.length > 0 && currentCropIndex >= 0 && !!onSelectCrop;
  const hasPrevCrop = canNavigate && currentCropIndex > 0;
  const hasNextCrop = canNavigate && currentCropIndex < crops.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'editorTitle')}
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-6xl h-[94dvh] sm:h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 sm:gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {t(lang, 'editorTitle')} — {crop.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {t(lang, 'filterPage')} {crop.pageNumber} · {livePx.widthPx} × {livePx.heightPx} px · {draftDpi} DPI
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canNavigate && (
              <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1 bg-slate-50 dark:bg-slate-800/60">
                <button
                  type="button"
                  onClick={() => hasPrevCrop && onSelectCrop!(crops[currentCropIndex - 1])}
                  disabled={!hasPrevCrop}
                  aria-label={t(lang, 'prevCrop')}
                  title={t(lang, 'prevCrop')}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5 rtl:rotate-0 ltr:rotate-180" />
                  <span className="hidden sm:inline">{t(lang, 'prevCrop')}</span>
                </button>
                <span className="px-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {currentCropIndex + 1} / {crops.length}
                </span>
                <button
                  type="button"
                  onClick={() => hasNextCrop && onSelectCrop!(crops[currentCropIndex + 1])}
                  disabled={!hasNextCrop}
                  aria-label={t(lang, 'nextCrop')}
                  title={t(lang, 'nextCrop')}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                >
                  <span className="hidden sm:inline">{t(lang, 'nextCrop')}</span>
                  <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-0 ltr:rotate-180" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={t(lang, 'close')}
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Numeric & Shape Controls Bar */}
        <div className="px-3 sm:px-5 py-2 sm:py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center gap-2 sm:gap-3 text-xs shrink-0 max-h-28 sm:max-h-none overflow-y-auto">
          <div className="flex items-center gap-1.5">
            <label className="text-slate-500">{t(lang, 'boundsX')}</label>
            <input
              type="number"
              value={Math.round(draftRect.x)}
              onChange={(e) => updateNumericRect({ x: Number(e.target.value) })}
              className="w-16 font-mono px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-slate-500">{t(lang, 'boundsY')}</label>
            <input
              type="number"
              value={Math.round(draftRect.y)}
              onChange={(e) => updateNumericRect({ y: Number(e.target.value) })}
              className="w-16 font-mono px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-slate-500">{t(lang, 'boundsW')}</label>
            <input
              type="number"
              min={4}
              value={Math.round(draftRect.width)}
              onChange={(e) => updateNumericRect({ width: Math.max(4, Number(e.target.value)) })}
              className="w-16 font-mono px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-slate-500">{t(lang, 'boundsH')}</label>
            <input
              type="number"
              min={4}
              value={Math.round(draftRect.height)}
              onChange={(e) => updateNumericRect({ height: Math.max(4, Number(e.target.value)) })}
              className="w-16 font-mono px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>

          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />

          <div className="flex items-center gap-1.5">
            <label className="text-slate-500">{t(lang, 'shapeLabel')}</label>
            <select
              value={draftShape}
              onChange={(e) => setDraftShape(e.target.value as CropShape)}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="rect">{t(lang, 'toolRect')}</option>
              <option value="circle">{t(lang, 'toolCircle')}</option>
              <option value="ellipse">{t(lang, 'toolEllipse')}</option>
              {(draftPoints && draftPoints.length >= 3) && (
                <>
                  <option value="polygon">{t(lang, 'toolPolygon')}</option>
                  <option value="freeform">{t(lang, 'toolFreeform')}</option>
                </>
              )}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label className="text-slate-500">{t(lang, 'dpiLabel')}</label>
            <select
              value={draftDpi}
              onChange={(e) => setDraftDpi(Number(e.target.value))}
              className="font-mono px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {[150, 300, 600, 1200].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={draftTransparent}
              onChange={(e) => setDraftTransparent(e.target.checked)}
            />
            <span>{t(lang, 'transparentBg')}</span>
          </label>
        </div>

        {/* Split Comparison Body */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0 overflow-y-auto lg:overflow-hidden divide-y lg:divide-y-0 lg:divide-x lg:rtl:divide-x-reverse divide-slate-200 dark:divide-slate-800">
          {/* Left: Original Page Context with Handles */}
          <div className="flex flex-col min-h-[240px] lg:min-h-0 min-w-0 overflow-hidden">
            <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs shrink-0">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {t(lang, 'originalContext')}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEditorZoom((z) => Math.max(0.4, +(z - 0.2).toFixed(2)))}
                  aria-label={t(lang, 'zoomOut')}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono tabular-nums px-1.5">
                  {Math.round(editorZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setEditorZoom((z) => Math.min(4, +(z + 0.2).toFixed(2)))}
                  aria-label={t(lang, 'zoomIn')}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div ref={editorScrollRef} className="flex-1 overflow-auto bg-slate-200/70 dark:bg-slate-950 p-5 flex">
              <div
                className="relative m-auto bg-white shadow border border-slate-300 dark:border-slate-700 shrink-0"
                style={{ width: `${cssW}px`, height: `${cssH}px` }}
              >
                <canvas ref={canvasRef} className="block" />
                <svg
                  ref={svgRef}
                  style={{ direction: 'ltr' }}
                  width={cssW}
                  height={cssH}
                  onPointerUp={(e) => handleDragRef.current && endModalDrag(e.clientX, e.clientY)}
                  onPointerCancel={() => endModalDrag()}
                  className="absolute inset-0 overflow-visible select-none touch-none"
                >
                  {/* Dim outside crop */}
                  <rect
                    x={sr.x}
                    y={sr.y}
                    width={sr.width}
                    height={sr.height}
                    fill="rgba(37, 99, 235, 0.14)"
                    stroke="#2563eb"
                    strokeWidth={2}
                    style={{ cursor: 'move' }}
                    onPointerDown={(e) => startDrag(e, 'move')}
                  />
                  {handles.map((h) => {
                    const hit = h.isCorner ? cornerModalHit : edgeModalHit;
                    return (
                      <g key={h.id} data-handle={h.id}>
                        <rect
                          x={h.cx - hit / 2}
                          y={h.cy - hit / 2}
                          width={hit}
                          height={hit}
                          fill="transparent"
                          style={{ cursor: h.cursor }}
                          onPointerDown={(e) => startDrag(e, h.id)}
                        />
                        <rect
                          x={h.cx - 5}
                          y={h.cy - 5}
                          width={10}
                          height={10}
                          rx={1.5}
                          fill="#ffffff"
                          stroke="#2563eb"
                          strokeWidth={2}
                          pointerEvents="none"
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>

          {/* Right: Live Re-extracted Output */}
          <div className="flex flex-col min-h-[220px] lg:min-h-0 min-w-0 overflow-hidden">
            <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {t(lang, 'extractedPreview')}
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {previewStats.widthPx} × {previewStats.heightPx} px
              </span>
            </div>
            <div className="flex-1 overflow-auto checkerboard-bg p-3 sm:p-6 flex items-center justify-center relative">
              {isExtracting && (
                <div className="absolute top-3 end-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-900/80 text-white text-xs">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>{t(lang, 'loadingPage')}</span>
                </div>
              )}
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt={crop.name}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-full object-contain shadow border border-slate-300/60 dark:border-slate-700/60"
                />
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t(lang, 'resetEdit')}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t(lang, 'cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isExtracting}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t(lang, 'applyEdit')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
