import React, { useState } from 'react';
import {
  PanelLeft,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  ScrollText,
  FileText,
  Square,
  Lasso,
  Pentagon,
  Circle,
  RectangleHorizontal,
  Ratio,
  Ruler,
  MousePointer,
  Hand,
  Copy,
  ClipboardPaste,
  Wand2,
  Scan,
  Lock,
  Unlock,
  Crosshair,
  Grid,
  Table2,
  BookmarkPlus,
  Layers,
  PanelTopClose,
  SlidersHorizontal,
} from 'lucide-react';
import { CropSettings, CropTemplate, CropTool, UiLang, ViewMode } from '../types/crop';
import { t } from '../utils/i18n';

interface PdfToolbarProps {
  lang: UiLang;
  currentPage: number;
  pageCount: number;
  zoom: number;
  viewMode: ViewMode;
  showThumbnails: boolean;
  showResults: boolean;
  cropCount?: number;
  toolbarsHidden: boolean;
  isFullscreen: boolean;
  activeTool: CropTool;
  lastDrawTool: CropTool;
  settings: CropSettings;
  hasSelectedCrop: boolean;
  hasCopiedCrop: boolean;
  templates: CropTemplate[];
  onToggleThumbnails: () => void;
  onToggleResults: () => void;
  onToggleToolbars: () => void;
  onPageChange: (page: number) => void;
  onZoomChange: (zoom: number) => void;
  onFitPage: () => void;
  onFitWidth: () => void;
  onResetView: () => void;
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onToggleViewMode: () => void;
  onToggleFullscreen: () => void;
  onSelectTool: (tool: CropTool) => void;
  onRepeatLastTool: () => void;
  onUpdateSettings: (patch: Partial<CropSettings>) => void;
  onCopyCrop: () => void;
  onPasteCrop: () => void;
  onDuplicateCrop: () => void;
  onOpenApplyToPages: () => void;
  onAutoDetectContent: () => void;
  onAutoTrimMargins: () => void;
  onSaveTemplate: () => void;
  onApplyTemplate: (tpl: CropTemplate) => void;
}

export const PdfToolbar: React.FC<PdfToolbarProps> = ({
  lang,
  currentPage,
  pageCount,
  zoom,
  viewMode,
  showThumbnails,
  showResults,
  cropCount,
  toolbarsHidden,
  isFullscreen,
  activeTool,
  lastDrawTool,
  settings,
  hasSelectedCrop,
  hasCopiedCrop,
  templates,
  onToggleThumbnails,
  onToggleResults,
  onToggleToolbars,
  onPageChange,
  onZoomChange,
  onFitPage,
  onFitWidth,
  onResetView,
  onRotateLeft,
  onRotateRight,
  onToggleViewMode,
  onToggleFullscreen,
  onSelectTool,
  onRepeatLastTool,
  onUpdateSettings,
  onCopyCrop,
  onPasteCrop,
  onDuplicateCrop,
  onOpenApplyToPages,
  onAutoDetectContent,
  onAutoTrimMargins,
  onSaveTemplate,
  onApplyTemplate,
}) => {
  const [pageInput, setPageInput] = useState(String(currentPage));
  const [customZoomOpen, setCustomZoomOpen] = useState(false);
  const [customDpiValue, setCustomDpiValue] = useState(String(settings.defaultDpi));
  const [templatesMenuOpen, setTemplatesMenuOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  React.useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  const handlePageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(pageInput, 10);
    if (!Number.isNaN(num)) {
      onPageChange(Math.min(Math.max(1, num), pageCount));
    } else {
      setPageInput(String(currentPage));
    }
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

  const activeToolDef = cropTools.find((ct) => ct.id === activeTool) || cropTools[2];
  const aspectPresets = ['1:1', '4:3', '16:9', '3:2', '2:3', 'custom'];
  const dpiPresets = [150, 300, 600, 1200];

  const renderToolSubOptions = () => (
    <>
      {activeTool === 'aspect' && (
        <div className="flex flex-wrap items-center gap-1 ms-1 ps-2 border-s border-slate-200 dark:border-slate-700">
          <select
            aria-label={t(lang, 'toolAspect')}
            value={settings.aspectRatioPreset}
            onChange={(e) => onUpdateSettings({ aspectRatioPreset: e.target.value })}
            className="text-xs font-mono px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
          >
            {aspectPresets.map((p) => (
              <option key={p} value={p}>
                {p === 'custom' ? (lang === 'ar' ? 'مخصص' : 'Custom') : p}
              </option>
            ))}
          </select>
          {settings.aspectRatioPreset === 'custom' && (
            <div className="flex items-center gap-1 text-xs font-mono">
              <input
                type="number"
                min={1}
                value={settings.customAspectW}
                onChange={(e) => onUpdateSettings({ customAspectW: Math.max(1, Number(e.target.value)) })}
                className="w-12 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                aria-label="Aspect Width"
              />
              <span>:</span>
              <input
                type="number"
                min={1}
                value={settings.customAspectH}
                onChange={(e) => onUpdateSettings({ customAspectH: Math.max(1, Number(e.target.value)) })}
                className="w-12 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                aria-label="Aspect Height"
              />
            </div>
          )}
        </div>
      )}

      {activeTool === 'fixed' && (
        <div className="flex flex-wrap items-center gap-1 ms-1 ps-2 border-s border-slate-200 dark:border-slate-700 text-xs font-mono">
          <input
            type="number"
            min={16}
            max={10000}
            value={settings.fixedWidthPx}
            onChange={(e) => onUpdateSettings({ fixedWidthPx: Math.max(16, Number(e.target.value)) })}
            className="w-16 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            aria-label="Fixed Width px"
          />
          <span>×</span>
          <input
            type="number"
            min={16}
            max={10000}
            value={settings.fixedHeightPx}
            onChange={(e) => onUpdateSettings({ fixedHeightPx: Math.max(16, Number(e.target.value)) })}
            className="w-16 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            aria-label="Fixed Height px"
          />
          <span className="text-slate-400">px</span>
        </div>
      )}
    </>
  );

  const renderAdvancedActions = () => (
    <div className="flex flex-wrap items-center gap-1 relative">
      <button
        type="button"
        onClick={onRepeatLastTool}
        title={`${t(lang, 'repeatLastTool')}: ${lastDrawTool}`}
        className="px-2 py-1 text-xs rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
      >
        {t(lang, 'repeatLastTool')}
      </button>

      <button
        type="button"
        onClick={onCopyCrop}
        disabled={!hasSelectedCrop}
        title={t(lang, 'copyCrop')}
        aria-label={t(lang, 'copyCrop')}
        className="p-1 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
      >
        <Copy className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={onPasteCrop}
        disabled={!hasCopiedCrop}
        title={t(lang, 'pasteCrop')}
        aria-label={t(lang, 'pasteCrop')}
        className="p-1 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
      >
        <ClipboardPaste className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={onDuplicateCrop}
        disabled={!hasSelectedCrop}
        className="px-2 py-1 text-xs rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 whitespace-nowrap"
      >
        {t(lang, 'duplicateCrop')}
      </button>

      <button
        type="button"
        onClick={onOpenApplyToPages}
        disabled={!hasSelectedCrop}
        className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 whitespace-nowrap"
      >
        <Layers className="w-3.5 h-3.5" />
        <span>{t(lang, 'applyToPages')}</span>
      </button>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      <button
        type="button"
        onClick={onAutoDetectContent}
        className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
      >
        <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
        <span>{t(lang, 'autoDetectBounds')}</span>
      </button>

      <button
        type="button"
        onClick={onAutoTrimMargins}
        className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
      >
        <Scan className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        <span>{t(lang, 'autoTrimMargins')}</span>
      </button>

      {/* Templates */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setTemplatesMenuOpen((v) => !v)}
          className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
          <span>{t(lang, 'templates')}</span>
        </button>
        {templatesMenuOpen && (
          <div className="absolute top-full mt-1 end-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-2 z-40 w-56 max-w-[calc(100vw-24px)] space-y-1.5">
            {hasSelectedCrop && (
              <button
                type="button"
                onClick={() => {
                  onSaveTemplate();
                  setTemplatesMenuOpen(false);
                }}
                className="w-full text-start px-2.5 py-1.5 text-xs font-medium rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
              >
                + {t(lang, 'saveTemplate')}
              </button>
            )}
            {templates.length === 0 ? (
              <p className="text-[11px] text-slate-400 px-2 py-1">
                {lang === 'ar' ? 'لا توجد قوالب محفوظة' : 'No saved templates'}
              </p>
            ) : (
              templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    onApplyTemplate(tpl);
                    setTemplatesMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <span className="truncate">{tpl.name}</span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {Math.round(tpl.rect.width)}×{Math.round(tpl.rect.height)}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* Guides / Crosshair / Lock Ratio */}
      <button
        type="button"
        onClick={() => onUpdateSettings({ showGuides: !settings.showGuides })}
        aria-pressed={settings.showGuides}
        title={t(lang, 'guides')}
        className={`p-1 rounded ${
          settings.showGuides
            ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <Grid className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onUpdateSettings({ showCenterCrosshair: !settings.showCenterCrosshair })}
        aria-pressed={settings.showCenterCrosshair}
        title={t(lang, 'centerCrosshair')}
        className={`p-1 rounded ${
          settings.showCenterCrosshair
            ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <Crosshair className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onUpdateSettings({ lockAspectRatio: !settings.lockAspectRatio })}
        aria-pressed={settings.lockAspectRatio}
        title={t(lang, 'lockAspect')}
        className={`p-1 rounded ${
          settings.lockAspectRatio
            ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300'
            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        {settings.lockAspectRatio ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
      </button>

      <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* DPI Selector */}
      <div className="flex items-center gap-1 text-xs">
        <span className="text-slate-500 dark:text-slate-400">{t(lang, 'dpiLabel')}:</span>
        <select
          aria-label={t(lang, 'dpiLabel')}
          value={dpiPresets.includes(settings.defaultDpi) ? settings.defaultDpi : 'custom'}
          onChange={(e) => {
            if (e.target.value === 'custom') {
              const val = Math.max(72, Math.min(2400, Number(customDpiValue) || 300));
              onUpdateSettings({ defaultDpi: val });
            } else {
              const val = Number(e.target.value);
              setCustomDpiValue(String(val));
              onUpdateSettings({ defaultDpi: val });
            }
          }}
          className="font-mono px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
        >
          {dpiPresets.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
          {!dpiPresets.includes(settings.defaultDpi) && (
            <option value="custom">{settings.defaultDpi}</option>
          )}
          <option value="custom">{t(lang, 'customDpi')}</option>
        </select>
        {!dpiPresets.includes(settings.defaultDpi) && (
          <input
            type="number"
            min={72}
            max={2400}
            value={customDpiValue}
            onChange={(e) => {
              setCustomDpiValue(e.target.value);
              const num = Number(e.target.value);
              if (num >= 72 && num <= 2400) {
                onUpdateSettings({ defaultDpi: num });
              }
            }}
            className="w-14 font-mono px-1 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
        )}
      </div>

      <label className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 ms-1 cursor-pointer whitespace-nowrap">
        <input
          type="checkbox"
          checked={settings.defaultTransparentBg}
          onChange={(e) => onUpdateSettings({ defaultTransparentBg: e.target.checked })}
          className="rounded border-slate-300"
        />
        <span>{t(lang, 'transparentBg')}</span>
      </label>
    </div>
  );

  return (
    <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0 select-none z-20">
      {/* Row 1: PDF Viewer Navigation & Essential Controls */}
      <div className="px-2 sm:px-3 py-1.5 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-x-1.5 sm:gap-x-2 gap-y-1.5">
        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={onToggleThumbnails}
            aria-pressed={showThumbnails}
            title={t(lang, 'thumbnails')}
            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              showThumbnails
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t(lang, 'thumbnails')}</span>
          </button>

          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

          {/* Pagination */}
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            disabled={currentPage <= 1}
            aria-label={t(lang, 'prevPage')}
            className="p-1 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" />
          </button>

          <form onSubmit={handlePageSubmit} className="flex items-center gap-1 text-xs font-mono tabular-nums">
            <input
              type="text"
              inputMode="numeric"
              aria-label={t(lang, 'filterPage')}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={handlePageSubmit}
              className="w-9 sm:w-11 px-1 sm:px-1.5 py-0.5 text-center rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <span className="text-slate-400">/</span>
            <span className="text-slate-600 dark:text-slate-300">{pageCount}</span>
          </form>

          <button
            type="button"
            onClick={() => onPageChange(Math.min(pageCount, currentPage + 1))}
            disabled={currentPage >= pageCount}
            aria-label={t(lang, 'nextPage')}
            className="p-1 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
          >
            <ChevronLeft className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" />
          </button>
        </div>

        {/* Zoom & Fit Controls */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(0.2, +(zoom - 0.25).toFixed(2)))}
            aria-label={t(lang, 'zoomOut')}
            title={`${t(lang, 'zoomOut')} (Ctrl+-)`}
            className="p-1 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <div className="relative flex items-center">
            <button
              type="button"
              onClick={() => setCustomZoomOpen((v) => !v)}
              className="px-1.5 sm:px-2 py-1 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 min-w-[46px] sm:min-w-[54px]"
            >
              {Math.round(zoom * 100)}%
            </button>

            {customZoomOpen && (
              <div className="absolute top-full mt-1 start-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-1.5 z-40 w-28 space-y-0.5">
                {[0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => {
                      onZoomChange(z);
                      setCustomZoomOpen(false);
                    }}
                    className="w-full text-start px-2 py-1 text-xs font-mono tabular-nums rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                  >
                    {Math.round(z * 100)}%
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onZoomChange(Math.min(6, +(zoom + 0.25).toFixed(2)))}
            aria-label={t(lang, 'zoomIn')}
            title={`${t(lang, 'zoomIn')} (Ctrl++)`}
            className="p-1 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          {/* Desktop Fit, Rotate & ViewMode inline */}
          <div className="hidden lg:flex items-center gap-1">
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

            <button
              type="button"
              onClick={onFitPage}
              className="px-2 py-1 text-xs font-medium rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {t(lang, 'fitPage')}
            </button>
            <button
              type="button"
              onClick={onFitWidth}
              className="px-2 py-1 text-xs font-medium rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {t(lang, 'fitWidth')}
            </button>
            <button
              type="button"
              onClick={() => onZoomChange(1)}
              className="px-2 py-1 text-xs font-medium rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {t(lang, 'actualSize')}
            </button>
            <button
              type="button"
              onClick={onResetView}
              className="px-2 py-1 text-xs font-medium rounded text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {t(lang, 'resetView')}
            </button>

            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

            <button
              type="button"
              onClick={onRotateLeft}
              aria-label={t(lang, 'rotateLeft')}
              title={t(lang, 'rotateLeft')}
              className="p-1 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRotateRight}
              aria-label={t(lang, 'rotateRight')}
              title={t(lang, 'rotateRight')}
              className="p-1 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleViewMode}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {viewMode === 'single' ? <FileText className="w-3.5 h-3.5" /> : <ScrollText className="w-3.5 h-3.5" />}
              <span>{viewMode === 'single' ? t(lang, 'singlePage') : t(lang, 'continuousScroll')}</span>
            </button>
          </div>
        </div>

        {/* Right: Mobile Tool/More toggles + Results Toggle, Hide Toolbars & Fullscreen */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          {/* Mobile (< md) Crop Tools Drawer Button */}
          <button
            type="button"
            onClick={() => {
              setMobileToolsOpen((v) => !v);
              setMobileMoreOpen(false);
            }}
            aria-expanded={mobileToolsOpen}
            title={t(lang, 'cropToolsLabel')}
            className={`md:hidden inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
              mobileToolsOpen
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
            }`}
          >
            {activeToolDef.icon}
            <span className="max-w-[70px] truncate">{activeToolDef.label}</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${mobileToolsOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Mobile & Portrait Tablet (< lg) Advanced Options Drawer Button */}
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen((v) => !v);
              setMobileToolsOpen(false);
            }}
            aria-expanded={mobileMoreOpen}
            title={t(lang, 'moreTools')}
            className={`lg:hidden inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
              mobileMoreOpen
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t(lang, 'moreTools')}</span>
          </button>

          <button
            type="button"
            onClick={onToggleResults}
            aria-pressed={showResults}
            title={showResults ? t(lang, 'hideResults') : t(lang, 'showResults')}
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              showResults
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{showResults ? t(lang, 'hideResults') : t(lang, 'showResults')}</span>
            {typeof cropCount === 'number' && (
              <span className="font-mono tabular-nums text-[11px] opacity-80">({cropCount})</span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleToolbars}
            aria-expanded={!toolbarsHidden}
            title={t(lang, 'hideToolbars')}
            className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <PanelTopClose className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t(lang, 'hideToolbars')}</span>
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? t(lang, 'exitFullscreen') : t(lang, 'fullscreen')}
            title={isFullscreen ? t(lang, 'exitFullscreen') : t(lang, 'fullscreen')}
            className="hidden sm:inline-flex p-1.5 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Tablet (md to <lg) & Mobile Expanded Crop Tools Drawer */}
      {(mobileToolsOpen || false) && (
        <div className="md:hidden px-2.5 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 space-y-2">
          <div className="grid grid-cols-3 gap-1">
            {cropTools.map((tool) => {
              const active = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    onSelectTool(tool.id);
                    if (tool.id !== 'aspect' && tool.id !== 'fixed') {
                      setMobileToolsOpen(false);
                    }
                  }}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span className="shrink-0">{tool.icon}</span>
                  <span className="truncate">{tool.label}</span>
                </button>
              );
            })}
          </div>
          {(activeTool === 'aspect' || activeTool === 'fixed') && (
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
              {renderToolSubOptions()}
            </div>
          )}
        </div>
      )}

      {/* Tablet (md to <lg) Inline Compact Crop Tools Row */}
      <div className="hidden md:flex lg:hidden px-3 py-1.5 border-b border-slate-100 dark:border-slate-800/80 flex-wrap items-center gap-1">
        {cropTools.map((tool) => {
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool.id)}
              aria-pressed={active}
              title={tool.label}
              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tool.icon}
              <span>{tool.label}</span>
            </button>
          );
        })}
        {renderToolSubOptions()}
      </div>

      {/* Mobile & Tablet (<lg) More Options Collapsible Panel */}
      {mobileMoreOpen && (
        <div className="lg:hidden px-2.5 sm:px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 space-y-2">
          <div className="flex flex-wrap items-center gap-1 pb-2 border-b border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onFitPage}
              className="px-2 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              {t(lang, 'fitPage')}
            </button>
            <button
              type="button"
              onClick={onFitWidth}
              className="px-2 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              {t(lang, 'fitWidth')}
            </button>
            <button
              type="button"
              onClick={() => onZoomChange(1)}
              className="px-2 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              {t(lang, 'actualSize')}
            </button>
            <button
              type="button"
              onClick={onResetView}
              className="px-2 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              {t(lang, 'resetView')}
            </button>
            <button
              type="button"
              onClick={onRotateLeft}
              aria-label={t(lang, 'rotateLeft')}
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRotateRight}
              aria-label={t(lang, 'rotateRight')}
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleViewMode}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              {viewMode === 'single' ? <FileText className="w-3.5 h-3.5" /> : <ScrollText className="w-3.5 h-3.5" />}
              <span>{viewMode === 'single' ? t(lang, 'singlePage') : t(lang, 'continuousScroll')}</span>
            </button>
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? t(lang, 'exitFullscreen') : t(lang, 'fullscreen')}
              className="sm:hidden p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
          {renderAdvancedActions()}
        </div>
      )}

      {/* Row 2 (Desktop lg+): All Precision Crop Tools & Settings Always Visible, Zero Scrollbar */}
      <div className="hidden lg:flex px-3 py-1.5 flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {cropTools.map((tool) => {
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTool(tool.id)}
                aria-pressed={active}
                title={tool.label}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tool.icon}
                <span>{tool.label}</span>
              </button>
            );
          })}
          {renderToolSubOptions()}
        </div>

        {renderAdvancedActions()}
      </div>
    </div>
  );
};

