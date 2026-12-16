import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  X,
  MousePointer,
  Hand,
  Square,
  Lasso,
  Pentagon,
  Circle,
  RectangleHorizontal,
  Ratio,
  Ruler,
  ZoomIn,
  ZoomOut,
  FileText,
  ScrollText,
  PanelLeft,
  Table2,
  PanelTopClose,
  PanelTopOpen,
  Copy,
  Grid,
  Crosshair,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  CropRegion,
  CropSettings,
  CropShape,
  CropTool,
  PageRotation,
  PdfPoint,
  PdfRect,
  ResizeHandle,
  UiLang,
  ViewMode,
} from '../types/crop';
import {
  computeOutputPixelSize,
  computePointsBoundingBox,
  createFixedDimensionRect,
  normalizeDragRect,
  parseAspectRatio,
  pdfRectToScreenRect,
  pdfToScreenPoint,
  scalePointsIntoRect,
  screenDeltaToPdfDelta,
  screenToPdfPoint,
  transformRectByHandle,
} from '../utils/cropMath';
import { clampContextMenuPosition } from '../utils/contextMenu';
import {
  computePinchZoom,
  computeZoomScrollOffset,
  detectMultiFingerSwipeDirection,
  getTouchDistance,
  getTouchMidpoint,
  isDoubleTapMatch,
  TapRecord,
} from '../utils/touchGestures';
import { PageDimensions, PdfDocumentProxy, renderPageToCanvas } from '../utils/pdfEngine';
import { t } from '../utils/i18n';

interface PdfViewportProps {
  lang: UiLang;
  pdfDoc: PdfDocumentProxy;
  pageCount: number;
  currentPage: number;
  zoom: number;
  viewMode: ViewMode;
  rotations: Record<number, PageRotation>;
  activeTool: CropTool;
  settings: CropSettings;
  crops: CropRegion[];
  selectedCropId: string | null;
  selectedCropIds: string[];
  highlightedCropId: string | null;
  proposedAutoCrop: { pageNumber: number; rect: PdfRect } | null;
  pageDimsMap?: Record<number, PageDimensions>;
  showThumbnails: boolean;
  showResults: boolean;
  toolbarsHidden: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onPageVisible: (page: number) => void;
  onPageChange?: (page: number) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onSelectCrop: (cropId: string | null) => void;
  onToggleSelectCrop: (cropId: string, multiSelect: boolean) => void;
  onSelectTool: (tool: CropTool) => void;
  onZoomChange: (zoom: number) => void;
  onFitPage: () => void;
  onFitWidth: () => void;
  onResetView: () => void;
  onToggleViewMode: () => void;
  onToggleThumbnails: () => void;
  onToggleResults: () => void;
  onToggleToolbars: () => void;
  onDuplicateSelectedCrop: () => void;
  onUpdateSettings: (patch: Partial<CropSettings>) => void;
  onCreateCrop: (payload: {
    pageNumber: number;
    shape: CropShape;
    rect: PdfRect;
    points?: PdfPoint[];
    aspectRatioLocked?: number | null;
  }) => void;
  onUpdateCropGeometry: (cropId: string, rect: PdfRect, points?: PdfPoint[]) => void;
  onBatchUpdateCropsGeometry: (
    updates: Array<{ id: string; rect: PdfRect; points?: PdfPoint[] }>
  ) => void;
  onAcceptAutoProposal: () => void;
  onDiscardAutoProposal: () => void;
  onPageDimensionsLoaded: (page: number, dims: PageDimensions) => void;
}

interface PageSurfaceProps {
  lang: UiLang;
  pdfDoc: PdfDocumentProxy;
  pageNumber: number;
  pageCount: number;
  initialDims?: PageDimensions;
  zoom: number;
  displayRotation: PageRotation;
  viewMode: ViewMode;
  activeTool: CropTool;
  settings: CropSettings;
  pageCrops: CropRegion[];
  selectedCropId: string | null;
  selectedCropIds: string[];
  highlightedCropId: string | null;
  proposedRect: PdfRect | null;
  isMultiTouchActiveRef: React.RefObject<boolean>;
  registerCancelDrags: (page: number, fn: (() => void) | null) => void;
  onSelectCrop: (cropId: string | null) => void;
  onToggleSelectCrop: (cropId: string, multiSelect: boolean) => void;
  onCreateCrop: PdfViewportProps['onCreateCrop'];
  onUpdateCropGeometry: PdfViewportProps['onUpdateCropGeometry'];
  onBatchUpdateCropsGeometry: PdfViewportProps['onBatchUpdateCropsGeometry'];
  onAcceptAutoProposal: () => void;
  onDiscardAutoProposal: () => void;
  onPageDimensionsLoaded: (page: number, dims: PageDimensions) => void;
  registerPageRef: (page: number, el: HTMLDivElement | null) => void;
  onStartPan: (e: React.PointerEvent) => void;
}

const EMPTY_CROPS: CropRegion[] = [];

const PageSurface: React.FC<PageSurfaceProps> = React.memo(({
  lang,
  pdfDoc,
  pageNumber,
  pageCount,
  initialDims,
  zoom,
  displayRotation,
  viewMode,
  activeTool,
  settings,
  pageCrops,
  selectedCropId,
  selectedCropIds,
  highlightedCropId,
  proposedRect,
  isMultiTouchActiveRef,
  registerCancelDrags,
  onSelectCrop,
  onToggleSelectCrop,
  onCreateCrop,
  onUpdateCropGeometry,
  onBatchUpdateCropsGeometry,
  onAcceptAutoProposal,
  onDiscardAutoProposal,
  onPageDimensionsLoaded,
  registerPageRef,
  onStartPan,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const onDimsRef = useRef(onPageDimensionsLoaded);
  onDimsRef.current = onPageDimensionsLoaded;
  const renderedDocRef = useRef<PdfDocumentProxy | null>(null);
  const renderedKeyRef = useRef<string | null>(null);
  const renderIndicatorTimerRef = useRef<number | null>(null);

  const [isNearViewport, setIsNearViewport] = useState(viewMode === 'single');
  const [isRendering, setIsRendering] = useState(false);
  const [pageSizePt, setPageSizePt] = useState<{ widthPt: number; heightPt: number }>(() =>
    initialDims
      ? { widthPt: initialDims.widthPt, heightPt: initialDims.heightPt }
      : { widthPt: 595, heightPt: 842 }
  );

  // Draft drawing states
  const [dragDraft, setDragDraft] = useState<{
    startPt: PdfPoint;
    rect: PdfRect;
    shape: CropShape;
  } | null>(null);
  const [freeformDraft, setFreeformDraft] = useState<PdfPoint[] | null>(null);
  const [polygonDraft, setPolygonDraft] = useState<PdfPoint[]>([]);
  const [hoverPdfPt, setHoverPdfPt] = useState<PdfPoint | null>(null);

  // Handle dragging existing crop (supports single resize/move or multi-crop group move)
  type HandleDragState = {
    crop: CropRegion;
    handle: ResizeHandle;
    startScreen: PdfPoint;
    previewRect: PdfRect;
    previewPoints?: PdfPoint[];
    groupPeers?: Record<string, { crop: CropRegion; previewRect: PdfRect; previewPoints?: PdfPoint[] }>;
  };
  const [handleDrag, setHandleDrag] = useState<HandleDragState | null>(null);

  // Mutable refs for rAF-coalesced 60fps dragging + guaranteed window cleanup
  const handleDragRef = useRef<HandleDragState | null>(null);
  const dragDraftRef = useRef<{ startPt: PdfPoint; rect: PdfRect; shape: CropShape } | null>(null);
  const freeformDraftRef = useRef<PdfPoint[] | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const rafDragRef = useRef<number | null>(null);
  const latestDragClientRef = useRef<PdfPoint | null>(null);
  const pageSizePtRef = useRef(pageSizePt);
  pageSizePtRef.current = pageSizePt;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const displayRotationRef = useRef(displayRotation);
  displayRotationRef.current = displayRotation;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;

  const selectedIdSet = useMemo(() => {
    const s = new Set(selectedCropIds);
    if (selectedCropId) s.add(selectedCropId);
    return s;
  }, [selectedCropIds, selectedCropId]);

  // Lazy visibility observation in continuous mode (preloads nearby pages smoothly, frees memory on large PDFs)
  useEffect(() => {
    if (viewMode === 'single') {
      setIsNearViewport(true);
      return;
    }
    const el = wrapperRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        setIsNearViewport(entries.some((e) => e.isIntersecting));
      },
      { rootMargin: '1400px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [viewMode]);

  // Clear hover guide coordinates immediately when guides are disabled
  useEffect(() => {
    if (!settings.showGuides && hoverPdfPt !== null) {
      setHoverPdfPt(null);
    }
  }, [settings.showGuides, hoverPdfPt]);

  // Render PDF page to canvas when visible or zoom/rotation changes (deduplicated & double-buffered)
  useEffect(() => {
    if (renderedDocRef.current !== pdfDoc) {
      renderedDocRef.current = pdfDoc;
      renderedKeyRef.current = null;
    }

    if (!isNearViewport) {
      // Only free off-screen bitmaps on larger multi-page PDFs so small/medium PDFs stay instant
      if (pageCount > 15 && canvasRef.current && canvasRef.current.width > 0) {
        canvasRef.current.width = 0;
        canvasRef.current.height = 0;
        renderedKeyRef.current = null;
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const renderKey = `${pageNumber}:${zoom}:${displayRotation}:${dpr}`;
    if (renderedKeyRef.current === renderKey && canvas.width > 0) {
      return;
    }

    const controller = new AbortController();
    if (renderIndicatorTimerRef.current) {
      window.clearTimeout(renderIndicatorTimerRef.current);
    }
    renderIndicatorTimerRef.current = window.setTimeout(() => {
      if (!controller.signal.aborted) setIsRendering(true);
    }, 250);

    renderPageToCanvas(pdfDoc, pageNumber, zoom, displayRotation, canvas, dpr, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        renderedKeyRef.current = renderKey;
        setPageSizePt((prev) =>
          prev.widthPt === res.widthPt && prev.heightPt === res.heightPt
            ? prev
            : { widthPt: res.widthPt, heightPt: res.heightPt }
        );
        onDimsRef.current(pageNumber, {
          widthPt: res.widthPt,
          heightPt: res.heightPt,
          naturalRotate: 0,
        });
        if (renderIndicatorTimerRef.current) {
          window.clearTimeout(renderIndicatorTimerRef.current);
          renderIndicatorTimerRef.current = null;
        }
        setIsRendering(false);
      })
      .catch(() => {
        if (renderIndicatorTimerRef.current) {
          window.clearTimeout(renderIndicatorTimerRef.current);
          renderIndicatorTimerRef.current = null;
        }
        if (!controller.signal.aborted) setIsRendering(false);
      });

    return () => {
      controller.abort();
      if (renderIndicatorTimerRef.current) {
        window.clearTimeout(renderIndicatorTimerRef.current);
        renderIndicatorTimerRef.current = null;
      }
    };
  }, [pdfDoc, pageNumber, pageCount, zoom, displayRotation, isNearViewport]);

  // Reset polygon draft if tool switches away or Escape pressed
  useEffect(() => {
    if (activeTool !== 'polygon') {
      setPolygonDraft([]);
    }
  }, [activeTool]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Enter' && activeTool === 'polygon' && polygonDraft.length >= 3) {
        e.preventDefault();
        commitPolygon();
      } else if (e.key === 'Escape' && polygonDraft.length > 0) {
        setPolygonDraft([]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const isRotated90 = displayRotation === 90 || displayRotation === 270;
  const cssWidth = (isRotated90 ? pageSizePt.heightPt : pageSizePt.widthPt) * zoom;
  const cssHeight = (isRotated90 ? pageSizePt.widthPt : pageSizePt.heightPt) * zoom;

  const releaseActiveCapture = useCallback(() => {
    activePointerIdRef.current = null;
  }, []);

  const cancelAllDrags = useCallback(() => {
    if (rafDragRef.current !== null) {
      window.cancelAnimationFrame(rafDragRef.current);
      rafDragRef.current = null;
    }
    latestDragClientRef.current = null;
    handleDragRef.current = null;
    dragDraftRef.current = null;
    freeformDraftRef.current = null;
    setHandleDrag(null);
    setDragDraft(null);
    setFreeformDraft(null);
    releaseActiveCapture();
  }, [releaseActiveCapture]);

  useEffect(() => {
    registerCancelDrags(pageNumber, cancelAllDrags);
    return () => registerCancelDrags(pageNumber, null);
  }, [pageNumber, registerCancelDrags, cancelAllDrags]);

  const computeHandleDragUpdate = useCallback(
    (drag: HandleDragState, clientX: number, clientY: number): HandleDragState => {
      const dx = clientX - drag.startScreen.x;
      const dy = clientY - drag.startScreen.y;
      const curZoom = zoomRef.current;
      const curRot = displayRotationRef.current;
      const curSize = pageSizePtRef.current;
      const curSettings = settingsRef.current;

      const deltaPdf = screenDeltaToPdfDelta(dx, dy, curZoom, curRot);
      const nextRect = transformRectByHandle(
        drag.crop.rect,
        drag.handle,
        deltaPdf,
        curSize.widthPt,
        curSize.heightPt,
        curSettings.lockAspectRatio || drag.crop.shape === 'circle'
      );
      const nextPoints = drag.crop.points
        ? scalePointsIntoRect(drag.crop.points, drag.crop.rect, nextRect)
        : undefined;

      let nextPeers = drag.groupPeers;
      if (drag.groupPeers) {
        nextPeers = {};
        for (const [peerId, peer] of Object.entries(drag.groupPeers)) {
          const pRect = transformRectByHandle(
            peer.crop.rect,
            'move',
            deltaPdf,
            curSize.widthPt,
            curSize.heightPt
          );
          const pPoints = peer.crop.points
            ? scalePointsIntoRect(peer.crop.points, peer.crop.rect, pRect)
            : undefined;
          nextPeers[peerId] = { crop: peer.crop, previewRect: pRect, previewPoints: pPoints };
        }
      }

      return { ...drag, previewRect: nextRect, previewPoints: nextPoints, groupPeers: nextPeers };
    },
    []
  );

  const getLocalScreenPtFromClient = useCallback((clientX: number, clientY: number): PdfPoint => {
    const curSize = pageSizePtRef.current;
    const curZoom = zoomRef.current;
    const curRot = displayRotationRef.current;
    const rot90 = curRot === 90 || curRot === 270;
    const w = (rot90 ? curSize.heightPt : curSize.widthPt) * curZoom;
    const h = (rot90 ? curSize.widthPt : curSize.heightPt) * curZoom;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.min(Math.max(clientX - rect.left, 0), w),
      y: Math.min(Math.max(clientY - rect.top, 0), h),
    };
  }, []);

  const getLocalScreenPt = (e: React.PointerEvent): PdfPoint =>
    getLocalScreenPtFromClient(e.clientX, e.clientY);

  const toPdfPt = (screenPt: PdfPoint) =>
    screenToPdfPoint(screenPt, zoom, displayRotation, pageSizePt.widthPt, pageSizePt.heightPt);

  const commitPolygon = () => {
    if (polygonDraft.length < 3) return;
    const bbox = computePointsBoundingBox(polygonDraft);
    if (bbox.width >= 3 && bbox.height >= 3) {
      onCreateCrop({
        pageNumber,
        shape: 'polygon',
        rect: bbox,
        points: polygonDraft,
      });
    }
    setPolygonDraft([]);
  };

  const getActiveAspectRatio = useCallback((): number | null => {
    const curTool = activeToolRef.current;
    const curSettings = settingsRef.current;
    if (curTool === 'circle') return 1;
    if (curTool === 'aspect') {
      return parseAspectRatio(
        curSettings.aspectRatioPreset,
        curSettings.customAspectW,
        curSettings.customAspectH
      );
    }
    if (curSettings.lockAspectRatio) {
      return parseAspectRatio(
        curSettings.aspectRatioPreset,
        curSettings.customAspectW,
        curSettings.customAspectH
      );
    }
    return null;
  }, []);

  const commitActiveInteraction = useCallback(
    (clientX?: number, clientY?: number) => {
      if (rafDragRef.current !== null) {
        window.cancelAnimationFrame(rafDragRef.current);
        rafDragRef.current = null;
      }

      const activeDrag = handleDragRef.current;
      if (activeDrag) {
        const finalDrag =
          clientX !== undefined && clientY !== undefined
            ? computeHandleDragUpdate(activeDrag, clientX, clientY)
            : activeDrag;
        handleDragRef.current = null;
        latestDragClientRef.current = null;
        setHandleDrag(null);
        releaseActiveCapture();

        const moved =
          Math.abs(finalDrag.previewRect.x - finalDrag.crop.rect.x) > 0.2 ||
          Math.abs(finalDrag.previewRect.y - finalDrag.crop.rect.y) > 0.2 ||
          Math.abs(finalDrag.previewRect.width - finalDrag.crop.rect.width) > 0.2 ||
          Math.abs(finalDrag.previewRect.height - finalDrag.crop.rect.height) > 0.2;

        if (finalDrag.groupPeers && Object.keys(finalDrag.groupPeers).length > 1) {
          const updates = Object.values(finalDrag.groupPeers)
            .filter(
              (p) =>
                Math.abs(p.previewRect.x - p.crop.rect.x) > 0.2 ||
                Math.abs(p.previewRect.y - p.crop.rect.y) > 0.2
            )
            .map((p) => ({
              id: p.crop.id,
              rect: p.previewRect,
              points: p.previewPoints,
            }));
          if (updates.length > 0) {
            onBatchUpdateCropsGeometry(updates);
          } else if (!moved) {
            onToggleSelectCrop(finalDrag.crop.id, false);
          }
        } else if (moved) {
          onUpdateCropGeometry(finalDrag.crop.id, finalDrag.previewRect, finalDrag.previewPoints);
        }
        return;
      }

      const activeFreeform = freeformDraftRef.current;
      if (activeFreeform) {
        freeformDraftRef.current = null;
        setFreeformDraft(null);
        releaseActiveCapture();
        if (activeFreeform.length >= 4) {
          const bbox = computePointsBoundingBox(activeFreeform);
          if (bbox.width >= 4 && bbox.height >= 4) {
            onCreateCrop({
              pageNumber,
              shape: 'freeform',
              rect: bbox,
              points: activeFreeform,
            });
          }
        }
        return;
      }

      const activeDraft = dragDraftRef.current;
      if (activeDraft) {
        let finalRect = activeDraft.rect;
        if (clientX !== undefined && clientY !== undefined) {
          const sPt = getLocalScreenPtFromClient(clientX, clientY);
          const pPt = screenToPdfPoint(
            sPt,
            zoomRef.current,
            displayRotationRef.current,
            pageSizePtRef.current.widthPt,
            pageSizePtRef.current.heightPt
          );
          if (activeToolRef.current === 'fixed') {
            finalRect = createFixedDimensionRect(
              pPt,
              settingsRef.current.fixedWidthPx,
              settingsRef.current.fixedHeightPx,
              settingsRef.current.defaultDpi,
              pageSizePtRef.current.widthPt,
              pageSizePtRef.current.heightPt
            );
          } else {
            finalRect = normalizeDragRect(
              activeDraft.startPt,
              pPt,
              pageSizePtRef.current.widthPt,
              pageSizePtRef.current.heightPt,
              getActiveAspectRatio()
            );
          }
        }
        dragDraftRef.current = null;
        latestDragClientRef.current = null;
        setDragDraft(null);
        releaseActiveCapture();
        if (finalRect.width >= 3 && finalRect.height >= 3) {
          onCreateCrop({
            pageNumber,
            shape: activeDraft.shape,
            rect: finalRect,
            aspectRatioLocked: getActiveAspectRatio(),
          });
        }
        return;
      }

      releaseActiveCapture();
    },
    [
      computeHandleDragUpdate,
      getActiveAspectRatio,
      getLocalScreenPtFromClient,
      onBatchUpdateCropsGeometry,
      onCreateCrop,
      onToggleSelectCrop,
      onUpdateCropGeometry,
      pageNumber,
      releaseActiveCapture,
    ]
  );

  // Keep window-level listeners active during any drag/draw so fast movement outside SVG never freezes or loses pointerup
  const isInteracting = Boolean(handleDrag || dragDraft || freeformDraft);
  useEffect(() => {
    if (!isInteracting) return;

    const flushMove = () => {
      rafDragRef.current = null;
      const pt = latestDragClientRef.current;
      if (!pt) return;

      if (handleDragRef.current) {
        const next = computeHandleDragUpdate(handleDragRef.current, pt.x, pt.y);
        handleDragRef.current = next;
        setHandleDrag(next);
        return;
      }

      const screenPt = getLocalScreenPtFromClient(pt.x, pt.y);
      const pdfPt = screenToPdfPoint(
        screenPt,
        zoomRef.current,
        displayRotationRef.current,
        pageSizePtRef.current.widthPt,
        pageSizePtRef.current.heightPt
      );

      if (freeformDraftRef.current) {
        const prevPts = freeformDraftRef.current;
        const last = prevPts[prevPts.length - 1];
        if (!last || Math.hypot(pdfPt.x - last.x, pdfPt.y - last.y) >= 2) {
          const nextPts = [...prevPts, pdfPt];
          freeformDraftRef.current = nextPts;
          setFreeformDraft(nextPts);
        }
        return;
      }

      if (dragDraftRef.current) {
        const prevDraft = dragDraftRef.current;
        const nextRect =
          activeToolRef.current === 'fixed'
            ? createFixedDimensionRect(
                pdfPt,
                settingsRef.current.fixedWidthPx,
                settingsRef.current.fixedHeightPx,
                settingsRef.current.defaultDpi,
                pageSizePtRef.current.widthPt,
                pageSizePtRef.current.heightPt
              )
            : normalizeDragRect(
                prevDraft.startPt,
                pdfPt,
                pageSizePtRef.current.widthPt,
                pageSizePtRef.current.heightPt,
                getActiveAspectRatio()
              );
        const nextDraft = { ...prevDraft, rect: nextRect };
        dragDraftRef.current = nextDraft;
        setDragDraft(nextDraft);
      }
    };

    const onWindowPointerMove = (ev: PointerEvent) => {
      if (activePointerIdRef.current !== null && ev.pointerId !== activePointerIdRef.current) {
        return;
      }
      latestDragClientRef.current = { x: ev.clientX, y: ev.clientY };
      if (rafDragRef.current === null) {
        rafDragRef.current = window.requestAnimationFrame(flushMove);
      }
    };

    const onWindowPointerUp = (ev: PointerEvent) => {
      if (activePointerIdRef.current !== null && ev.pointerId !== activePointerIdRef.current) {
        return;
      }
      commitActiveInteraction(ev.clientX, ev.clientY);
    };

    const onWindowCancel = () => {
      cancelAllDrags();
    };

    window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowCancel);
    window.addEventListener('blur', onWindowCancel);
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowCancel);
      window.removeEventListener('blur', onWindowCancel);
    };
  }, [
    isInteracting,
    cancelAllDrags,
    commitActiveInteraction,
    computeHandleDragUpdate,
    getActiveAspectRatio,
    getLocalScreenPtFromClient,
  ]);

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch' && isMultiTouchActiveRef.current) return;
    if (e.button === 1 || activeTool === 'pan') {
      onStartPan(e);
      return;
    }
    if (e.button !== 0) return;

    const screenPt = getLocalScreenPt(e);
    const pdfPt = toPdfPt(screenPt);

    if (activeTool === 'select') {
      if (!(e.ctrlKey || e.metaKey)) {
        onSelectCrop(null);
      }
      return;
    }

    if (activeTool === 'polygon') {
      if (polygonDraft.length >= 3) {
        const firstScreen = pdfToScreenPoint(
          polygonDraft[0],
          zoom,
          displayRotation,
          pageSizePt.widthPt,
          pageSizePt.heightPt
        );
        const dist = Math.hypot(screenPt.x - firstScreen.x, screenPt.y - firstScreen.y);
        if (dist <= 12) {
          commitPolygon();
          return;
        }
      }
      setPolygonDraft((prev) => [...prev, pdfPt]);
      return;
    }

    e.preventDefault();
    activePointerIdRef.current = e.pointerId;

    if (activeTool === 'freeform') {
      const pts = [pdfPt];
      freeformDraftRef.current = pts;
      setFreeformDraft(pts);
      return;
    }

    if (activeTool === 'fixed') {
      const fixedRect = createFixedDimensionRect(
        pdfPt,
        settings.fixedWidthPx,
        settings.fixedHeightPx,
        settings.defaultDpi,
        pageSizePt.widthPt,
        pageSizePt.heightPt
      );
      const next = {
        startPt: pdfPt,
        rect: fixedRect,
        shape: 'rect' as CropShape,
      };
      dragDraftRef.current = next;
      setDragDraft(next);
      return;
    }

    const shape: CropShape =
      activeTool === 'circle'
        ? 'circle'
        : activeTool === 'ellipse'
        ? 'ellipse'
        : 'rect';

    const next = {
      startPt: pdfPt,
      rect: { x: pdfPt.x, y: pdfPt.y, width: 0, height: 0 },
      shape,
    };
    dragDraftRef.current = next;
    setDragDraft(next);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (handleDragRef.current || dragDraftRef.current || freeformDraftRef.current) {
      return;
    }
    if (settings.showGuides) {
      const screenPt = getLocalScreenPt(e);
      setHoverPdfPt(toPdfPt(screenPt));
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (handleDragRef.current || dragDraftRef.current || freeformDraftRef.current) {
      commitActiveInteraction(e.clientX, e.clientY);
    }
  };

  const startHandleDrag = (
    e: React.PointerEvent,
    crop: CropRegion,
    handle: ResizeHandle
  ) => {
    if (e.pointerType === 'touch' && isMultiTouchActiveRef.current) return;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    if (!selectedIdSet.has(crop.id)) {
      onToggleSelectCrop(crop.id, false);
    }
    let groupPeers:
      | Record<string, { crop: CropRegion; previewRect: PdfRect; previewPoints?: PdfPoint[] }>
      | undefined;
    if (handle === 'move' && selectedIdSet.has(crop.id) && selectedIdSet.size > 1) {
      const peersOnPage = pageCrops.filter((c) => selectedIdSet.has(c.id));
      if (peersOnPage.length > 1) {
        groupPeers = {};
        for (const p of peersOnPage) {
          groupPeers[p.id] = { crop: p, previewRect: p.rect, previewPoints: p.points };
        }
      }
    }
    const nextDrag: HandleDragState = {
      crop,
      handle,
      startScreen: { x: e.clientX, y: e.clientY },
      previewRect: crop.rect,
      previewPoints: crop.points,
      groupPeers,
    };
    handleDragRef.current = nextDrag;
    setHandleDrag(nextDrag);
  };

  const renderShapeSvg = (
    shape: CropShape,
    rectPt: PdfRect,
    pointsPt: PdfPoint[] | undefined,
    stroke: string,
    fill: string,
    strokeDasharray?: string,
    strokeWidth = 2
  ) => {
    const sr = pdfRectToScreenRect(
      rectPt,
      zoom,
      displayRotation,
      pageSizePt.widthPt,
      pageSizePt.heightPt
    );
    if (shape === 'circle' || shape === 'ellipse') {
      return (
        <ellipse
          cx={sr.x + sr.width / 2}
          cy={sr.y + sr.height / 2}
          rx={sr.width / 2}
          ry={sr.height / 2}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
          fill={fill}
        />
      );
    }
    if ((shape === 'polygon' || shape === 'freeform') && pointsPt && pointsPt.length >= 2) {
      const ptsAttr = pointsPt
        .map((p) => {
          const sp = pdfToScreenPoint(p, zoom, displayRotation, pageSizePt.widthPt, pageSizePt.heightPt);
          return `${sp.x},${sp.y}`;
        })
        .join(' ');
      return (
        <polygon
          points={ptsAttr}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
          fill={fill}
        />
      );
    }
    return (
      <rect
        x={sr.x}
        y={sr.y}
        width={sr.width}
        height={sr.height}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        fill={fill}
      />
    );
  };

  const cursorClass =
    activeTool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'select'
      ? 'cursor-default'
      : 'cursor-crosshair';

  const activeRectForHud =
    handleDrag?.previewRect ||
    dragDraft?.rect ||
    (freeformDraft && freeformDraft.length >= 2 ? computePointsBoundingBox(freeformDraft) : null);

  const activePxHud = activeRectForHud
    ? computeOutputPixelSize(activeRectForHud, settings.defaultDpi)
    : null;

  return (
    <div
      ref={(el) => {
        wrapperRef.current = el;
        registerPageRef(pageNumber, el);
      }}
      data-page-number={pageNumber}
      className="relative mx-auto bg-white shadow-sm border border-slate-300 dark:border-slate-700 shrink-0 overflow-visible [contain:layout]"
      style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
    >
      <canvas
        ref={canvasRef}
        data-testid={`pdf-page-canvas-${pageNumber}`}
        className="block select-none bg-white"
      />

      {isRendering && (
        <div className="absolute top-2 end-2 px-2 py-1 rounded bg-slate-900/75 text-white text-[11px] font-medium pointer-events-none">
          {t(lang, 'loadingPage')}
        </div>
      )}

      {/* Interactive SVG Crop Overlay */}
      <svg
        ref={svgRef}
        style={{ direction: 'ltr' }}
        data-testid={`crop-overlay-${pageNumber}`}
        data-polygon-draft={activeTool === 'polygon' && polygonDraft.length > 0 ? 'true' : undefined}
        width={cssWidth}
        height={cssHeight}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerCancel={cancelAllDrags}
        onPointerLeave={() => setHoverPdfPt(null)}
        onDoubleClick={() => {
          if (activeTool === 'polygon' && polygonDraft.length >= 3) {
            commitPolygon();
          }
        }}
        className={`absolute inset-0 overflow-visible select-none touch-none ${cursorClass}`}
      >
        {/* Alignment Crosshair Guides */}
        {settings.showGuides && hoverPdfPt && !handleDrag && (
          (() => {
            const sp = pdfToScreenPoint(
              hoverPdfPt,
              zoom,
              displayRotation,
              pageSizePt.widthPt,
              pageSizePt.heightPt
            );
            return (
              <g pointerEvents="none" opacity={0.45}>
                <line x1={sp.x} y1={0} x2={sp.x} y2={cssHeight} stroke="#2563eb" strokeDasharray="4 4" strokeWidth={1} />
                <line x1={0} y1={sp.y} x2={cssWidth} y2={sp.y} stroke="#2563eb" strokeDasharray="4 4" strokeWidth={1} />
              </g>
            );
          })()
        )}

        {/* Existing Crops on this Page */}
        {pageCrops.map((crop) => {
          const isSelected = selectedIdSet.has(crop.id);
          const isHighlighted = crop.id === highlightedCropId;
          const peerPreview = handleDrag?.groupPeers?.[crop.id];
          const effectiveRect = peerPreview
            ? peerPreview.previewRect
            : handleDrag && handleDrag.crop.id === crop.id
            ? handleDrag.previewRect
            : crop.rect;
          const effectivePoints = peerPreview
            ? peerPreview.previewPoints
            : handleDrag && handleDrag.crop.id === crop.id
            ? handleDrag.previewPoints
            : crop.points;
          const sr = pdfRectToScreenRect(
            effectiveRect,
            zoom,
            displayRotation,
            pageSizePt.widthPt,
            pageSizePt.heightPt
          );

          const stroke = isHighlighted
            ? '#f59e0b'
            : isSelected
            ? '#2563eb'
            : '#0f766e';
          const fill = isSelected
            ? 'rgba(37, 99, 235, 0.14)'
            : 'rgba(15, 118, 110, 0.08)';

          // Render edge handles first and corners last so corner handles never lose hit priority on small crops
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
          const minDim = Math.min(sr.width, sr.height);
          const isCoarsePointer =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(pointer: coarse)').matches;
          const fullHit = isCoarsePointer ? 28 : 22;
          const edgeHitSize = minDim < 48 ? Math.max(10, Math.floor(minDim * 0.42)) : fullHit;
          const cornerHitSize = minDim < 48 ? Math.max(12, Math.floor(minDim * 0.52)) : fullHit;

          return (
            <g key={crop.id} data-crop-id={crop.id} data-selected={isSelected ? 'true' : 'false'}>
              {/* Interactive Body */}
              <g
                onPointerDown={(e) => {
                  if (e.button === 0 && (e.ctrlKey || e.metaKey)) {
                    e.stopPropagation();
                    e.preventDefault();
                    onToggleSelectCrop(crop.id, true);
                    return;
                  }
                  if (e.button !== 0 || activeTool === 'pan') return;
                  if (activeTool === 'select' || isSelected || e.altKey) {
                    startHandleDrag(e, crop, 'move');
                  }
                }}
                onClick={(e) => {
                  if (e.ctrlKey || e.metaKey || activeTool === 'select') {
                    e.stopPropagation();
                  }
                }}
                style={{ cursor: activeTool === 'select' || isSelected ? 'move' : 'inherit' }}
              >
                {renderShapeSvg(
                  crop.shape,
                  effectiveRect,
                  effectivePoints,
                  stroke,
                  fill,
                  undefined,
                  isSelected || isHighlighted ? 2.4 : 1.5
                )}
              </g>

              {/* Crop Name Tag */}
              <g pointerEvents="none">
                <rect
                  x={sr.x}
                  y={Math.max(0, sr.y - 20)}
                  width={Math.min(180, Math.max(64, crop.name.length * 7 + 16))}
                  height={18}
                  rx={3}
                  fill={isSelected ? '#2563eb' : '#0f172a'}
                  opacity={0.88}
                />
                <text
                  x={sr.x + 6}
                  y={Math.max(13, sr.y - 7)}
                  textAnchor="start"
                  fill="#ffffff"
                  fontSize="11"
                  fontFamily="var(--font-sans)"
                >
                  {crop.name}
                </text>
              </g>

              {/* Center Crosshair */}
              {isSelected && settings.showCenterCrosshair && (
                <g pointerEvents="none" stroke="#2563eb" strokeWidth={1}>
                  <line
                    x1={sr.x + sr.width / 2 - 6}
                    y1={sr.y + sr.height / 2}
                    x2={sr.x + sr.width / 2 + 6}
                    y2={sr.y + sr.height / 2}
                  />
                  <line
                    x1={sr.x + sr.width / 2}
                    y1={sr.y + sr.height / 2 - 6}
                    x2={sr.x + sr.width / 2}
                    y2={sr.y + sr.height / 2 + 6}
                  />
                </g>
              )}

              {/* 8 Resize Handles (edges first, corners last with adaptive hit targets) */}
              {isSelected &&
                selectedIdSet.size <= 1 &&
                handles.map((h) => {
                  const hit = h.isCorner ? cornerHitSize : edgeHitSize;
                  return (
                    <g key={h.id} data-handle={h.id}>
                      <rect
                        x={h.cx - hit / 2}
                        y={h.cy - hit / 2}
                        width={hit}
                        height={hit}
                        fill="transparent"
                        style={{ cursor: h.cursor }}
                        onPointerDown={(e) => startHandleDrag(e, crop, h.id)}
                      />
                      <rect
                        x={h.cx - 4.5}
                        y={h.cy - 4.5}
                        width={9}
                        height={9}
                        rx={1.5}
                        fill="#ffffff"
                        stroke="#2563eb"
                        strokeWidth={1.8}
                        pointerEvents="none"
                      />
                    </g>
                  );
                })}
            </g>
          );
        })}

        {/* Active Drag Draft */}
        {dragDraft &&
          dragDraft.rect.width > 0 &&
          renderShapeSvg(
            dragDraft.shape,
            dragDraft.rect,
            undefined,
            '#2563eb',
            'rgba(37, 99, 235, 0.14)',
            '5 3'
          )}

        {/* Active Freeform Draft */}
        {freeformDraft && freeformDraft.length >= 2 && (
          <polyline
            points={freeformDraft
              .map((p) => {
                const sp = pdfToScreenPoint(
                  p,
                  zoom,
                  displayRotation,
                  pageSizePt.widthPt,
                  pageSizePt.heightPt
                );
                return `${sp.x},${sp.y}`;
              })
              .join(' ')}
            fill="rgba(37, 99, 235, 0.12)"
            stroke="#2563eb"
            strokeWidth={2}
            strokeDasharray="4 2"
          />
        )}

        {/* Active Polygon Draft */}
        {polygonDraft.length > 0 && (
          <g pointerEvents="none">
            <polyline
              points={polygonDraft
                .map((p) => {
                  const sp = pdfToScreenPoint(
                    p,
                    zoom,
                    displayRotation,
                    pageSizePt.widthPt,
                    pageSizePt.heightPt
                  );
                  return `${sp.x},${sp.y}`;
                })
                .join(' ')}
              fill="rgba(37, 99, 235, 0.12)"
              stroke="#2563eb"
              strokeWidth={2}
            />
            {polygonDraft.map((p, idx) => {
              const sp = pdfToScreenPoint(
                p,
                zoom,
                displayRotation,
                pageSizePt.widthPt,
                pageSizePt.heightPt
              );
              return (
                <circle
                  key={idx}
                  cx={sp.x}
                  cy={sp.y}
                  r={idx === 0 ? 6 : 4}
                  fill={idx === 0 ? '#16a34a' : '#ffffff'}
                  stroke="#2563eb"
                  strokeWidth={2}
                />
              );
            })}
          </g>
        )}

        {/* Proposed Auto-Detected Region (Mandatory Preview Before Commit) */}
        {proposedRect &&
          renderShapeSvg(
            'rect',
            proposedRect,
            undefined,
            '#d97706',
            'rgba(217, 119, 6, 0.14)',
            '6 4',
            2.5
          )}
      </svg>

      {/* Live Dimension HUD during drawing/resizing */}
      {settings.showLiveDimensions && activeRectForHud && activePxHud && (
        <div className="absolute bottom-3 start-3 px-2.5 py-1 rounded bg-slate-900/90 text-white text-xs font-mono tabular-nums pointer-events-none shadow">
          {activePxHud.widthPx} × {activePxHud.heightPx} px · {settings.defaultDpi} DPI
        </div>
      )}

      {/* Polygon Helper Bar */}
      {activeTool === 'polygon' && polygonDraft.length > 0 && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 max-w-[calc(100%-16px)] w-max flex-wrap justify-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg rounded-lg px-3 py-1.5 flex items-center gap-2 sm:gap-3 text-xs z-20">
          <span className="text-slate-600 dark:text-slate-300">{t(lang, 'polygonHint')}</span>
          {polygonDraft.length >= 3 && (
            <button
              type="button"
              onClick={commitPolygon}
              className="px-2.5 py-1 rounded bg-blue-600 text-white font-semibold hover:bg-blue-700 whitespace-nowrap"
            >
              {t(lang, 'confirmPolygon')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPolygonDraft([])}
            className="px-2 py-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t(lang, 'cancel')}
          </button>
        </div>
      )}

      {/* Auto-Detect Preview Confirmation Banner */}
      {proposedRect && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 max-w-[calc(100%-16px)] w-max flex-wrap justify-center bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 shadow-lg rounded-lg px-3 py-2 flex items-center gap-2.5 sm:gap-3 text-xs z-30">
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              {t(lang, 'autoPreviewTitle')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {t(lang, 'autoPreviewDesc')}
            </div>
          </div>
          <button
            type="button"
            onClick={onAcceptAutoProposal}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700 whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{t(lang, 'acceptProposal')}</span>
          </button>
          <button
            type="button"
            onClick={onDiscardAutoProposal}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>{t(lang, 'discardProposal')}</span>
          </button>
        </div>
      )}
    </div>
  );
});

export const PdfViewport: React.FC<PdfViewportProps> = ({
  lang,
  pdfDoc,
  pageCount,
  currentPage,
  zoom,
  viewMode,
  rotations,
  activeTool,
  settings,
  crops,
  selectedCropId,
  selectedCropIds,
  highlightedCropId,
  proposedAutoCrop,
  pageDimsMap,
  showThumbnails,
  showResults,
  toolbarsHidden,
  canUndo = false,
  canRedo = false,
  scrollContainerRef,
  onPageVisible,
  onPageChange,
  onUndo,
  onRedo,
  onSelectCrop,
  onToggleSelectCrop,
  onSelectTool,
  onZoomChange,
  onFitPage,
  onFitWidth,
  onResetView,
  onToggleViewMode,
  onToggleThumbnails,
  onToggleResults,
  onToggleToolbars,
  onDuplicateSelectedCrop,
  onUpdateSettings,
  onCreateCrop,
  onUpdateCropGeometry,
  onBatchUpdateCropsGeometry,
  onAcceptAutoProposal,
  onDiscardAutoProposal,
  onPageDimensionsLoaded,
}) => {
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const pageCancelFnsRef = useRef<Map<number, () => void>>(new Map());
  const currentPageRef = useRef<number>(currentPage);
  currentPageRef.current = currentPage;
  const pageCountRef = useRef<number>(pageCount);
  pageCountRef.current = pageCount;
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;
  const langRef = useRef<UiLang>(lang);
  langRef.current = lang;
  const canUndoRef = useRef<boolean>(canUndo);
  canUndoRef.current = canUndo;
  const canRedoRef = useRef<boolean>(canRedo);
  canRedoRef.current = canRedo;
  const onUndoRef = useRef(onUndo);
  onUndoRef.current = onUndo;
  const onRedoRef = useRef(onRedo);
  onRedoRef.current = onRedo;
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  const onSelectCropRef = useRef(onSelectCrop);
  onSelectCropRef.current = onSelectCrop;

  const isMultiTouchActiveRef = useRef<boolean>(false);
  const lastScrollReportedPageRef = useRef<number>(currentPage);
  const programmaticScrollUntilRef = useRef<number>(0);
  const panStateRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    rawX: number;
    rawY: number;
    left: number;
    top: number;
  } | null>(null);
  const [menuZoomOpen, setMenuZoomOpen] = useState(false);
  const [gestureFeedback, setGestureFeedback] = useState<string | null>(null);
  const gestureFeedbackTimerRef = useRef<number | null>(null);

  const showGestureFeedback = useCallback((label: string, durationMs = 900) => {
    setGestureFeedback(label);
    if (gestureFeedbackTimerRef.current !== null) {
      window.clearTimeout(gestureFeedbackTimerRef.current);
    }
    gestureFeedbackTimerRef.current = window.setTimeout(() => {
      gestureFeedbackTimerRef.current = null;
      setGestureFeedback(null);
    }, durationMs);
  }, []);

  const registerPageRef = useCallback((page: number, el: HTMLDivElement | null) => {
    if (el) pageElementsRef.current.set(page, el);
    else pageElementsRef.current.delete(page);
  }, []);

  const registerCancelDrags = useCallback((page: number, fn: (() => void) | null) => {
    if (fn) pageCancelFnsRef.current.set(page, fn);
    else pageCancelFnsRef.current.delete(page);
  }, []);

  const cancelAllPageDrags = useCallback(() => {
    panStateRef.current = null;
    pageCancelFnsRef.current.forEach((fn) => fn());
  }, []);

  const openContextMenuAt = useCallback((clientX: number, clientY: number) => {
    setMenuZoomOpen(false);
    const initial = clampContextMenuPosition(
      clientX,
      clientY,
      372,
      430,
      window.innerWidth,
      window.innerHeight
    );
    setContextMenu({
      rawX: clientX,
      rawY: clientY,
      left: initial.left,
      top: initial.top,
    });
  }, []);

  // Clamp right-click context menu inside viewport after render
  useLayoutEffect(() => {
    if (!contextMenu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const clamped = clampContextMenuPosition(
      contextMenu.rawX,
      contextMenu.rawY,
      rect.width,
      rect.height,
      window.innerWidth,
      window.innerHeight
    );
    if (clamped.left !== contextMenu.left || clamped.top !== contextMenu.top) {
      setContextMenu((prev) => (prev ? { ...prev, left: clamped.left, top: clamped.top } : null));
    }
  }, [contextMenu, menuZoomOpen]);

  // Dismiss context menu on outside click, Escape, or viewport scroll/resize
  useEffect(() => {
    if (!contextMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setContextMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    const onClose = () => setContextMenu(null);
    const container = scrollContainerRef.current;

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onClose);
    container?.addEventListener('scroll', onClose, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onClose);
      container?.removeEventListener('scroll', onClose);
    };
  }, [contextMenu, scrollContainerRef]);

  // Track visible page in continuous scroll mode (rAF-throttled, avoids listener re-binding)
  useEffect(() => {
    if (viewMode !== 'continuous') return;
    const container = scrollContainerRef.current;
    if (!container) return;

    let rafId: number | null = null;

    const measureVisiblePage = () => {
      rafId = null;
      if (Date.now() < programmaticScrollUntilRef.current) return;

      const containerRect = container.getBoundingClientRect();
      const centerY = containerRect.top + containerRect.height / 2;
      let bestPage = currentPageRef.current;
      let bestDist = Infinity;
      pageElementsRef.current.forEach((el, pNum) => {
        const r = el.getBoundingClientRect();
        const elCenter = r.top + r.height / 2;
        const dist = Math.abs(elCenter - centerY);
        if (dist < bestDist) {
          bestDist = dist;
          bestPage = pNum;
        }
      });
      if (bestPage !== currentPageRef.current) {
        lastScrollReportedPageRef.current = bestPage;
        onPageVisible(bestPage);
      }
    };

    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(measureVisiblePage);
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', handleScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [viewMode, scrollContainerRef, onPageVisible]);

  // Scroll to target page ONLY when page changes externally (thumbnail click, page input, locate crop)
  useEffect(() => {
    if (viewMode !== 'continuous') return;
    if (lastScrollReportedPageRef.current === currentPage) return;
    lastScrollReportedPageRef.current = currentPage;

    const el = pageElementsRef.current.get(currentPage);
    const container = scrollContainerRef.current;
    if (el && container) {
      const r = el.getBoundingClientRect();
      const cr = container.getBoundingClientRect();
      if (r.bottom < cr.top + 20 || r.top > cr.bottom - 20) {
        programmaticScrollUntilRef.current = Date.now() + 500;
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [currentPage, viewMode, scrollContainerRef]);

  const handleStartPan = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && isMultiTouchActiveRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    panStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop,
    };

    const onMove = (ev: PointerEvent) => {
      if (!panStateRef.current || !scrollContainerRef.current) return;
      scrollContainerRef.current.scrollLeft =
        panStateRef.current.scrollLeft - (ev.clientX - panStateRef.current.startX);
      scrollContainerRef.current.scrollTop =
        panStateRef.current.scrollTop - (ev.clientY - panStateRef.current.startY);
    };
    const onUp = () => {
      panStateRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Multi-touch & single-touch gestures (double-tap & long-press context menu, pinch-to-zoom, 2-finger pan/tap undo, 3-finger redo/swipe)
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    let lastTap: (TapRecord & { cropId: string | null }) | null = null;
    let longPressTimer: number | null = null;
    let zoomRafId: number | null = null;
    let pendingZoom: number | null = null;

    let gesture: {
      startTime: number;
      fingerCountMax: number;
      longPressFired: boolean;
      singleStart: {
        x: number;
        y: number;
        cropId: string | null;
        onPolygonDraft: boolean;
        onInteractive: boolean;
      } | null;
      singleMoved: boolean;
      pinch: {
        startDist: number;
        startZoom: number;
        lastZoom: number;
        lastMidX: number;
        lastMidY: number;
        maxZoomDelta: number;
        totalMidMove: number;
      } | null;
      threeFinger: {
        startAvgX: number;
        startAvgY: number;
        maxMove: number;
        swiped: boolean;
      } | null;
    } | null = null;

    const clearLongPress = () => {
      if (longPressTimer !== null) {
        window.clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    const flushPendingZoom = () => {
      zoomRafId = null;
      if (pendingZoom !== null) {
        onZoomChangeRef.current(pendingZoom);
        pendingZoom = null;
      }
    };

    const scheduleZoom = (nextZ: number) => {
      pendingZoom = nextZ;
      if (zoomRafId === null) {
        zoomRafId = window.requestAnimationFrame(flushPendingZoom);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      const targetEl = e.target as HTMLElement | null;
      if (menuRef.current && targetEl && menuRef.current.contains(targetEl)) {
        return;
      }

      if (e.touches.length === 1 && !isMultiTouchActiveRef.current) {
        const touch = e.touches[0];
        const cropId = targetEl?.closest?.('[data-crop-id]')?.getAttribute('data-crop-id') || null;
        const onHandle = Boolean(targetEl?.closest?.('[data-handle]'));
        const onPolygonDraft = Boolean(targetEl?.closest?.('svg[data-polygon-draft="true"]'));
        const onInteractive = Boolean(targetEl?.closest?.('button, input, select, textarea, a'));

        gesture = {
          startTime: Date.now(),
          fingerCountMax: 1,
          longPressFired: false,
          singleStart: {
            x: touch.clientX,
            y: touch.clientY,
            cropId,
            onPolygonDraft,
            onInteractive,
          },
          singleMoved: false,
          pinch: null,
          threeFinger: null,
        };

        clearLongPress();
        if (!onHandle && !onPolygonDraft && !onInteractive) {
          const sx = touch.clientX;
          const sy = touch.clientY;
          longPressTimer = window.setTimeout(() => {
            longPressTimer = null;
            if (!gesture || gesture.fingerCountMax > 1 || gesture.singleMoved || isMultiTouchActiveRef.current) {
              return;
            }
            gesture.longPressFired = true;
            lastTap = null;
            cancelAllPageDrags();
            if (cropId) {
              onSelectCropRef.current(cropId);
            }
            openContextMenuAt(sx, sy);
          }, 520);
        }
        return;
      }

      if (e.touches.length === 2) {
        clearLongPress();
        lastTap = null;
        isMultiTouchActiveRef.current = true;
        cancelAllPageDrags();
        if (e.cancelable) e.preventDefault();

        const p1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        const p2 = { x: e.touches[1].clientX, y: e.touches[1].clientY };
        const startDist = Math.max(10, getTouchDistance(p1, p2));
        const mid = getTouchMidpoint(p1, p2);
        const startZoom = zoomRef.current;

        gesture = {
          startTime: gesture?.startTime ?? Date.now(),
          fingerCountMax: Math.max(gesture?.fingerCountMax ?? 0, 2),
          longPressFired: false,
          singleStart: null,
          singleMoved: true,
          pinch: {
            startDist,
            startZoom,
            lastZoom: startZoom,
            lastMidX: mid.x,
            lastMidY: mid.y,
            maxZoomDelta: 0,
            totalMidMove: 0,
          },
          threeFinger: null,
        };
        return;
      }

      if (e.touches.length >= 3) {
        clearLongPress();
        lastTap = null;
        isMultiTouchActiveRef.current = true;
        cancelAllPageDrags();
        if (e.cancelable) e.preventDefault();

        let sumX = 0;
        let sumY = 0;
        for (let i = 0; i < e.touches.length; i++) {
          sumX += e.touches[i].clientX;
          sumY += e.touches[i].clientY;
        }
        const avgX = sumX / e.touches.length;
        const avgY = sumY / e.touches.length;

        gesture = {
          startTime: gesture?.startTime ?? Date.now(),
          fingerCountMax: Math.max(gesture?.fingerCountMax ?? 0, e.touches.length),
          longPressFired: false,
          singleStart: null,
          singleMoved: true,
          pinch: null,
          threeFinger: {
            startAvgX: avgX,
            startAvgY: avgY,
            maxMove: 0,
            swiped: false,
          },
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!gesture) return;

      if (e.touches.length === 1 && !isMultiTouchActiveRef.current && gesture.singleStart) {
        const t0 = e.touches[0];
        const moveDist = Math.hypot(
          t0.clientX - gesture.singleStart.x,
          t0.clientY - gesture.singleStart.y
        );
        if (moveDist > 10) {
          gesture.singleMoved = true;
          clearLongPress();
        }
        return;
      }

      if (e.touches.length === 2 && gesture.pinch) {
        if (e.cancelable) e.preventDefault();
        const p1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        const p2 = { x: e.touches[1].clientX, y: e.touches[1].clientY };
        const dist = Math.max(10, getTouchDistance(p1, p2));
        const mid = getTouchMidpoint(p1, p2);

        // Two-finger smooth panning in any tool mode
        const dxMid = mid.x - gesture.pinch.lastMidX;
        const dyMid = mid.y - gesture.pinch.lastMidY;
        if (dxMid !== 0 || dyMid !== 0) {
          container.scrollLeft -= dxMid;
          container.scrollTop -= dyMid;
          gesture.pinch.totalMidMove += Math.hypot(dxMid, dyMid);
          gesture.pinch.lastMidX = mid.x;
          gesture.pinch.lastMidY = mid.y;
        }

        // Pinch zoom anchored at finger midpoint
        if (Math.abs(dist - gesture.pinch.startDist) > 6) {
          const nextZoom = computePinchZoom(
            gesture.pinch.startZoom,
            gesture.pinch.startDist,
            dist,
            0.25,
            4
          );
          gesture.pinch.maxZoomDelta = Math.max(
            gesture.pinch.maxZoomDelta,
            Math.abs(nextZoom - gesture.pinch.startZoom)
          );
          if (Math.abs(nextZoom - gesture.pinch.lastZoom) >= 0.01) {
            const rect = container.getBoundingClientRect();
            container.scrollLeft = computeZoomScrollOffset(
              container.scrollLeft,
              mid.x - rect.left,
              gesture.pinch.lastZoom,
              nextZoom
            );
            container.scrollTop = computeZoomScrollOffset(
              container.scrollTop,
              mid.y - rect.top,
              gesture.pinch.lastZoom,
              nextZoom
            );
            gesture.pinch.lastZoom = nextZoom;
            scheduleZoom(nextZoom);
            showGestureFeedback(`${Math.round(nextZoom * 100)}%`, 700);
          }
        }
        return;
      }

      if (e.touches.length >= 3 && gesture.threeFinger) {
        if (e.cancelable) e.preventDefault();
        let sumX = 0;
        let sumY = 0;
        for (let i = 0; i < e.touches.length; i++) {
          sumX += e.touches[i].clientX;
          sumY += e.touches[i].clientY;
        }
        const avgX = sumX / e.touches.length;
        const avgY = sumY / e.touches.length;
        const dx = avgX - gesture.threeFinger.startAvgX;
        const dy = avgY - gesture.threeFinger.startAvgY;
        gesture.threeFinger.maxMove = Math.max(
          gesture.threeFinger.maxMove,
          Math.hypot(dx, dy)
        );

        if (!gesture.threeFinger.swiped) {
          const dir = detectMultiFingerSwipeDirection(dx, dy, 65);
          if (dir && onPageChangeRef.current && pageCountRef.current > 1) {
            gesture.threeFinger.swiped = true;
            const isRtl = langRef.current === 'ar';
            const delta = dir === 'left' ? (isRtl ? -1 : 1) : isRtl ? 1 : -1;
            const targetPage = Math.min(
              pageCountRef.current,
              Math.max(1, currentPageRef.current + delta)
            );
            if (targetPage !== currentPageRef.current) {
              onPageChangeRef.current(targetPage);
              showGestureFeedback(
                langRef.current === 'ar'
                  ? `صفحة ${targetPage} / ${pageCountRef.current}`
                  : `Page ${targetPage} / ${pageCountRef.current}`,
                1000
              );
            }
          }
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      clearLongPress();
      if (e.touches.length > 0) return;

      if (zoomRafId !== null) {
        window.cancelAnimationFrame(zoomRafId);
        flushPendingZoom();
      }

      const active = gesture;
      gesture = null;
      const wasMulti = isMultiTouchActiveRef.current;
      isMultiTouchActiveRef.current = false;

      if (!active || active.longPressFired) return;
      const elapsed = Date.now() - active.startTime;

      // Two-finger quick tap -> Undo
      if (
        active.fingerCountMax === 2 &&
        active.pinch &&
        active.pinch.maxZoomDelta < 0.05 &&
        active.pinch.totalMidMove < 14 &&
        elapsed < 300
      ) {
        if (canUndoRef.current && onUndoRef.current) {
          onUndoRef.current();
          showGestureFeedback(t(langRef.current, 'undo'), 850);
        }
        return;
      }

      // Three-finger quick tap -> Redo
      if (
        active.fingerCountMax >= 3 &&
        active.threeFinger &&
        !active.threeFinger.swiped &&
        active.threeFinger.maxMove < 18 &&
        elapsed < 320
      ) {
        if (canRedoRef.current && onRedoRef.current) {
          onRedoRef.current();
          showGestureFeedback(t(langRef.current, 'redo'), 850);
        }
        return;
      }

      // Single-finger quick tap -> check Double-Tap to open Right-Click Context Menu
      if (
        active.fingerCountMax === 1 &&
        !wasMulti &&
        active.singleStart &&
        !active.singleStart.onInteractive &&
        !active.singleMoved &&
        elapsed < 300 &&
        e.changedTouches.length > 0
      ) {
        const touch = e.changedTouches[0];
        const now = Date.now();
        const tap: TapRecord & { cropId: string | null } = {
          time: now,
          x: touch.clientX,
          y: touch.clientY,
          cropId: active.singleStart.cropId,
        };

        if (
          !active.singleStart.onPolygonDraft &&
          isDoubleTapMatch(lastTap, tap, 340, 32)
        ) {
          if (e.cancelable) e.preventDefault();
          lastTap = null;
          cancelAllPageDrags();
          if (tap.cropId) {
            onSelectCropRef.current(tap.cropId);
          }
          openContextMenuAt(tap.x, tap.y);
        } else {
          lastTap = tap;
        }
      }
    };

    const onTouchCancel = () => {
      clearLongPress();
      if (zoomRafId !== null) {
        window.cancelAnimationFrame(zoomRafId);
        zoomRafId = null;
        pendingZoom = null;
      }
      gesture = null;
      isMultiTouchActiveRef.current = false;
    };

    container.addEventListener('touchstart', onTouchStart, { passive: false });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: false });
    container.addEventListener('touchcancel', onTouchCancel);
    return () => {
      clearLongPress();
      if (zoomRafId !== null) window.cancelAnimationFrame(zoomRafId);
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [scrollContainerRef, cancelAllPageDrags, openContextMenuAt, showGestureFeedback]);

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    openContextMenuAt(e.clientX, e.clientY);
  };

  const cropTools: { id: CropTool; label: string; icon: React.ReactNode }[] = [
    { id: 'select', label: t(lang, 'toolSelect'), icon: <MousePointer className="w-3.5 h-3.5" /> },
    { id: 'pan', label: t(lang, 'toolPan'), icon: <Hand className="w-3.5 h-3.5" /> },
    { id: 'rect', label: t(lang, 'toolRect'), icon: <Square className="w-3.5 h-3.5" /> },
    { id: 'freeform', label: t(lang, 'toolFreeform'), icon: <Lasso className="w-3.5 h-3.5" /> },
    { id: 'polygon', label: t(lang, 'toolPolygon'), icon: <Pentagon className="w-3.5 h-3.5" /> },
    { id: 'circle', label: t(lang, 'toolCircle'), icon: <Circle className="w-3.5 h-3.5" /> },
    { id: 'ellipse', label: t(lang, 'toolEllipse'), icon: <RectangleHorizontal className="w-3.5 h-3.5" /> },
    { id: 'aspect', label: t(lang, 'toolAspect'), icon: <Ratio className="w-3.5 h-3.5" /> },
    { id: 'fixed', label: t(lang, 'toolFixed'), icon: <Ruler className="w-3.5 h-3.5" /> },
  ];

  const cropsByPage = useMemo(() => {
    const map = new Map<number, CropRegion[]>();
    for (const c of crops) {
      const list = map.get(c.pageNumber);
      if (list) list.push(c);
      else map.set(c.pageNumber, [c]);
    }
    return map;
  }, [crops]);

  const pagesToRender = useMemo(
    () =>
      viewMode === 'single'
        ? [currentPage]
        : Array.from({ length: pageCount }, (_, i) => i + 1),
    [viewMode, currentPage, pageCount]
  );

  return (
    <div
      ref={scrollContainerRef}
      data-testid="pdf-viewport-scroll"
      onContextMenu={handleContextMenu}
      className="flex-1 overflow-auto overscroll-contain will-change-scroll bg-slate-200 dark:bg-slate-950 p-2.5 sm:p-6 flex flex-col items-center gap-4 sm:gap-6 relative"
    >
      {pagesToRender.map((p) => (
        <PageSurface
          key={p}
          lang={lang}
          pdfDoc={pdfDoc}
          pageNumber={p}
          pageCount={pageCount}
          initialDims={pageDimsMap?.[p]}
          zoom={zoom}
          displayRotation={rotations[p] || 0}
          viewMode={viewMode}
          activeTool={activeTool}
          settings={settings}
          pageCrops={cropsByPage.get(p) ?? EMPTY_CROPS}
          selectedCropId={selectedCropId}
          selectedCropIds={selectedCropIds}
          highlightedCropId={highlightedCropId}
          proposedRect={
            proposedAutoCrop && proposedAutoCrop.pageNumber === p ? proposedAutoCrop.rect : null
          }
          isMultiTouchActiveRef={isMultiTouchActiveRef}
          registerCancelDrags={registerCancelDrags}
          onSelectCrop={onSelectCrop}
          onToggleSelectCrop={onToggleSelectCrop}
          onCreateCrop={onCreateCrop}
          onUpdateCropGeometry={onUpdateCropGeometry}
          onBatchUpdateCropsGeometry={onBatchUpdateCropsGeometry}
          onAcceptAutoProposal={onAcceptAutoProposal}
          onDiscardAutoProposal={onDiscardAutoProposal}
          onPageDimensionsLoaded={onPageDimensionsLoaded}
          registerPageRef={registerPageRef}
          onStartPan={handleStartPan}
        />
      ))}

      {/* Transient Touch Gesture Feedback */}
      {gestureFeedback && (
        <div
          data-testid="touch-gesture-feedback"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 pointer-events-none px-3 py-1.5 rounded-lg bg-slate-900/85 dark:bg-slate-800/95 text-white text-xs font-mono font-semibold shadow-lg backdrop-blur"
        >
          {gestureFeedback}
        </div>
      )}

      {/* Right-Click Viewport Context Menu */}
      {contextMenu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={lang === 'ar' ? 'أدوات المعاينة والقص' : 'Preview & Crop Tools'}
          style={{ left: `${contextMenu.left}px`, top: `${contextMenu.top}px` }}
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed z-50 w-[372px] max-w-[calc(100vw-16px)] max-h-[85dvh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur shadow-2xl p-2.5 space-y-2 text-xs select-none"
        >
          {/* Section 1: All 9 Crop Tools */}
          <div className="grid grid-cols-3 gap-1">
            {cropTools.map((tool) => {
              const active = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSelectTool(tool.id);
                    setContextMenu(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md font-medium transition-colors text-start ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="shrink-0">{tool.icon}</span>
                  <span className="truncate">{tool.label}</span>
                </button>
              );
            })}
          </div>

          <div className="h-px bg-slate-200 dark:bg-slate-800" />

          {/* Section 1b: Duplicate Crop & Precision Guides/Locks */}
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              role="menuitem"
              disabled={!selectedCropId && selectedCropIds.length === 0}
              onClick={() => {
                onDuplicateSelectedCrop();
                setContextMenu(null);
              }}
              className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none font-medium text-start"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t(lang, 'duplicateCrop')}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              aria-pressed={settings.showGuides}
              onClick={() => {
                onUpdateSettings({ showGuides: !settings.showGuides });
                setContextMenu(null);
              }}
              className={`inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md font-medium transition-colors text-start ${
                settings.showGuides
                  ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Grid className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t(lang, 'guides')}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              aria-pressed={settings.showCenterCrosshair}
              onClick={() => {
                onUpdateSettings({ showCenterCrosshair: !settings.showCenterCrosshair });
                setContextMenu(null);
              }}
              className={`inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md font-medium transition-colors text-start ${
                settings.showCenterCrosshair
                  ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t(lang, 'centerCrosshair')}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              aria-pressed={settings.lockAspectRatio}
              onClick={() => {
                onUpdateSettings({ lockAspectRatio: !settings.lockAspectRatio });
                setContextMenu(null);
              }}
              className={`inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md font-medium transition-colors text-start ${
                settings.lockAspectRatio
                  ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {settings.lockAspectRatio ? (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Unlock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{t(lang, 'lockAspect')}</span>
            </button>
          </div>

          <div className="h-px bg-slate-200 dark:bg-slate-800" />

          {/* Section 2: Zoom & Page Fit Controls */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => onZoomChange(Math.max(0.2, +(zoom - 0.25).toFixed(2)))}
                title={t(lang, 'zoomOut')}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ZoomOut className="w-3.5 h-3.5" />
                <span>{t(lang, 'zoomOut')}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => setMenuZoomOpen((v) => !v)}
                className="px-2.5 py-1.5 font-mono tabular-nums rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 min-w-[56px] text-center"
              >
                {Math.round(zoom * 100)}%
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => onZoomChange(Math.min(6, +(zoom + 0.25).toFixed(2)))}
                title={t(lang, 'zoomIn')}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>{t(lang, 'zoomIn')}</span>
              </button>
            </div>

            {menuZoomOpen && (
              <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                {[0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((z) => (
                  <button
                    key={z}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onZoomChange(z);
                      setContextMenu(null);
                    }}
                    className={`px-1.5 py-1 font-mono tabular-nums rounded text-center ${
                      Math.abs(zoom - z) < 0.01
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                    }`}
                  >
                    {Math.round(z * 100)}%
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onFitPage();
                  setContextMenu(null);
                }}
                className="px-2 py-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
              >
                {t(lang, 'fitPage')}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onFitWidth();
                  setContextMenu(null);
                }}
                className="px-2 py-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
              >
                {t(lang, 'fitWidth')}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onZoomChange(1);
                  setContextMenu(null);
                }}
                className="px-2 py-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
              >
                {t(lang, 'actualSize')}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onResetView();
                  setContextMenu(null);
                }}
                className="px-2 py-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-start"
              >
                {t(lang, 'resetView')}
              </button>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onToggleViewMode();
                setContextMenu(null);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
            >
              {viewMode === 'single' ? <FileText className="w-3.5 h-3.5" /> : <ScrollText className="w-3.5 h-3.5" />}
              <span>{viewMode === 'single' ? t(lang, 'singlePage') : t(lang, 'continuousScroll')}</span>
            </button>
          </div>

          <div className="h-px bg-slate-200 dark:bg-slate-800" />

          {/* Section 3: Workspace Panels & Toolbars Visibility */}
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onToggleThumbnails();
                setContextMenu(null);
              }}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md font-medium transition-colors ${
                showThumbnails
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <PanelLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t(lang, 'thumbnails')}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onToggleResults();
                setContextMenu(null);
              }}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md font-medium transition-colors ${
                showResults
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Table2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{showResults ? t(lang, 'hideResults') : t(lang, 'showResults')}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onToggleToolbars();
                setContextMenu(null);
              }}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
            >
              {toolbarsHidden ? (
                <PanelTopOpen className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
              ) : (
                <PanelTopClose className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{toolbarsHidden ? t(lang, 'showToolbars') : t(lang, 'hideToolbars')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
