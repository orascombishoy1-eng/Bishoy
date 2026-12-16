import React, { useMemo, useState } from 'react';
import {
  Search,
  Trash2,
  SlidersHorizontal,
  Crosshair,
  Copy,
  Download,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Columns3,
  Eye,
  EyeOff,
  X,
} from 'lucide-react';
import { CropRegion, ExportFormat, UiLang } from '../types/crop';
import { formatBytes } from '../utils/cropMath';
import { t } from '../utils/i18n';

interface ResultsTableProps {
  lang: UiLang;
  crops: CropRegion[];
  pageCount: number;
  selectedCropIds: Set<string>;
  activeCropId: string | null;
  onToggleSelectRow: (id: string) => void;
  onToggleSelectAll: (ids: string[]) => void;
  onSelectActiveCrop: (crop: CropRegion) => void;
  onRenameCrop: (id: string, name: string) => void;
  onEditCrop: (crop: CropRegion) => void;
  onLocateCrop: (crop: CropRegion) => void;
  onDuplicateCrop: (crop: CropRegion) => void;
  onExportSingleCrop: (crop: CropRegion) => void;
  onDeleteCrop: (id: string) => void;
  onBulkDelete: (ids: string[]) => void;
  onBatchEditAllDpiFormat: (dpi: number, format: ExportFormat) => Promise<void> | void;
  onReorderCrops: (fromIndex: number, toIndex: number) => void;
  onExportSelected: () => void;
  onExportAll: () => void;
}

type OptionalCol = 'page' | 'indexOnPage' | 'dimensions' | 'format' | 'size' | 'status';

export const ResultsTable: React.FC<ResultsTableProps> = ({
  lang,
  crops,
  pageCount,
  selectedCropIds,
  activeCropId,
  onToggleSelectRow,
  onToggleSelectAll,
  onSelectActiveCrop,
  onRenameCrop,
  onEditCrop,
  onLocateCrop,
  onDuplicateCrop,
  onExportSingleCrop,
  onDeleteCrop,
  onBulkDelete,
  onBatchEditAllDpiFormat,
  onReorderCrops,
  onExportSelected,
  onExportAll,
}) => {
  const [search, setSearch] = useState('');
  const [pageFilter, setPageFilter] = useState<number | 'all'>('all');
  const [sortBy, setSortBy] = useState<'order' | 'page' | 'name'>('order');
  const [thumbScale, setThumbScale] = useState(64);
  const [rowDensity, setRowDensity] = useState<'compact' | 'comfortable' | 'tall'>('comfortable');
  const [visibleCols, setVisibleCols] = useState<Record<OptionalCol, boolean>>({
    page: true,
    indexOnPage: true,
    dimensions: true,
    format: true,
    size: true,
    status: false,
  });
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [lightboxCrop, setLightboxCrop] = useState<CropRegion | null>(null);
  const [batchEditOpen, setBatchEditOpen] = useState(false);
  const [batchDpi, setBatchDpi] = useState<number>(300);
  const [batchFormat, setBatchFormat] = useState<ExportFormat>('png');
  const [isApplyingBatch, setIsApplyingBatch] = useState(false);
  const [showBarControls, setShowBarControls] = useState(true);

  const openBatchEditModal = () => {
    const first = crops[0];
    setBatchDpi(first?.dpi || 300);
    setBatchFormat(first?.format || 'png');
    setBatchEditOpen(true);
  };

  const handleApplyBatchEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (crops.length === 0 || isApplyingBatch) return;
    const safeDpi = Math.min(2400, Math.max(72, Math.round(Number(batchDpi) || 300)));
    setIsApplyingBatch(true);
    try {
      await onBatchEditAllDpiFormat(safeDpi, batchFormat);
      setBatchEditOpen(false);
    } finally {
      setIsApplyingBatch(false);
    }
  };

  // Column manual widths
  const [nameColWidth, setNameColWidth] = useState(180);

  const filteredCrops = useMemo(() => {
    let list = crops;
    if (pageFilter !== 'all') {
      list = list.filter((c) => c.pageNumber === pageFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((c) => c.name.toLowerCase().includes(q));
    }
    if (sortBy === 'page') {
      list = [...list].sort((a, b) => a.pageNumber - b.pageNumber || a.indexOnPage - b.indexOnPage);
    } else if (sortBy === 'name') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [crops, pageFilter, search, sortBy]);

  const canDragReorder = sortBy === 'order' && pageFilter === 'all' && !search.trim();

  const allFilteredSelected =
    filteredCrops.length > 0 && filteredCrops.every((c) => selectedCropIds.has(c.id));

  const rowPadClass =
    rowDensity === 'compact' ? 'py-1.5' : rowDensity === 'tall' ? 'py-3.5' : 'py-2.5';

  const pagesWithCrops = useMemo(() => {
    const s = new Set<number>();
    crops.forEach((c) => s.add(c.pageNumber));
    return Array.from(s).sort((a, b) => a - b);
  }, [crops]);

  return (
    <div
      data-testid="results-table-panel"
      className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col h-full overflow-hidden"
    >
      {/* Table Control Bar */}
      <div
        className={`px-2.5 sm:px-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 shrink-0 bg-slate-50/70 dark:bg-slate-900 ${
          showBarControls ? 'py-1.5 sm:py-2' : 'py-1 sm:py-1.5'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <div className="flex items-center gap-2 shrink-0">
            <h2 className="text-xs font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
              {t(lang, 'resultsTable')}
              <span className="ms-1.5 font-mono tabular-nums text-slate-500">
                ({filteredCrops.length})
              </span>
            </h2>
            <button
              type="button"
              data-testid="toggle-table-controls"
              onClick={() => {
                setShowBarControls((v) => {
                  if (v) setColMenuOpen(false);
                  return !v;
                });
              }}
              aria-expanded={showBarControls}
              aria-label={showBarControls ? t(lang, 'hideTableControls') : t(lang, 'showTableControls')}
              title={showBarControls ? t(lang, 'hideTableControls') : t(lang, 'showTableControls')}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                showBarControls
                  ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  : 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50'
              }`}
            >
              {showBarControls ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showBarControls ? t(lang, 'hideTableControls') : t(lang, 'showTableControls')}</span>
            </button>
          </div>

          {showBarControls && (
            <>
              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t(lang, 'searchCrops')}
                  aria-label={t(lang, 'searchCrops')}
                  className="ps-7 pe-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 w-32 sm:w-40 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              {/* Page Filter */}
              <select
                aria-label={t(lang, 'filterAllPages')}
                value={pageFilter}
                onChange={(e) =>
                  setPageFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
              >
                <option value="all">{t(lang, 'filterAllPages')}</option>
                {Array.from(
                  new Set([...pagesWithCrops, ...Array.from({ length: Math.min(pageCount, 50) }, (_, i) => i + 1)])
                )
                  .sort((a, b) => a - b)
                  .map((p) => (
                    <option key={p} value={p}>
                      {t(lang, 'filterPage')} {p}
                    </option>
                  ))}
              </select>

              {/* Sort */}
              <select
                aria-label={t(lang, 'sortByOrder')}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'order' | 'page' | 'name')}
                className="text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
              >
                <option value="order">{t(lang, 'sortByOrder')}</option>
                <option value="page">{t(lang, 'sortByPage')}</option>
                <option value="name">{t(lang, 'sortByName')}</option>
              </select>

              {/* Thumbnail Zoom Slider */}
              <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 ps-1.5 sm:ps-2 border-s border-slate-200 dark:border-slate-700">
                <span className="hidden sm:inline whitespace-nowrap">{t(lang, 'thumbSize')}:</span>
                <input
                  type="range"
                  min={36}
                  max={140}
                  value={thumbScale}
                  onChange={(e) => setThumbScale(Number(e.target.value))}
                  aria-label={t(lang, 'thumbSize')}
                  className="w-16 sm:w-20 accent-blue-600 cursor-pointer"
                />
              </div>

              {/* Row Density */}
              <select
                aria-label={t(lang, 'rowDensity')}
                value={rowDensity}
                onChange={(e) => setRowDensity(e.target.value as any)}
                className="text-xs px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <option value="compact">{lang === 'ar' ? 'صف مضغوط' : 'Compact'}</option>
                <option value="comfortable">{lang === 'ar' ? 'صف متوازن' : 'Normal'}</option>
                <option value="tall">{lang === 'ar' ? 'صف موسع' : 'Tall'}</option>
              </select>

              {/* Column Visibility Toggle */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setColMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50"
                >
                  <Columns3 className="w-3.5 h-3.5" />
                  <span>{t(lang, 'columns')}</span>
                </button>
                {colMenuOpen && (
                  <div className="absolute top-full mt-1 start-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-2 z-40 w-44 space-y-1 text-xs">
                    {(
                      [
                        ['page', t(lang, 'colPage')],
                        ['indexOnPage', t(lang, 'colIndexOnPage')],
                        ['dimensions', t(lang, 'colDimensions')],
                        ['format', t(lang, 'colFormat')],
                        ['size', t(lang, 'colSize')],
                        ['status', t(lang, 'colStatus')],
                      ] as [OptionalCol, string][]
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded cursor-pointer">
                        <input
                          type="checkbox"
                          checked={visibleCols[key]}
                          onChange={() =>
                            setVisibleCols((prev) => ({ ...prev, [key]: !prev[key] }))
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Bulk Actions */}
        {showBarControls && (
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedCropIds.size > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onBulkDelete(Array.from(selectedCropIds))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {t(lang, 'bulkDelete')} ({selectedCropIds.size})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onExportSelected}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t(lang, 'exportSelected')}</span>
                </button>
              </>
            )}
            {crops.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={openBatchEditModal}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{t(lang, 'batchEditAll')}</span>
                </button>
                <button
                  type="button"
                  onClick={onExportAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t(lang, 'exportAll')}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Data Table */}
      <div className="flex-1 overflow-auto">
        {filteredCrops.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-1">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {t(lang, 'noCropsYet')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              {t(lang, 'noCropsHint')}
            </p>
          </div>
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800/95 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="p-2 w-8 text-center">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={() =>
                      onToggleSelectAll(filteredCrops.map((c) => c.id))
                    }
                    aria-label={t(lang, 'colSelect')}
                  />
                </th>
                <th className="p-2 w-12 text-center font-mono">{t(lang, 'colOrder')}</th>
                <th
                  className="px-1.5 sm:px-2 py-2 text-start font-semibold relative min-w-[100px] sm:min-w-[180px]"
                  style={{ minWidth: nameColWidth !== 180 ? `${nameColWidth}px` : undefined }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>{t(lang, 'colName')}</span>
                    <button
                      type="button"
                      title="Widen name column"
                      onClick={() => setNameColWidth((w) => (w >= 280 ? 150 : w + 40))}
                      className="hidden sm:inline-block text-[10px] text-slate-400 hover:text-slate-700 px-1"
                    >
                      ↔
                    </button>
                  </div>
                </th>
                <th className="px-1.5 sm:px-2 py-2 text-start font-semibold">{t(lang, 'colThumbnail')}</th>
                <th className="px-1.5 sm:px-2 py-2 text-start font-semibold">{t(lang, 'colActions')}</th>
                {visibleCols.page && (
                  <th className="p-2 text-end font-semibold">{t(lang, 'colPage')}</th>
                )}
                {visibleCols.indexOnPage && (
                  <th className="p-2 text-end font-semibold">{t(lang, 'colIndexOnPage')}</th>
                )}
                {visibleCols.dimensions && (
                  <th className="p-2 text-end font-semibold">{t(lang, 'colDimensions')}</th>
                )}
                {visibleCols.format && (
                  <th className="p-2 text-start font-semibold">{t(lang, 'colFormat')}</th>
                )}
                {visibleCols.size && (
                  <th className="p-2 text-end font-semibold">{t(lang, 'colSize')}</th>
                )}
                {visibleCols.status && (
                  <th className="p-2 text-start font-semibold">{t(lang, 'colStatus')}</th>
                )}
                <th className="p-2 w-14 text-center font-semibold">{t(lang, 'colDelete')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCrops.map((crop, idx) => {
                const isSelected = selectedCropIds.has(crop.id);
                const isActive = activeCropId === crop.id;
                return (
                  <tr
                    key={crop.id}
                    data-testid={`crop-row-${crop.id}`}
                    draggable={canDragReorder}
                    onDragStart={() => setDraggedIdx(idx)}
                    onDragOver={(e) => {
                      if (canDragReorder) e.preventDefault();
                    }}
                    onDrop={() => {
                      if (canDragReorder && draggedIdx !== null && draggedIdx !== idx) {
                        onReorderCrops(draggedIdx, idx);
                      }
                      setDraggedIdx(null);
                    }}
                    onClick={() => onSelectActiveCrop(crop)}
                    className={`transition-colors ${
                      isActive
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className={`px-2 ${rowPadClass} text-center`} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelectRow(crop.id)}
                        aria-label={`${t(lang, 'colSelect')} ${crop.name}`}
                      />
                    </td>

                    <td className={`px-2 ${rowPadClass} text-center font-mono tabular-nums text-slate-500`}>
                      <div className="inline-flex items-center gap-1">
                        {canDragReorder && (
                          <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab" />
                        )}
                        <span>{idx + 1}</span>
                      </div>
                    </td>

                    {/* Column 1: Inline Editable Image Name */}
                    <td className={`px-2 ${rowPadClass}`} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        value={crop.name}
                        onChange={(e) => onRenameCrop(crop.id, e.target.value)}
                        aria-label={`${t(lang, 'colName')} ${crop.name}`}
                        className="w-full px-2 py-1 text-xs font-medium rounded border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-500 bg-transparent focus:bg-white dark:focus:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                      />
                    </td>

                    {/* Column 2: Aspect-Preserving Thumbnail */}
                    <td className={`px-2 ${rowPadClass}`}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLightboxCrop(crop);
                        }}
                        title={crop.name}
                        className="rounded border border-slate-200 dark:border-slate-700 checkerboard-bg overflow-hidden inline-flex items-center justify-center p-0.5 hover:border-blue-500 transition-colors"
                        style={{
                          maxWidth: `${thumbScale * 1.8}px`,
                          height: `${thumbScale}px`,
                          minWidth: '36px',
                        }}
                      >
                        {crop.thumbnailDataUrl ? (
                          <img
                            src={crop.thumbnailDataUrl}
                            alt={crop.name}
                            referrerPolicy="no-referrer"
                            className="max-w-full max-h-full w-auto h-auto object-contain"
                          />
                        ) : (
                          <span className="text-[10px] text-slate-400 px-2">...</span>
                        )}
                      </button>
                    </td>

                    {/* Column 3: Preview & Edit + Locate + Duplicate + Single Export */}
                    <td className={`px-2 ${rowPadClass}`} onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditCrop(crop)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:text-blue-600 whitespace-nowrap"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          <span>{t(lang, 'editCrop')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onLocateCrop(crop)}
                          title={t(lang, 'locateCrop')}
                          aria-label={`${t(lang, 'locateCrop')} ${crop.name}`}
                          className="p-1 rounded text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateCrop(crop)}
                          title={t(lang, 'duplicateCrop')}
                          aria-label={`${t(lang, 'duplicateCrop')} ${crop.name}`}
                          className="p-1 rounded text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onExportSingleCrop(crop)}
                          title={t(lang, 'exportImages')}
                          aria-label={`${t(lang, 'exportImages')} ${crop.name}`}
                          className="p-1 rounded text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {canDragReorder && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onReorderCrops(idx, idx - 1)}
                              aria-label={`${t(lang, 'moveUp')} ${crop.name}`}
                              className="p-1 rounded text-slate-400 hover:text-slate-700 disabled:opacity-25"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === filteredCrops.length - 1}
                              onClick={() => onReorderCrops(idx, idx + 1)}
                              aria-label={`${t(lang, 'moveDown')} ${crop.name}`}
                              className="p-1 rounded text-slate-400 hover:text-slate-700 disabled:opacity-25"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>

                    {visibleCols.page && (
                      <td className={`px-2 ${rowPadClass} text-end font-mono tabular-nums text-slate-700 dark:text-slate-300`}>
                        {crop.pageNumber}
                      </td>
                    )}
                    {visibleCols.indexOnPage && (
                      <td className={`px-2 ${rowPadClass} text-end font-mono tabular-nums text-slate-500`}>
                        {crop.indexOnPage}
                      </td>
                    )}
                    {visibleCols.dimensions && (
                      <td className={`px-2 ${rowPadClass} text-end font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap`}>
                        <span dir="ltr">{crop.outputWidthPx} × {crop.outputHeightPx}</span>
                      </td>
                    )}
                    {visibleCols.format && (
                      <td className={`px-2 ${rowPadClass} font-mono uppercase text-slate-600 dark:text-slate-300`}>
                        <span dir="ltr">{crop.format} · {crop.dpi}</span>
                      </td>
                    )}
                    {visibleCols.size && (
                      <td className={`px-2 ${rowPadClass} text-end font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap`}>
                        <span dir="ltr">{formatBytes(crop.actualBytes ?? crop.estimatedBytes)}</span>
                      </td>
                    )}
                    {visibleCols.status && (
                      <td className={`px-2 ${rowPadClass} text-slate-600 dark:text-slate-300`}>
                        {crop.status}
                      </td>
                    )}

                    {/* Column 4: Delete Row */}
                    <td className={`px-2 ${rowPadClass} text-center`} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => onDeleteCrop(crop.id)}
                        aria-label={`${t(lang, 'deleteCrop')} ${crop.name}`}
                        title={t(lang, 'deleteCrop')}
                        className="p-1.5 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Lightbox Full Thumbnail Preview */}
      {lightboxCrop && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2.5 sm:p-6"
          onClick={() => setLightboxCrop(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-4xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Eye className="w-4 h-4 text-blue-600 shrink-0" />
                <span>{lightboxCrop.name}</span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  ({lightboxCrop.outputWidthPx} × {lightboxCrop.outputHeightPx} px · {lightboxCrop.dpi} DPI)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxCrop(null)}
                aria-label={t(lang, 'close')}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 sm:p-6 overflow-auto checkerboard-bg flex items-center justify-center">
              {lightboxCrop.thumbnailDataUrl && (
                <img
                  src={lightboxCrop.thumbnailDataUrl}
                  alt={lightboxCrop.name}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[70vh] object-contain shadow"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Batch Edit All Images (DPI & Format Only) Modal */}
      {batchEditOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t(lang, 'batchEditModalTitle')}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setBatchEditOpen(false);
            }
          }}
          onClick={() => setBatchEditOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-3 sm:p-4"
        >
          <form
            onSubmit={handleApplyBatchEdit}
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {t(lang, 'batchEditModalTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBatchEditOpen(false)}
                aria-label={t(lang, 'close')}
                className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {t(lang, 'batchEditModalDesc')}{' '}
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  ({crops.length})
                </span>
              </p>

              {/* DPI Field */}
              <div className="space-y-2">
                <label
                  htmlFor="batch-edit-dpi-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  {t(lang, 'dpiLabel')} (DPI)
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[72, 150, 300, 600].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBatchDpi(preset)}
                      aria-pressed={batchDpi === preset}
                      className={`px-2 py-1.5 text-xs font-mono tabular-nums rounded-md border transition-colors ${
                        batchDpi === preset
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="batch-edit-dpi-input"
                    type="number"
                    min={72}
                    max={2400}
                    step={1}
                    value={batchDpi}
                    onChange={(e) => setBatchDpi(Number(e.target.value))}
                    aria-label={t(lang, 'dpiLabel')}
                    className="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <span className="text-xs font-mono text-slate-500 shrink-0">DPI</span>
                </div>
              </div>

              {/* Image Format Field */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {t(lang, 'formatLabel')}
                </span>
                <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t(lang, 'formatLabel')}>
                  {(['png', 'jpeg', 'webp', 'tiff'] as ExportFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setBatchFormat(fmt)}
                      aria-pressed={batchFormat === fmt}
                      className={`px-2 py-1.5 text-xs font-mono font-semibold uppercase rounded-md border transition-colors ${
                        batchFormat === fmt
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBatchEditOpen(false)}
                disabled={isApplyingBatch}
                className="px-3.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={isApplyingBatch}
                className="px-4 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {t(lang, 'applyToAllImages')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
