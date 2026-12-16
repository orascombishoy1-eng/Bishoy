import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PanelTopOpen } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { WelcomeEmptyState } from './components/WelcomeEmptyState';
import { ThumbnailSidebar } from './components/ThumbnailSidebar';
import { PdfToolbar } from './components/PdfToolbar';
import { PdfViewport } from './components/PdfViewport';
import { ResultsTable } from './components/ResultsTable';
import { CropEditorModal } from './components/CropEditorModal';
import { GoogleDriveModal } from './components/GoogleDriveModal';
import { ExportModal } from './components/ExportModal';
import { SettingsModal } from './components/SettingsModal';
import { ProjectsModal } from './components/ProjectsModal';
import { ApplyPagesModal } from './components/ApplyPagesModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  CropRegion,
  CropSettings,
  CropShape,
  CropTemplate,
  CropTool,
  DriveBreadcrumb,
  DriveItem,
  ExportFormat,
  PageRotation,
  PdfPoint,
  PdfRect,
  PersistedProject,
  ProjectMeta,
  ShortcutConfig,
  UiLang,
  ViewMode,
} from './types/crop';
import {
  applyBatchDpiAndFormat,
  buildDuplicatedCropBatch,
  buildShapeDisplayName,
  clampRectToPage,
  computeOutputPixelSize,
  estimateFileSizeBytes,
  scalePointsIntoRect,
  toggleCropSelection,
  translateCropRectAndPoints,
} from './utils/cropMath';
import {
  createHistory,
  HistoryState,
  pushHistory,
  redoHistory,
  resetHistory,
  undoHistory,
} from './utils/history';
import {
  autoDetectPageContent,
  extractCropFromPdf,
  extractCropThumbnail,
  getPageDimensions,
  loadPdfDocument,
  PageDimensions,
  PdfDocumentProxy,
} from './utils/pdfEngine';
import { generateSampleMultiPagePdf } from './utils/samplePdf';
import {
  clearLastProjectId,
  computeFileFingerprint,
  deleteProjectFromIndexedDb,
  getLastProjectId,
  listSavedProjects,
  loadProjectFromIndexedDb,
  loadShortcuts,
  loadTemplates,
  saveProjectToIndexedDb,
  saveShortcuts,
  saveTemplates,
} from './utils/storage';
import {
  disconnectGoogleDrive,
  downloadDriveFile,
  DriveAuthUser,
  initDriveAuth,
  signInWithGoogleDrive,
} from './utils/googleDrive';
import { formatDriveAuthError } from './utils/driveAuthHelpers';
import { t } from './utils/i18n';

const DEFAULT_SETTINGS: CropSettings = {
  defaultDpi: 300,
  defaultFormat: 'png',
  defaultJpegQuality: 0.92,
  defaultTransparentBg: false,
  showGuides: false,
  showCenterCrosshair: true,
  showLiveDimensions: true,
  snapToPageEdges: false,
  autoNumberPrefix: 'صورة',
  namingPattern: 'sequential',
  lockAspectRatio: false,
  aspectRatioPreset: '1:1',
  customAspectW: 16,
  customAspectH: 9,
  fixedWidthPx: 800,
  fixedHeightPx: 600,
};

export default function App() {
  const [lang, setLang] = useState<UiLang>('ar');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  // Document & Project State
  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxy | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [projectMeta, setProjectMeta] = useState<ProjectMeta | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [pageDimsMap, setPageDimsMap] = useState<Record<number, PageDimensions>>({});
  const [recentProjects, setRecentProjects] = useState<ProjectMeta[]>([]);
  const [pendingRelinkProject, setPendingRelinkProject] = useState<PersistedProject | null>(null);

  // Import Progress & Errors
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const importAbortRef = useRef<AbortController | null>(null);

  // Viewer State
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(1.0);
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [rotations, setRotations] = useState<Record<number, PageRotation>>({});
  const [showThumbnails, setShowThumbnails] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [showResults, setShowResults] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [toolbarsHidden, setToolbarsHidden] = useState<boolean>(false);
  const [resultsHeightPx, setResultsHeightPx] = useState<number>(250);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Cropping & Undo/Redo State
  const [activeTool, setActiveTool] = useState<CropTool>('rect');
  const [lastDrawTool, setLastDrawTool] = useState<CropTool>('rect');
  const [cropsHistory, setCropsHistory] = useState<HistoryState<CropRegion[]>>(createHistory([]));
  const [settings, setSettings] = useState<CropSettings>(DEFAULT_SETTINGS);
  const [shortcuts, setShortcuts] = useState<ShortcutConfig>(() => loadShortcuts());
  const [templates, setTemplates] = useState<CropTemplate[]>(() => loadTemplates());

  const [selectedCropId, setSelectedCropId] = useState<string | null>(null);
  const [selectedCropIds, setSelectedCropIds] = useState<string[]>([]);
  const selectedCropIdsRef = useRef<string[]>([]);
  selectedCropIdsRef.current = selectedCropIds;
  const [highlightedCropId, setHighlightedCropId] = useState<string | null>(null);
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
  const [copiedCrop, setCopiedCrop] = useState<CropRegion | null>(null);
  const [proposedAutoCrop, setProposedAutoCrop] = useState<{
    pageNumber: number;
    rect: PdfRect;
  } | null>(null);

  // Save State
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Google Drive Auth & Destination State
  const [driveUser, setDriveUser] = useState<DriveAuthUser | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveExpired, setDriveExpired] = useState(false);
  const [driveDestination, setDriveDestination] = useState<{
    folderId: string;
    pathNames: DriveBreadcrumb[];
  }>({
    folderId: 'root',
    pathNames: [{ id: 'root', name: 'My Drive' }],
  });

  // Modals
  const [editingCrop, setEditingCrop] = useState<CropRegion | null>(null);
  const [driveModalMode, setDriveModalMode] = useState<'import' | 'pickFolder' | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [applyPagesOpen, setApplyPagesOpen] = useState(false);
  const [confirmDeleteState, setConfirmDeleteState] = useState<{
    ids: string[];
    label: string;
  } | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectJsonInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const confirmDeleteCancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmDeleteExecuteBtnRef = useRef<HTMLButtonElement | null>(null);
  const savedPdfBytesProjectIdRef = useRef<string | null>(null);
  const pendingThumbIdsRef = useRef<Set<string>>(new Set());
  const latestThumbSnapshotsRef = useRef<Map<string, CropRegion>>(new Map());
  const thumbRefreshTimerRef = useRef<number | null>(null);

  const crops = cropsHistory.present;
  const cropsRef = useRef<CropRegion[]>(crops);
  cropsRef.current = crops;

  // Sync HTML dir, lang, and Tailwind dark class
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Initialize Google Drive Firebase Auth listener
  useEffect(() => {
    const unsub = initDriveAuth(
      (user) => {
        setDriveUser(user);
        setDriveConnected(true);
        setDriveExpired(false);
      },
      (user) => {
        setDriveUser(user);
        setDriveConnected(false);
        setDriveExpired(Boolean(user));
      }
    );
    return () => unsub();
  }, []);

  const handleDriveSignIn = useCallback(async (forceAccountSelect = false) => {
    const res = await signInWithGoogleDrive(forceAccountSelect);
    setDriveUser(res.user);
    setDriveConnected(true);
    setDriveExpired(false);
    setNoticeBanner(null);
  }, []);

  const handleDriveDisconnect = useCallback(async () => {
    await disconnectGoogleDrive();
    setDriveUser(null);
    setDriveConnected(false);
    setDriveExpired(false);
  }, []);

  const refreshRecentProjects = useCallback(async () => {
    const list = await listSavedProjects();
    setRecentProjects(list);
  }, []);

  // Load recent projects + auto-restore last session or ?autostart=1 sample PDF
  useEffect(() => {
    refreshRecentProjects();
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    (async () => {
      const lastId = getLastProjectId();
      if (lastId) {
        const restored = await loadProjectFromIndexedDb(lastId);
        if (restored && restored.pdfBytes) {
          await openRestoredProject(restored.project, restored.pdfBytes);
          return;
        }
      }
      if (autostart) {
        await handleLoadSamplePdf();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openRestoredProject = async (proj: PersistedProject, bytes: Uint8Array) => {
    try {
      setIsImporting(true);
      setImportFileName(proj.meta.fileName);
      setImportProgress(40);
      const doc = await loadPdfDocument(bytes, (loaded, total) => {
        setImportProgress(Math.min(99, Math.round((loaded / Math.max(total, 1)) * 100)));
      });
      setPdfDoc(doc);
      setPdfBytes(bytes);
      setProjectMeta(proj.meta);
      savedPdfBytesProjectIdRef.current = proj.meta.id;
      setPageCount(doc.numPages);
      setCropsHistory(resetHistory(proj.crops));
      setSettings({ ...DEFAULT_SETTINGS, ...proj.settings });
      setCurrentPage(Math.min(proj.viewerState.currentPage || 1, doc.numPages));
      setZoom(proj.viewerState.zoom || 1);
      setViewMode(proj.viewerState.viewMode || 'single');
      setRotations(proj.viewerState.rotations || {});
      setActiveTool(proj.viewerState.activeTool || 'rect');
      if (proj.driveDestination) setDriveDestination(proj.driveDestination);
      setSelectedCropId(null);
      setSelectedCropIds([]);
      setSelectedRowIds(new Set());
      setSaveStatus('saved');
    } catch {
      setImportError(t(lang, 'corruptPdfError'));
    } finally {
      setIsImporting(false);
    }
  };

  const openPdfFromBytes = async (
    bytes: Uint8Array,
    fileName: string,
    sourceType: 'local' | 'drive' | 'sample',
    driveFileId?: string
  ) => {
    setImportError(null);
    setIsImporting(true);
    setImportFileName(fileName);
    setImportProgress(15);

    try {
      const doc = await loadPdfDocument(bytes, (loaded, total) => {
        setImportProgress(Math.min(99, Math.round((loaded / Math.max(total, 1)) * 100)));
      });

      const dims1 = await getPageDimensions(doc, 1);
      setPageDimsMap({ 1: dims1 });

      // Check if we are relinking a previously imported project file
      if (pendingRelinkProject) {
        const updatedMeta: ProjectMeta = {
          ...pendingRelinkProject.meta,
          fileName,
          fileSize: bytes.byteLength,
          pageCount: doc.numPages,
          sourceType,
          driveFileId,
          updatedAt: Date.now(),
        };
        setPdfDoc(doc);
        setPdfBytes(bytes);
        setProjectMeta(updatedMeta);
        setPageCount(doc.numPages);
        setCropsHistory(resetHistory(pendingRelinkProject.crops));
        setSettings({ ...DEFAULT_SETTINGS, ...pendingRelinkProject.settings });
        setCurrentPage(Math.min(pendingRelinkProject.viewerState.currentPage || 1, doc.numPages));
        setZoom(pendingRelinkProject.viewerState.zoom || 1);
        setViewMode(pendingRelinkProject.viewerState.viewMode || 'single');
        setRotations(pendingRelinkProject.viewerState.rotations || {});
        setPendingRelinkProject(null);
        setIsImporting(false);
        return;
      }

      const id = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const meta: ProjectMeta = {
        id,
        fileName,
        fileSize: bytes.byteLength,
        pageCount: doc.numPages,
        fileFingerprint: computeFileFingerprint(fileName, bytes.byteLength, doc.numPages),
        sourceType,
        driveFileId,
        updatedAt: Date.now(),
        cropCount: 0,
      };

      const viewportW =
        scrollContainerRef.current?.clientWidth ||
        (typeof window !== 'undefined' ? window.innerWidth : 1200);
      const initialZoom =
        viewportW < 1024
          ? +Math.min(1, Math.max(0.35, (viewportW - 36) / Math.max(dims1.widthPt, 200))).toFixed(2)
          : 1;

      setPdfDoc(doc);
      setPdfBytes(bytes);
      setProjectMeta(meta);
      savedPdfBytesProjectIdRef.current = null;
      setPageCount(doc.numPages);
      setCurrentPage(1);
      setZoom(initialZoom);
      setRotations({});
      setCropsHistory(resetHistory([]));
      setSelectedCropId(null);
      setSelectedCropIds([]);
      setSelectedRowIds(new Set());
      setProposedAutoCrop(null);
      setSaveStatus('saved');
    } catch {
      setImportError(t(lang, 'corruptPdfError'));
    } finally {
      setIsImporting(false);
    }
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (files.length === 0) {
      setImportError(t(lang, 'invalidFileType'));
      return;
    }

    // Read primary PDF (and store remaining files in recent or process first selected)
    const file = files[0];
    setImportError(null);
    setIsImporting(true);
    setImportFileName(file.name);
    setImportProgress(5);

    const controller = new AbortController();
    importAbortRef.current = controller;

    try {
      const arrayBuf = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onprogress = (ev) => {
          if (ev.lengthComputable) {
            setImportProgress(Math.min(75, Math.round((ev.loaded / ev.total) * 75)));
          }
        };
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(new Error('File read error'));
        controller.signal.addEventListener('abort', () => {
          reader.abort();
          reject(new DOMException('Aborted', 'AbortError'));
        });
        reader.readAsArrayBuffer(file);
      });

      if (controller.signal.aborted) return;
      await openPdfFromBytes(new Uint8Array(arrayBuf), file.name, 'local');
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setImportError(t(lang, 'corruptPdfError'));
      }
      setIsImporting(false);
    }
  };

  const handleLoadSamplePdf = async () => {
    setImportError(null);
    setIsImporting(true);
    setImportFileName('sample_architectural_spec.pdf');
    setImportProgress(25);
    try {
      const bytes = await generateSampleMultiPagePdf();
      await openPdfFromBytes(bytes, 'sample_architectural_spec.pdf', 'sample');
    } catch {
      setImportError(t(lang, 'corruptPdfError'));
      setIsImporting(false);
    }
  };

  const handleImportDriveFiles = async (files: DriveItem[]) => {
    if (files.length === 0) return;
    setDriveModalMode(null);
    const first = files[0];
    setImportError(null);
    setIsImporting(true);
    setImportFileName(first.name);
    setImportProgress(5);

    const controller = new AbortController();
    importAbortRef.current = controller;

    try {
      const bytes = await downloadDriveFile(
        first.id,
        Number(first.size || 0),
        (loaded, total) => {
          setImportProgress(Math.min(85, Math.round((loaded / Math.max(total, 1)) * 85)));
        },
        controller.signal
      );
      await openPdfFromBytes(bytes, first.name, 'drive', first.id);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setImportError(err?.message || t(lang, 'corruptPdfError'));
      }
      setIsImporting(false);
    }
  };

  // Persist current project to IndexedDB automatically (debounced)
  const persistCurrentProject = useCallback(
    async (explicit = false) => {
      if (!projectMeta || !pdfDoc) return;
      setSaveStatus('saving');
      try {
        const updatedMeta: ProjectMeta = {
          ...projectMeta,
          updatedAt: Date.now(),
          cropCount: crops.length,
        };
        const proj: PersistedProject = {
          meta: updatedMeta,
          crops,
          settings,
          viewerState: {
            currentPage,
            zoom,
            viewMode,
            rotations,
            activeTool,
          },
          driveDestination,
        };
        const shouldStoreBytes =
          explicit || savedPdfBytesProjectIdRef.current !== projectMeta.id;
        await saveProjectToIndexedDb(
          proj,
          shouldStoreBytes ? pdfBytes || undefined : undefined
        );
        if (shouldStoreBytes && pdfBytes) {
          savedPdfBytesProjectIdRef.current = projectMeta.id;
        }
        setSaveStatus('saved');
        await refreshRecentProjects();
      } catch {
        setSaveStatus('error');
      }
    },
    [
      projectMeta,
      pdfDoc,
      crops,
      settings,
      currentPage,
      zoom,
      viewMode,
      rotations,
      activeTool,
      driveDestination,
      pdfBytes,
      refreshRecentProjects,
    ]
  );

  useEffect(() => {
    if (!projectMeta || !pdfDoc) return;
    const timer = setTimeout(() => {
      persistCurrentProject(false);
    }, 650);
    return () => clearTimeout(timer);
  }, [crops, settings, currentPage, zoom, viewMode, rotations, activeTool, projectMeta, pdfDoc, persistCurrentProject]);

  // Create a new crop region and immediately extract its lightweight thumbnail & stats
  const handleCreateCrop = useCallback(
    async (payload: {
      pageNumber: number;
      shape: CropShape;
      rect: PdfRect;
      points?: PdfPoint[];
      aspectRatioLocked?: number | null;
    }) => {
      if (!pdfDoc) return;
      const currentCrops = cropsRef.current;
      const pageExisting = currentCrops.filter((c) => c.pageNumber === payload.pageNumber);
      const indexOnPage = pageExisting.length + 1;
      const globalNum = currentCrops.length + 1;
      const defaultName =
        settings.namingPattern === 'page_crop'
          ? `${lang === 'ar' ? 'صفحة' : 'P'}${payload.pageNumber}_${String(indexOnPage).padStart(
              2,
              '0'
            )}`
          : buildShapeDisplayName(payload.shape, globalNum, lang);

      const px = computeOutputPixelSize(payload.rect, settings.defaultDpi);
      const est = estimateFileSizeBytes(
        px.widthPx,
        px.heightPx,
        settings.defaultFormat,
        settings.defaultJpegQuality
      );

      const id = `crop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const newCrop: CropRegion = {
        id,
        pageNumber: payload.pageNumber,
        indexOnPage,
        name: defaultName,
        shape: payload.shape,
        rect: payload.rect,
        points: payload.points,
        aspectRatioLocked: payload.aspectRatioLocked ?? null,
        dpi: settings.defaultDpi,
        format: settings.defaultFormat,
        jpegQuality: settings.defaultJpegQuality,
        transparentBackground: settings.defaultTransparentBg,
        outputWidthPx: px.widthPx,
        outputHeightPx: px.heightPx,
        estimatedBytes: est,
        status: 'processing',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      setCropsHistory((prev) => pushHistory(prev, [...prev.present, newCrop]));
      setSelectedCropId(id);
      setSelectedCropIds([id]);

      try {
        const res = await extractCropThumbnail(pdfDoc, newCrop);
        setCropsHistory((prev) => ({
          ...prev,
          present: prev.present.map((c) =>
            c.id === id
              ? {
                  ...c,
                  thumbnailDataUrl: res.thumbnailDataUrl,
                  outputWidthPx: res.widthPx,
                  outputHeightPx: res.heightPx,
                  status: 'ready',
                }
              : c
          ),
        }));
      } catch {
        setCropsHistory((prev) => ({
          ...prev,
          present: prev.present.map((c) => (c.id === id ? { ...c, status: 'error' } : c)),
        }));
      }
    },
    [pdfDoc, settings, lang]
  );

  const scheduleThumbRefresh = useCallback(
    (cropSnapshots: CropRegion[]) => {
      if (!pdfDoc) return;
      for (const c of cropSnapshots) {
        pendingThumbIdsRef.current.add(c.id);
        latestThumbSnapshotsRef.current.set(c.id, c);
      }
      if (thumbRefreshTimerRef.current) {
        window.clearTimeout(thumbRefreshTimerRef.current);
      }
      thumbRefreshTimerRef.current = window.setTimeout(async () => {
        const idsToRefresh = Array.from(pendingThumbIdsRef.current);
        pendingThumbIdsRef.current.clear();
        thumbRefreshTimerRef.current = null;
        if (idsToRefresh.length === 0) return;

        const snapshotMap = new Map(latestThumbSnapshotsRef.current);
        for (const id of idsToRefresh) {
          latestThumbSnapshotsRef.current.delete(id);
        }

        const results = await Promise.all(
          idsToRefresh.map(async (id) => {
            const target = snapshotMap.get(id);
            if (!target) return null;
            try {
              const res = await extractCropThumbnail(pdfDoc, target);
              return { id, res };
            } catch {
              return null;
            }
          })
        );

        const valid = new Map(
          results
            .filter((r): r is NonNullable<typeof r> => r !== null)
            .map((r) => [r.id, r.res])
        );
        if (valid.size === 0) return;

        setCropsHistory((prev) => ({
          ...prev,
          present: prev.present.map((c) => {
            const res = valid.get(c.id);
            return res
              ? {
                  ...c,
                  thumbnailDataUrl: res.thumbnailDataUrl,
                  outputWidthPx: res.widthPx,
                  outputHeightPx: res.heightPx,
                }
              : c;
          }),
        }));
      }, 160);
    },
    [pdfDoc]
  );

  // Update crop geometry from canvas handle drag -> push Undo history + debounced lightweight thumbnail refresh
  const handleUpdateCropGeometry = useCallback(
    (cropId: string, rect: PdfRect, points?: PdfPoint[]) => {
      if (!pdfDoc) return;
      const target = cropsRef.current.find((c) => c.id === cropId);
      if (!target) return;

      const px = computeOutputPixelSize(rect, target.dpi);
      const est = estimateFileSizeBytes(px.widthPx, px.heightPx, target.format, target.jpegQuality);
      const updatedCrop: CropRegion = {
        ...target,
        rect,
        points,
        outputWidthPx: px.widthPx,
        outputHeightPx: px.heightPx,
        estimatedBytes: est,
        actualBytes: undefined,
        status: 'edited',
        updatedAt: Date.now(),
      };

      const nextPresent = cropsRef.current.map((c) => (c.id === cropId ? updatedCrop : c));
      cropsRef.current = nextPresent;

      setCropsHistory((prev) =>
        pushHistory(
          prev,
          prev.present.map((c) => (c.id === cropId ? updatedCrop : c))
        )
      );

      scheduleThumbRefresh([updatedCrop]);
    },
    [pdfDoc, scheduleThumbRefresh]
  );

  const handleBatchUpdateCropsGeometry = useCallback(
    (updates: Array<{ id: string; rect: PdfRect; points?: PdfPoint[] }>) => {
      if (!pdfDoc || updates.length === 0) return;
      const updateMap = new Map(updates.map((u) => [u.id, u]));
      const updatedSnapshots: CropRegion[] = [];
      const now = Date.now();

      const nextPresent = cropsRef.current.map((c) => {
        const u = updateMap.get(c.id);
        if (!u) return c;
        const px = computeOutputPixelSize(u.rect, c.dpi);
        const est = estimateFileSizeBytes(px.widthPx, px.heightPx, c.format, c.jpegQuality);
        const updated: CropRegion = {
          ...c,
          rect: u.rect,
          points: u.points,
          outputWidthPx: px.widthPx,
          outputHeightPx: px.heightPx,
          estimatedBytes: est,
          status: 'edited',
          updatedAt: now,
        };
        updatedSnapshots.push(updated);
        return updated;
      });

      if (updatedSnapshots.length === 0) return;
      cropsRef.current = nextPresent;

      setCropsHistory((prev) => {
        const mapped: CropRegion[] = prev.present.map((c) => {
          const u = updateMap.get(c.id);
          if (!u) return c;
          const px = computeOutputPixelSize(u.rect, c.dpi);
          const est = estimateFileSizeBytes(px.widthPx, px.heightPx, c.format, c.jpegQuality);
          return {
            ...c,
            rect: u.rect,
            points: u.points,
            outputWidthPx: px.widthPx,
            outputHeightPx: px.heightPx,
            estimatedBytes: est,
            status: 'edited',
            updatedAt: now,
          };
        });
        return pushHistory(prev, mapped);
      });

      scheduleThumbRefresh(updatedSnapshots);
    },
    [pdfDoc, scheduleThumbRefresh]
  );

  const handleRenameCrop = (id: string, name: string) => {
    setCropsHistory((prev) =>
      pushHistory(
        prev,
        prev.present.map((c) => (c.id === id ? { ...c, name, updatedAt: Date.now() } : c))
      )
    );
  };

  const executeDeleteCrops = useCallback((ids: string[]) => {
    const idSet = new Set(ids);
    setCropsHistory((prev) =>
      pushHistory(
        prev,
        prev.present.filter((c) => !idSet.has(c.id))
      )
    );
    setSelectedCropId((prev) => (prev && idSet.has(prev) ? null : prev));
    setSelectedCropIds((prev) => prev.filter((id) => !idSet.has(id)));
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
    setConfirmDeleteState(null);
  }, []);

  const handleReorderCrops = (fromIndex: number, toIndex: number) => {
    setCropsHistory((prev) => {
      const next = [...prev.present];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return pushHistory(prev, next);
    });
  };

  const handleBatchUpdateAllDpiFormat = useCallback(
    async (dpi: number, format: ExportFormat) => {
      if (!pdfDoc || cropsRef.current.length === 0) return;

      const updated = applyBatchDpiAndFormat(cropsRef.current, dpi, format);
      cropsRef.current = updated;
      setCropsHistory((prev) => pushHistory(prev, applyBatchDpiAndFormat(prev.present, dpi, format)));

      const results = await Promise.all(
        updated.map(async (c) => {
          try {
            const res = await extractCropFromPdf(pdfDoc, c);
            return { id: c.id, res };
          } catch {
            return { id: c.id, res: null };
          }
        })
      );

      const resMap = new Map(results.map((r) => [r.id, r.res]));
      setCropsHistory((prev) => ({
        ...prev,
        present: prev.present.map((c) => {
          const res = resMap.get(c.id);
          if (!res) return c;
          return {
            ...c,
            thumbnailDataUrl: res.thumbnailDataUrl,
            outputWidthPx: res.widthPx,
            outputHeightPx: res.heightPx,
            actualBytes: res.bytes,
            status: 'ready',
          };
        }),
      }));
    },
    [pdfDoc]
  );

  const handleDuplicateCrops = useCallback(
    async (targets: CropRegion[]) => {
      if (!pdfDoc || targets.length === 0) return;

      const resolvedDims: Record<number, { widthPt: number; heightPt: number }> = {
        ...pageDimsMap,
      };
      for (const c of targets) {
        if (!resolvedDims[c.pageNumber]) {
          try {
            resolvedDims[c.pageNumber] = await getPageDimensions(pdfDoc, c.pageNumber);
          } catch {
            resolvedDims[c.pageNumber] = { widthPt: 595, heightPt: 842 };
          }
        }
      }

      const newCrops = buildDuplicatedCropBatch(
        cropsRef.current,
        targets,
        resolvedDims,
        settings.namingPattern,
        lang
      );
      if (newCrops.length === 0) return;

      cropsRef.current = [...cropsRef.current, ...newCrops];
      setCropsHistory((prev) => pushHistory(prev, [...prev.present, ...newCrops]));

      const newIds = newCrops.map((c) => c.id);
      setSelectedCropIds(newIds);
      setSelectedCropId(newIds[newIds.length - 1] ?? null);

      const results = await Promise.all(
        newCrops.map(async (nc) => {
          try {
            const res = await extractCropFromPdf(pdfDoc, nc);
            return { id: nc.id, status: 'ready' as const, res };
          } catch {
            return { id: nc.id, status: 'error' as const, res: null };
          }
        })
      );

      const resultMap = new Map(results.map((r) => [r.id, r]));
      setCropsHistory((prev) => ({
        ...prev,
        present: prev.present.map((c) => {
          const entry = resultMap.get(c.id);
          if (!entry) return c;
          if (entry.res) {
            return {
              ...c,
              thumbnailDataUrl: entry.res.thumbnailDataUrl,
              outputWidthPx: entry.res.widthPx,
              outputHeightPx: entry.res.heightPx,
              actualBytes: entry.res.bytes,
              status: 'ready',
            };
          }
          return { ...c, status: 'error' };
        }),
      }));
    },
    [pdfDoc, pageDimsMap, settings.namingPattern, lang]
  );

  const handleDuplicateSelectedCrops = useCallback(async () => {
    const activeIds =
      selectedCropIds.length > 0 ? selectedCropIds : selectedCropId ? [selectedCropId] : [];
    if (activeIds.length === 0) return;
    const idSet = new Set(activeIds);
    const targets = cropsRef.current.filter((c) => idSet.has(c.id));
    await handleDuplicateCrops(targets);
  }, [selectedCropIds, selectedCropId, handleDuplicateCrops]);

  const handleExportSingleCrop = async (crop: CropRegion) => {
    if (!pdfDoc) return;
    const res = await extractCropFromPdf(pdfDoc, crop);
    const ext = crop.format === 'jpeg' ? 'jpg' : crop.format;
    const url = URL.createObjectURL(res.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${crop.name}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleLocateCrop = (crop: CropRegion) => {
    setCurrentPage(crop.pageNumber);
    setSelectedCropId(crop.id);
    setSelectedCropIds([crop.id]);
    setHighlightedCropId(crop.id);
    setTimeout(() => setHighlightedCropId(null), 2200);
  };

  const handleAutoDetect = async () => {
    if (!pdfDoc) return;
    const proposed = await autoDetectPageContent(pdfDoc, currentPage);
    if (proposed) {
      setProposedAutoCrop({ pageNumber: currentPage, rect: proposed });
    } else {
      setNoticeBanner(
        lang === 'ar'
          ? 'لم يتم العثور على عناصر بارزة للاكتشاف التلقائي في هذه الصفحة.'
          : 'No distinct content region detected on this page.'
      );
    }
  };

  // Fit Page / Fit Width calculations using actual viewport width & height
  const handleFitWidth = async () => {
    if (!pdfDoc || !scrollContainerRef.current) return;
    const dims = pageDimsMap[currentPage] || (await getPageDimensions(pdfDoc, currentPage));
    const rot = rotations[currentPage] || 0;
    const wPt = rot === 90 || rot === 270 ? dims.heightPt : dims.widthPt;
    const availW = Math.max(200, scrollContainerRef.current.clientWidth - 64);
    setZoom(+(availW / wPt).toFixed(2));
  };

  const handleFitPage = async () => {
    if (!pdfDoc || !scrollContainerRef.current) return;
    const dims = pageDimsMap[currentPage] || (await getPageDimensions(pdfDoc, currentPage));
    const rot = rotations[currentPage] || 0;
    const wPt = rot === 90 || rot === 270 ? dims.heightPt : dims.widthPt;
    const hPt = rot === 90 || rot === 270 ? dims.widthPt : dims.heightPt;
    const availW = Math.max(200, scrollContainerRef.current.clientWidth - 64);
    const availH = Math.max(200, scrollContainerRef.current.clientHeight - 64);
    setZoom(+Math.min(availW / wPt, availH / hPt).toFixed(2));
  };

  useEffect(() => {
    if (confirmDeleteState) {
      confirmDeleteExecuteBtnRef.current?.focus();
    }
  }, [confirmDeleteState]);

  // Keyboard shortcuts (safe when typing inside inputs!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (confirmDeleteState) {
        if (e.key === 'Enter' && document.activeElement !== confirmDeleteCancelBtnRef.current) {
          e.preventDefault();
          executeDeleteCrops(confirmDeleteState.ids);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setConfirmDeleteState(null);
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditingText) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if (mod && key === 's') {
        e.preventDefault();
        persistCurrentProject(true);
      } else if (mod && !e.shiftKey && key === 'z') {
        e.preventDefault();
        setCropsHistory((h) => undoHistory(h));
      } else if ((mod && key === 'y') || (mod && e.shiftKey && key === 'z')) {
        e.preventDefault();
        setCropsHistory((h) => redoHistory(h));
      } else if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setZoom((z) => Math.min(6, +(z + 0.25).toFixed(2)));
      } else if (mod && e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(0.2, +(z - 0.25).toFixed(2)));
      } else if (mod && e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentPage((p) => Math.min(pageCount, p + 1));
      } else if (mod && e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentPage((p) => Math.max(1, p - 1));
      } else if (e.key === 'Delete') {
        const activeIds =
          selectedCropIds.length > 0 ? selectedCropIds : selectedCropId ? [selectedCropId] : [];
        if (activeIds.length > 0) {
          e.preventDefault();
          setConfirmDeleteState({
            ids: activeIds,
            label:
              activeIds.length > 1
                ? `${t(lang, 'confirmBulkDelete')} (${activeIds.length})`
                : t(lang, 'confirmDeleteCrop'),
          });
        }
      } else if (e.key === 'Escape') {
        if (proposedAutoCrop) setProposedAutoCrop(null);
        else {
          setSelectedCropId(null);
          setSelectedCropIds([]);
        }
      } else if (
        !mod &&
        !editingCrop &&
        !driveModalMode &&
        !exportModalOpen &&
        !settingsModalOpen &&
        !projectsModalOpen &&
        !applyPagesOpen &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        const activeIds =
          selectedCropIds.length > 0 ? selectedCropIds : selectedCropId ? [selectedCropId] : [];
        if (activeIds.length === 0) return;

        e.preventDefault();
        const step = e.shiftKey ? 12 : 2;
        const screenDx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
        const screenDy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;

        const idSet = new Set(activeIds);
        const updates: Array<{ id: string; rect: PdfRect; points?: PdfPoint[] }> = [];
        for (const c of cropsRef.current) {
          if (!idSet.has(c.id)) continue;
          const dims = pageDimsMap[c.pageNumber] || { widthPt: 595, heightPt: 842 };
          const rot = rotations[c.pageNumber] || 0;
          const moved = translateCropRectAndPoints(
            c.rect,
            c.points,
            screenDx,
            screenDy,
            rot,
            dims.widthPt,
            dims.heightPt
          );
          updates.push({ id: c.id, rect: moved.rect, points: moved.points });
        }
        if (updates.length > 0) {
          handleBatchUpdateCropsGeometry(updates);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    pageCount,
    selectedCropId,
    selectedCropIds,
    lang,
    proposedAutoCrop,
    pageDimsMap,
    rotations,
    editingCrop,
    driveModalMode,
    exportModalOpen,
    settingsModalOpen,
    projectsModalOpen,
    applyPagesOpen,
    confirmDeleteState,
    executeDeleteCrops,
    persistCurrentProject,
    handleBatchUpdateCropsGeometry,
  ]);

  // Export & Import .pdfcrop.json project files
  const handleExportProjectJson = () => {
    if (!projectMeta) return;
    const data: PersistedProject = {
      meta: { ...projectMeta, cropCount: crops.length, updatedAt: Date.now() },
      crops: crops.map((c) => ({ ...c, thumbnailDataUrl: undefined })),
      settings,
      viewerState: { currentPage, zoom, viewMode, rotations, activeTool },
      driveDestination,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectMeta.fileName.replace(/\.pdf$/i, '')}.pdfcrop.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleImportProjectJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as PersistedProject;
      if (!parsed.meta || !Array.isArray(parsed.crops)) {
        throw new Error('Invalid project file');
      }
      const existing = await loadProjectFromIndexedDb(parsed.meta.id);
      if (existing && existing.pdfBytes) {
        await openRestoredProject(parsed, existing.pdfBytes);
      } else {
        setPendingRelinkProject(parsed);
        setNoticeBanner(
          `${t(lang, 'relinkPdfNotice')}: ${parsed.meta.fileName}`
        );
        fileInputRef.current?.click();
      }
    } catch {
      setImportError(lang === 'ar' ? 'ملف المشروع غير صالح' : 'Invalid project file');
    }
  };

  // Vertical resize drag for Results Table
  const startResultsResize = (e: React.PointerEvent) => {
    const startY = e.clientY;
    const startH = resultsHeightPx;
    const onMove = (ev: PointerEvent) => {
      const delta = startY - ev.clientY;
      setResultsHeightPx(Math.min(540, Math.max(140, startH + delta)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      workspaceRef.current?.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleCloseDocument = useCallback(async () => {
    if (projectMeta && pdfDoc) {
      await persistCurrentProject(false);
    }
    clearLastProjectId();
    try {
      await pdfDoc?.cleanup?.();
    } catch {
      // ignore pdfjs cleanup errors
    }
    setPdfDoc(null);
    setPdfBytes(null);
    setProjectMeta(null);
    savedPdfBytesProjectIdRef.current = null;
    setPageCount(0);
    setPageDimsMap({});
    setPendingRelinkProject(null);
    setCurrentPage(1);
    setZoom(1.0);
    setRotations({});
    setCropsHistory(resetHistory([]));
    setSelectedCropId(null);
    setSelectedCropIds([]);
    setHighlightedCropId(null);
    setSelectedRowIds(new Set());
    setCopiedCrop(null);
    setProposedAutoCrop(null);
    setEditingCrop(null);
    setExportModalOpen(false);
    setApplyPagesOpen(false);
    setConfirmDeleteState(null);
    setToolbarsHidden(false);
    setSaveStatus('idle');
    await refreshRecentProjects();
  }, [projectMeta, pdfDoc, persistCurrentProject, refreshRecentProjects]);

  const handlePageVisible = useCallback((p: number) => setCurrentPage(p), []);
  const handleSelectCropStable = useCallback((id: string | null) => {
    setSelectedCropId(id);
    setSelectedCropIds(id ? [id] : []);
  }, []);
  const handleToggleSelectCrop = useCallback((cropId: string, multiSelect: boolean) => {
    const next = toggleCropSelection(selectedCropIdsRef.current, cropId, multiSelect);
    selectedCropIdsRef.current = next;
    setSelectedCropIds(next);
    setSelectedCropId(
      next.length === 0 ? null : next.includes(cropId) ? cropId : next[next.length - 1]
    );
  }, []);
  const handlePageDimensionsLoaded = useCallback((p: number, dims: PageDimensions) => {
    setPageDimsMap((prev) => (prev[p] ? prev : { ...prev, [p]: dims }));
  }, []);

  const selectedCrop = crops.find((c) => c.id === selectedCropId) || null;

  return (
    <div
      ref={workspaceRef}
      className="h-dvh w-full flex flex-col overflow-clip bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 safe-area-shell"
    >
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFilesSelected(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={projectJsonInputRef}
        type="file"
        accept=".json,.pdfcrop.json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportProjectJsonFile(f);
          e.target.value = '';
        }}
      />

      {(!pdfDoc || !toolbarsHidden) && (
        <TopBar
          lang={lang}
          theme={theme}
          hasDocument={!!pdfDoc}
          fileName={projectMeta?.fileName || null}
          saveStatus={saveStatus}
          cropCount={crops.length}
          canUndo={cropsHistory.past.length > 0}
          canRedo={cropsHistory.future.length > 0}
          driveUser={driveUser}
          driveConnected={driveConnected}
          driveExpired={driveExpired}
          onImportLocalClick={() => fileInputRef.current?.click()}
          onOpenDriveBrowser={() => setDriveModalMode('import')}
          onSaveProject={() => persistCurrentProject(true)}
          onOpenProjectsModal={() => setProjectsModalOpen(true)}
          onOpenExportModal={() => setExportModalOpen(true)}
          onOpenSettingsModal={() => setSettingsModalOpen(true)}
          onUndo={() => setCropsHistory((h) => undoHistory(h))}
          onRedo={() => setCropsHistory((h) => redoHistory(h))}
          onToggleTheme={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
          onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
          onConnectDrive={() => {
            handleDriveSignIn(false).catch((err) => {
              setNoticeBanner(formatDriveAuthError(err, lang));
            });
          }}
          onDisconnectDrive={() => {
            handleDriveDisconnect().catch(() => {});
          }}
          onSwitchDriveAccount={() => {
            handleDriveSignIn(true).catch((err) => {
              setNoticeBanner(formatDriveAuthError(err, lang));
            });
          }}
          onCloseDocument={handleCloseDocument}
        />
      )}

      {pdfDoc && toolbarsHidden && (
        <button
          type="button"
          onClick={() => setToolbarsHidden(false)}
          aria-expanded={false}
          title={t(lang, 'showToolbars')}
          className="fixed top-2.5 end-3 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 shadow-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <PanelTopOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>{t(lang, 'showToolbars')}</span>
        </button>
      )}

      {/* Non-blocking Notice Banner */}
      {noticeBanner && (
        <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between">
          <span>{noticeBanner}</span>
          <button
            type="button"
            onClick={() => setNoticeBanner(null)}
            className="font-semibold underline"
          >
            {t(lang, 'close')}
          </button>
        </div>
      )}

      {!pdfDoc ? (
        <WelcomeEmptyState
          lang={lang}
          recentProjects={recentProjects}
          isImporting={isImporting}
          importProgress={importProgress}
          importFileName={importFileName}
          importError={importError}
          onCancelImport={() => importAbortRef.current?.abort()}
          onFilesSelected={handleFilesSelected}
          onOpenFileDialog={() => fileInputRef.current?.click()}
          onOpenDriveBrowser={() => setDriveModalMode('import')}
          onLoadSamplePdf={handleLoadSamplePdf}
          onImportProjectFile={() => projectJsonInputRef.current?.click()}
          onRestoreRecentProject={async (id) => {
            const res = await loadProjectFromIndexedDb(id);
            if (res && res.pdfBytes) {
              await openRestoredProject(res.project, res.pdfBytes);
            } else if (res) {
              setPendingRelinkProject(res.project);
              setNoticeBanner(`${t(lang, 'relinkPdfNotice')}: ${res.project.meta.fileName}`);
              fileInputRef.current?.click();
            }
          }}
          onDeleteRecentProject={async (id) => {
            await deleteProjectFromIndexedDb(id);
            await refreshRecentProjects();
          }}
        />
      ) : (
        <>
          {!toolbarsHidden && (
            <PdfToolbar
              lang={lang}
              currentPage={currentPage}
              pageCount={pageCount}
              zoom={zoom}
              viewMode={viewMode}
              showThumbnails={showThumbnails}
              showResults={showResults}
              cropCount={crops.length}
              toolbarsHidden={toolbarsHidden}
              isFullscreen={isFullscreen}
              activeTool={activeTool}
              lastDrawTool={lastDrawTool}
              settings={settings}
              hasSelectedCrop={selectedCropIds.length > 0 || !!selectedCrop}
              hasCopiedCrop={!!copiedCrop}
              templates={templates}
              onToggleThumbnails={() => setShowThumbnails((v) => !v)}
              onToggleResults={() => setShowResults((v) => !v)}
              onToggleToolbars={() => setToolbarsHidden((v) => !v)}
            onPageChange={(p) => setCurrentPage(p)}
            onZoomChange={(z) => setZoom(z)}
            onFitPage={handleFitPage}
            onFitWidth={handleFitWidth}
            onResetView={() => {
              setZoom(1);
              setRotations({});
            }}
            onRotateLeft={() =>
              setRotations((prev) => ({
                ...prev,
                [currentPage]: (((prev[currentPage] || 0) + 270) % 360) as PageRotation,
              }))
            }
            onRotateRight={() =>
              setRotations((prev) => ({
                ...prev,
                [currentPage]: (((prev[currentPage] || 0) + 90) % 360) as PageRotation,
              }))
            }
            onToggleViewMode={() =>
              setViewMode((m) => (m === 'single' ? 'continuous' : 'single'))
            }
            onToggleFullscreen={handleToggleFullscreen}
            onSelectTool={(tool) => {
              setActiveTool(tool);
              if (tool !== 'select' && tool !== 'pan') {
                setLastDrawTool(tool);
              }
            }}
            onRepeatLastTool={() => setActiveTool(lastDrawTool)}
            onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
            onCopyCrop={() => {
              if (selectedCrop) setCopiedCrop(selectedCrop);
            }}
            onPasteCrop={() => {
              if (!copiedCrop) return;
              const dims = pageDimsMap[currentPage] || { widthPt: 595, heightPt: 842 };
              const clamped = clampRectToPage(copiedCrop.rect, dims.widthPt, dims.heightPt);
              handleCreateCrop({
                pageNumber: currentPage,
                shape: copiedCrop.shape,
                rect: clamped,
                points: copiedCrop.points
                  ? scalePointsIntoRect(copiedCrop.points, copiedCrop.rect, clamped)
                  : undefined,
                aspectRatioLocked: copiedCrop.aspectRatioLocked,
              });
            }}
            onDuplicateCrop={() => {
              handleDuplicateSelectedCrops();
            }}
            onOpenApplyToPages={() => {
              if (selectedCrop) setApplyPagesOpen(true);
            }}
            onAutoDetectContent={handleAutoDetect}
            onAutoTrimMargins={handleAutoDetect}
            onSaveTemplate={() => {
              if (!selectedCrop) return;
              const tpl: CropTemplate = {
                id: `tpl_${Date.now()}`,
                name: selectedCrop.name,
                shape: selectedCrop.shape,
                rect: selectedCrop.rect,
                aspectRatio: selectedCrop.aspectRatioLocked,
                dpi: selectedCrop.dpi,
              };
              const next = [tpl, ...templates].slice(0, 20);
              setTemplates(next);
              saveTemplates(next);
            }}
              onApplyTemplate={(tpl) => {
                const dims = pageDimsMap[currentPage] || { widthPt: 595, heightPt: 842 };
                const clamped = clampRectToPage(tpl.rect, dims.widthPt, dims.heightPt);
                handleCreateCrop({
                  pageNumber: currentPage,
                  shape: tpl.shape,
                  rect: clamped,
                  aspectRatioLocked: tpl.aspectRatio,
                });
              }}
            />
          )}

          <div className="flex-1 flex min-h-0 overflow-hidden relative">
            {showThumbnails && (
              <>
                <div
                  className="fixed inset-0 z-30 bg-slate-950/40 md:hidden"
                  onClick={() => setShowThumbnails(false)}
                  aria-hidden="true"
                />
                <ThumbnailSidebar
                  lang={lang}
                  pdfDoc={pdfDoc}
                  pageCount={pageCount}
                  currentPage={currentPage}
                  crops={crops}
                  onSelectPage={(p) => {
                    setCurrentPage(p);
                    if (typeof window !== 'undefined' && window.innerWidth < 768) {
                      setShowThumbnails(false);
                    }
                  }}
                  onClose={() => setShowThumbnails(false)}
                />
              </>
            )}

            {/* Main PDF Viewport + Bottom Resizable Results Table */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              <PdfViewport
                lang={lang}
                pdfDoc={pdfDoc}
                pageCount={pageCount}
                currentPage={currentPage}
                zoom={zoom}
                viewMode={viewMode}
                rotations={rotations}
                activeTool={activeTool}
                settings={settings}
                crops={crops}
                selectedCropId={selectedCropId}
                selectedCropIds={selectedCropIds}
                highlightedCropId={highlightedCropId}
                proposedAutoCrop={proposedAutoCrop}
                pageDimsMap={pageDimsMap}
                showThumbnails={showThumbnails}
                showResults={showResults}
                toolbarsHidden={toolbarsHidden}
                canUndo={cropsHistory.past.length > 0}
                canRedo={cropsHistory.future.length > 0}
                scrollContainerRef={scrollContainerRef}
                onPageVisible={handlePageVisible}
                onPageChange={(p) => setCurrentPage(p)}
                onUndo={() => setCropsHistory((h) => undoHistory(h))}
                onRedo={() => setCropsHistory((h) => redoHistory(h))}
                onSelectCrop={handleSelectCropStable}
                onToggleSelectCrop={handleToggleSelectCrop}
                onSelectTool={(tool) => {
                  setActiveTool(tool);
                  if (tool !== 'select' && tool !== 'pan') {
                    setLastDrawTool(tool);
                  }
                }}
                onZoomChange={(z) => setZoom(z)}
                onFitPage={handleFitPage}
                onFitWidth={handleFitWidth}
                onResetView={() => {
                  setZoom(1);
                  setRotations({});
                }}
                onToggleViewMode={() =>
                  setViewMode((m) => (m === 'single' ? 'continuous' : 'single'))
                }
                onToggleThumbnails={() => setShowThumbnails((v) => !v)}
                onToggleResults={() => setShowResults((v) => !v)}
                onToggleToolbars={() => setToolbarsHidden((v) => !v)}
                onDuplicateSelectedCrop={() => {
                  handleDuplicateSelectedCrops();
                }}
                onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
                onCreateCrop={handleCreateCrop}
                onUpdateCropGeometry={handleUpdateCropGeometry}
                onBatchUpdateCropsGeometry={handleBatchUpdateCropsGeometry}
                onAcceptAutoProposal={() => {
                  if (proposedAutoCrop) {
                    handleCreateCrop({
                      pageNumber: proposedAutoCrop.pageNumber,
                      shape: 'rect',
                      rect: proposedAutoCrop.rect,
                    });
                    setProposedAutoCrop(null);
                  }
                }}
                onDiscardAutoProposal={() => setProposedAutoCrop(null)}
                onPageDimensionsLoaded={handlePageDimensionsLoaded}
              />

              {showResults && (
                <>
                  {/* Drag Resize Divider */}
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    onPointerDown={startResultsResize}
                    className="h-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-blue-400 dark:hover:bg-blue-600 cursor-row-resize shrink-0 transition-colors"
                  />
                  <div style={{ height: `${resultsHeightPx}px` }} className="shrink-0 min-h-[140px] max-h-[48dvh] md:max-h-none">
                    <ResultsTable
                      lang={lang}
                      crops={crops}
                      pageCount={pageCount}
                      selectedCropIds={selectedRowIds}
                      activeCropId={selectedCropId}
                      onToggleSelectRow={(id) =>
                        setSelectedRowIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        })
                      }
                      onToggleSelectAll={(ids) => {
                        setSelectedRowIds((prev) => {
                          const allIn = ids.every((id) => prev.has(id));
                          const next = new Set(prev);
                          if (allIn) ids.forEach((id) => next.delete(id));
                          else ids.forEach((id) => next.add(id));
                          return next;
                        });
                      }}
                      onSelectActiveCrop={(crop) => handleLocateCrop(crop)}
                      onRenameCrop={handleRenameCrop}
                      onEditCrop={(crop) => setEditingCrop(crop)}
                      onLocateCrop={handleLocateCrop}
                      onDuplicateCrop={(crop) => handleDuplicateCrops([crop])}
                      onExportSingleCrop={handleExportSingleCrop}
                      onDeleteCrop={(id) =>
                        setConfirmDeleteState({
                          ids: [id],
                          label: t(lang, 'confirmDeleteCrop'),
                        })
                      }
                      onBulkDelete={(ids) =>
                        setConfirmDeleteState({
                          ids,
                          label: `${t(lang, 'confirmBulkDelete')} (${ids.length})`,
                        })
                      }
                      onBatchEditAllDpiFormat={handleBatchUpdateAllDpiFormat}
                      onReorderCrops={handleReorderCrops}
                      onExportSelected={() => setExportModalOpen(true)}
                      onExportAll={() => {
                        setSelectedRowIds(new Set());
                        setExportModalOpen(true);
                      }}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {/* Crop Editor Modal */}
      {editingCrop && pdfDoc && (
        <CropEditorModal
          lang={lang}
          pdfDoc={pdfDoc}
          crop={editingCrop}
          crops={crops}
          onSelectCrop={(nextCrop) => {
            setEditingCrop(nextCrop);
            setSelectedCropId(nextCrop.id);
            setSelectedCropIds([nextCrop.id]);
            setCurrentPage(nextCrop.pageNumber);
          }}
          onApply={(updated) => {
            setCropsHistory((prev) =>
              pushHistory(
                prev,
                prev.present.map((c) =>
                  c.id === editingCrop.id
                    ? {
                        ...c,
                        ...updated,
                        status: 'edited',
                        updatedAt: Date.now(),
                      }
                    : c
                )
              )
            );
            setEditingCrop(null);
          }}
          onClose={() => setEditingCrop(null)}
        />
      )}

      {/* Google Drive Modal (Import or Pick Destination Folder) */}
      {driveModalMode && (
        <GoogleDriveModal
          lang={lang}
          mode={driveModalMode}
          isConnected={driveConnected}
          isExpired={driveExpired}
          driveUser={driveUser}
          initialDestination={driveDestination}
          onSignIn={handleDriveSignIn}
          onDisconnect={handleDriveDisconnect}
          onImportFiles={handleImportDriveFiles}
          onSelectFolder={(folderId, path) => {
            setDriveDestination({ folderId, pathNames: path });
            setDriveModalMode(null);
          }}
          onClose={() => setDriveModalMode(null)}
        />
      )}

      {/* Batch Export Modal */}
      {exportModalOpen && pdfDoc && projectMeta && (
        <ExportModal
          lang={lang}
          pdfDoc={pdfDoc}
          pdfFileName={projectMeta.fileName}
          crops={crops}
          selectedCropIds={selectedRowIds}
          currentPage={currentPage}
          settings={settings}
          driveConnected={driveConnected}
          driveDestination={driveDestination}
          onChooseDriveFolder={() => setDriveModalMode('pickFolder')}
          onRequireDriveAuth={() => setDriveModalMode('pickFolder')}
          onMarkExported={(ids) => {
            const setIds = new Set(ids);
            setCropsHistory((prev) => ({
              ...prev,
              present: prev.present.map((c) =>
                setIds.has(c.id) ? { ...c, status: 'exported' } : c
              ),
            }));
          }}
          onClose={() => setExportModalOpen(false)}
        />
      )}

      {/* Settings & Shortcuts Modal */}
      {settingsModalOpen && (
        <SettingsModal
          lang={lang}
          theme={theme}
          settings={settings}
          shortcuts={shortcuts}
          onChangeLang={setLang}
          onChangeTheme={setTheme}
          onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
          onUpdateShortcuts={(next) => {
            setShortcuts(next);
            saveShortcuts(next);
          }}
          onClose={() => setSettingsModalOpen(false)}
        />
      )}

      {/* Projects Manager Modal */}
      {projectsModalOpen && (
        <ProjectsModal
          lang={lang}
          hasActiveProject={!!projectMeta}
          projects={recentProjects}
          onRestoreProject={async (id) => {
            const res = await loadProjectFromIndexedDb(id);
            if (res && res.pdfBytes) {
              await openRestoredProject(res.project, res.pdfBytes);
            } else if (res) {
              setPendingRelinkProject(res.project);
              setNoticeBanner(`${t(lang, 'relinkPdfNotice')}: ${res.project.meta.fileName}`);
              fileInputRef.current?.click();
            }
          }}
          onDeleteProject={async (id) => {
            await deleteProjectFromIndexedDb(id);
            await refreshRecentProjects();
          }}
          onExportProjectJson={handleExportProjectJson}
          onImportProjectJson={() => projectJsonInputRef.current?.click()}
          onClose={() => setProjectsModalOpen(false)}
        />
      )}

      {/* Apply Crop to Multiple Pages Modal */}
      {applyPagesOpen && selectedCrop && (
        <ApplyPagesModal
          lang={lang}
          pageCount={pageCount}
          currentPage={currentPage}
          onApply={async (pages) => {
            for (const p of pages) {
              const dims =
                pageDimsMap[p] || (pdfDoc ? await getPageDimensions(pdfDoc, p) : { widthPt: 595, heightPt: 842 });
              const clamped = clampRectToPage(selectedCrop.rect, dims.widthPt, dims.heightPt);
              await handleCreateCrop({
                pageNumber: p,
                shape: selectedCrop.shape,
                rect: clamped,
                points: selectedCrop.points
                  ? scalePointsIntoRect(selectedCrop.points, selectedCrop.rect, clamped)
                  : undefined,
                aspectRatioLocked: selectedCrop.aspectRatioLocked,
              });
            }
          }}
          onClose={() => setApplyPagesOpen(false)}
        />
      )}

      {/* Delete Confirmation Dialog */}
      {confirmDeleteState && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {confirmDeleteState.label}
            </p>
            <div className="flex justify-end gap-2">
              <button
                ref={confirmDeleteCancelBtnRef}
                type="button"
                onClick={() => setConfirmDeleteState(null)}
                className="px-3.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                ref={confirmDeleteExecuteBtnRef}
                type="button"
                onClick={() => executeDeleteCrops(confirmDeleteState.ids)}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-md bg-red-600 text-white hover:bg-red-700"
              >
                {t(lang, 'deleteCrop')}
              </button>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator lang={lang} />
    </div>
  );
}
