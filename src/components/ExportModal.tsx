import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  X,
  Download,
  Cloud,
  FolderArchive,
  FolderOutput,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  CropRegion,
  CropSettings,
  DriveBreadcrumb,
  ExportFileStatus,
  ExportFormat,
  UiLang,
} from '../types/crop';
import {
  computeOutputPixelSize,
  estimateFileSizeBytes,
  formatBytes,
  resolveUniqueFilename,
} from '../utils/cropMath';
import { extractCropFromPdf, PdfDocumentProxy } from '../utils/pdfEngine';
import {
  createDriveFolder,
  DriveAuthExpiredError,
  findExistingFilesInFolder,
  uploadFileToDrive,
} from '../utils/googleDrive';
import { t } from '../utils/i18n';

interface ExportModalProps {
  lang: UiLang;
  pdfDoc: PdfDocumentProxy;
  pdfFileName: string;
  crops: CropRegion[];
  selectedCropIds: Set<string>;
  currentPage: number;
  settings: CropSettings;
  driveConnected: boolean;
  driveDestination: { folderId: string; pathNames: DriveBreadcrumb[] };
  onChooseDriveFolder: () => void;
  onRequireDriveAuth: () => void;
  onMarkExported: (cropIds: string[]) => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  lang,
  pdfDoc,
  pdfFileName,
  crops,
  selectedCropIds,
  currentPage,
  settings,
  driveConnected,
  driveDestination,
  onChooseDriveFolder,
  onRequireDriveAuth,
  onMarkExported,
  onClose,
}) => {
  const [scope, setScope] = useState<'all' | 'selected' | 'currentPage'>(
    selectedCropIds.size > 0 ? 'selected' : 'all'
  );
  const [destination, setDestination] = useState<'zip' | 'device' | 'drive'>('zip');
  const [format, setFormat] = useState<ExportFormat>(settings.defaultFormat);
  const [dpi, setDpi] = useState<number>(settings.defaultDpi);
  const [customDpi, setCustomDpi] = useState<string>(String(settings.defaultDpi));
  const [jpegQuality, setJpegQuality] = useState<number>(settings.defaultJpegQuality);
  const [preserveOrder, setPreserveOrder] = useState<boolean>(true);
  const [namingMode, setNamingMode] = useState<'table' | 'auto'>('table');
  const [prefix, setPrefix] = useState<string>('');
  const [suffix, setSuffix] = useState<string>('');
  const [folderName, setFolderName] = useState<string>(
    pdfFileName.replace(/\.pdf$/i, '') + '_crops'
  );

  const [isExporting, setIsExporting] = useState(false);
  const [jobStatuses, setJobStatuses] = useState<ExportFileStatus[]>([]);
  const [overwritePrompt, setOverwritePrompt] = useState<{
    conflicts: string[];
    existingMap: Map<string, string>;
    targetFolderId: string;
    targetList: { crop: CropRegion; fileName: string }[];
  } | null>(null);

  const targetCrops = useMemo(() => {
    let list = crops;
    if (scope === 'selected') {
      list = crops.filter((c) => selectedCropIds.has(c.id));
    } else if (scope === 'currentPage') {
      list = crops.filter((c) => c.pageNumber === currentPage);
    }
    if (!preserveOrder) {
      list = [...list].sort((a, b) => a.pageNumber - b.pageNumber || a.indexOnPage - b.indexOnPage);
    }
    return list;
  }, [crops, scope, selectedCropIds, currentPage, preserveOrder]);

  const plannedFiles = useMemo(() => {
    const used = new Set<string>();
    const ext = format === 'jpeg' ? 'jpg' : format;
    return targetCrops.map((crop, idx) => {
      const base =
        namingMode === 'auto'
          ? `p${String(crop.pageNumber).padStart(3, '0')}_c${String(crop.indexOnPage).padStart(
              2,
              '0'
            )}_${String(idx + 1).padStart(3, '0')}`
          : crop.name;
      const fullBase = `${prefix}${base}${suffix}`;
      const fileName = resolveUniqueFilename(fullBase, ext, used);
      const px = computeOutputPixelSize(crop.rect, dpi);
      const estBytes = estimateFileSizeBytes(px.widthPx, px.heightPx, format, jpegQuality);
      return { crop, fileName, px, estBytes };
    });
  }, [targetCrops, format, namingMode, prefix, suffix, dpi, jpegQuality]);

  const totalEstimatedBytes = plannedFiles.reduce((acc, f) => acc + f.estBytes, 0);

  const mimeForFormat = (fmt: ExportFormat) =>
    fmt === 'png'
      ? 'image/png'
      : fmt === 'tiff'
      ? 'image/tiff'
      : fmt === 'webp'
      ? 'image/webp'
      : 'image/jpeg';

  const triggerBrowserDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const updateJobStatus = (cropId: string, patch: Partial<ExportFileStatus>) => {
    setJobStatuses((prev) =>
      prev.map((j) => (j.cropId === cropId ? { ...j, ...patch } : j))
    );
  };

  const runDriveUploadList = async (
    items: { crop: CropRegion; fileName: string }[],
    targetFolderId: string,
    existingMap: Map<string, string>,
    overwriteBehavior: 'replace' | 'rename'
  ) => {
    setIsExporting(true);
    const usedNames = new Set(Array.from(existingMap.keys()));
    const succeededIds: string[] = [];

    for (const item of items) {
      let finalName = item.fileName;
      let existingId: string | undefined;

      if (existingMap.has(finalName.toLowerCase())) {
        if (overwriteBehavior === 'replace') {
          existingId = existingMap.get(finalName.toLowerCase());
        } else {
          const dotIdx = finalName.lastIndexOf('.');
          const base = dotIdx > 0 ? finalName.slice(0, dotIdx) : finalName;
          const ext = dotIdx > 0 ? finalName.slice(dotIdx + 1) : format;
          finalName = resolveUniqueFilename(base, ext, usedNames);
        }
      }

      try {
        updateJobStatus(item.crop.id, {
          fileName: finalName,
          status: 'processing',
          progress: 10,
          error: undefined,
        });
        const extracted = await extractCropFromPdf(pdfDoc, item.crop, {
          dpi,
          format,
          jpegQuality,
        });
        updateJobStatus(item.crop.id, { status: 'uploading', progress: 25 });

        const uploaded = await uploadFileToDrive({
          blob: extracted.blob,
          fileName: finalName,
          mimeType: mimeForFormat(format),
          parentFolderId: targetFolderId,
          existingFileId: existingId,
          onProgress: (pct) => {
            updateJobStatus(item.crop.id, {
              progress: Math.max(25, pct),
            });
          },
        });
        updateJobStatus(item.crop.id, {
          status: 'success',
          progress: 100,
          driveFileId: uploaded.id,
          bytes: extracted.bytes,
        });
        succeededIds.push(item.crop.id);
      } catch (err: any) {
        updateJobStatus(item.crop.id, {
          status: 'failed',
          error: err?.message || 'Upload failed',
        });
        if (err instanceof DriveAuthExpiredError) {
          onRequireDriveAuth();
          break;
        }
      }
    }

    if (succeededIds.length > 0) {
      onMarkExported(succeededIds);
    }
    setIsExporting(false);
  };

  const handleStartExport = async () => {
    if (plannedFiles.length === 0) return;

    if (destination === 'drive' && !driveConnected) {
      onRequireDriveAuth();
      return;
    }

    const initialStatuses: ExportFileStatus[] = plannedFiles.map((f) => ({
      cropId: f.crop.id,
      fileName: f.fileName,
      status: 'pending',
      progress: 0,
    }));
    setJobStatuses(initialStatuses);

    if (destination === 'drive') {
      setIsExporting(true);
      try {
        let targetFolderId = driveDestination.folderId || 'root';
        if (folderName.trim()) {
          const sub = await createDriveFolder(folderName.trim(), targetFolderId);
          targetFolderId = sub.id;
        }
        const existingMap = await findExistingFilesInFolder(targetFolderId);
        const conflicts = plannedFiles
          .filter((f) => existingMap.has(f.fileName.toLowerCase()))
          .map((f) => f.fileName);

        if (conflicts.length > 0) {
          setIsExporting(false);
          setOverwritePrompt({
            conflicts,
            existingMap,
            targetFolderId,
            targetList: plannedFiles.map((f) => ({ crop: f.crop, fileName: f.fileName })),
          });
          return;
        }

        await runDriveUploadList(
          plannedFiles.map((f) => ({ crop: f.crop, fileName: f.fileName })),
          targetFolderId,
          existingMap,
          'rename'
        );
      } catch (err: any) {
        setIsExporting(false);
        setJobStatuses((prev) =>
          prev.map((j) => ({ ...j, status: 'failed', error: err?.message || 'Drive error' }))
        );
        if (err instanceof DriveAuthExpiredError) {
          onRequireDriveAuth();
        }
      }
      return;
    }

    setIsExporting(true);

    if (destination === 'zip') {
      const zip = new JSZip();
      const folder = folderName.trim() ? zip.folder(folderName.trim())! : zip;
      const succeeded: string[] = [];

      for (const f of plannedFiles) {
        try {
          updateJobStatus(f.crop.id, { status: 'processing', progress: 30 });
          const extracted = await extractCropFromPdf(pdfDoc, f.crop, {
            dpi,
            format,
            jpegQuality,
          });
          folder.file(f.fileName, extracted.blob);
          updateJobStatus(f.crop.id, {
            status: 'success',
            progress: 100,
            bytes: extracted.bytes,
          });
          succeeded.push(f.crop.id);
        } catch (err: any) {
          updateJobStatus(f.crop.id, {
            status: 'failed',
            error: err?.message || 'Extraction error',
          });
        }
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipName = `${folderName.trim() || 'pdf_crops'}.zip`;
      triggerBrowserDownload(zipBlob, zipName);
      if (succeeded.length > 0) onMarkExported(succeeded);
      setIsExporting(false);
      return;
    }

    // Destination: Device (File System Access API Directory Picker if available, else direct downloads)
    let dirHandle: any = null;
    if ('showDirectoryPicker' in window) {
      try {
        const rootDir = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
        dirHandle = folderName.trim()
          ? await rootDir.getDirectoryHandle(folderName.trim(), { create: true })
          : rootDir;
      } catch {
        // Fallback to direct individual file downloads (e.g., inside sandboxed iframe or user cancelled picker)
        dirHandle = null;
      }
    }

    const succeeded: string[] = [];
    for (const f of plannedFiles) {
      try {
        updateJobStatus(f.crop.id, { status: 'processing', progress: 35 });
        const extracted = await extractCropFromPdf(pdfDoc, f.crop, {
          dpi,
          format,
          jpegQuality,
        });
        if (dirHandle) {
          const fh = await dirHandle.getFileHandle(f.fileName, { create: true });
          const writable = await fh.createWritable();
          await writable.write(extracted.blob);
          await writable.close();
        } else {
          triggerBrowserDownload(extracted.blob, f.fileName);
          await new Promise((r) => setTimeout(r, 120));
        }
        updateJobStatus(f.crop.id, {
          status: 'success',
          progress: 100,
          bytes: extracted.bytes,
        });
        succeeded.push(f.crop.id);
      } catch (err: any) {
        updateJobStatus(f.crop.id, {
          status: 'failed',
          error: err?.message || 'Save failed',
        });
      }
    }
    if (succeeded.length > 0) onMarkExported(succeeded);
    setIsExporting(false);
  };

  const handleRetryFailed = async () => {
    const failedIds = new Set(jobStatuses.filter((j) => j.status === 'failed').map((j) => j.cropId));
    const retryItems = plannedFiles
      .filter((f) => failedIds.has(f.crop.id))
      .map((f) => ({ crop: f.crop, fileName: f.fileName }));
    if (retryItems.length === 0) return;

    if (destination === 'drive') {
      const targetId = driveDestination.folderId || 'root';
      const existingMap = await findExistingFilesInFolder(targetId);
      await runDriveUploadList(retryItems, targetId, existingMap, 'rename');
    } else {
      setIsExporting(true);
      const succeeded: string[] = [];
      for (const item of retryItems) {
        try {
          updateJobStatus(item.crop.id, { status: 'processing', progress: 40, error: undefined });
          const extracted = await extractCropFromPdf(pdfDoc, item.crop, {
            dpi,
            format,
            jpegQuality,
          });
          triggerBrowserDownload(extracted.blob, item.fileName);
          updateJobStatus(item.crop.id, { status: 'success', progress: 100, bytes: extracted.bytes });
          succeeded.push(item.crop.id);
        } catch (err: any) {
          updateJobStatus(item.crop.id, { status: 'failed', error: err?.message || 'Retry failed' });
        }
      }
      if (succeeded.length > 0) onMarkExported(succeeded);
      setIsExporting(false);
    }
  };

  const hasFailures = jobStatuses.some((j) => j.status === 'failed');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'exportCenterTitle')}
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-4xl max-h-[94dvh] sm:max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'exportCenterTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, 'close')}
            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 sm:space-y-5">
          {/* Overwrite Warning Dialog */}
          {overwritePrompt && (
            <div className="p-4 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {t(lang, 'overwriteWarningTitle')}
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">
                    {t(lang, 'overwriteWarningDesc')}
                  </p>
                  <div className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
                    {overwritePrompt.conflicts.join(', ')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const p = overwritePrompt;
                    setOverwritePrompt(null);
                    runDriveUploadList(p.targetList, p.targetFolderId, p.existingMap, 'replace');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded bg-amber-600 text-white hover:bg-amber-700"
                >
                  {t(lang, 'overwriteReplace')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = overwritePrompt;
                    setOverwritePrompt(null);
                    runDriveUploadList(p.targetList, p.targetFolderId, p.existingMap, 'rename');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {t(lang, 'overwriteRename')}
                </button>
              </div>
            </div>
          )}

          {/* Configuration Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
            {/* Scope & Destination */}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                  {t(lang, 'exportScope')}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  {(
                    [
                      ['all', `${t(lang, 'scopeAll')} (${crops.length})`],
                      ['selected', `${t(lang, 'scopeSelected')} (${selectedCropIds.size})`],
                      [
                        'currentPage',
                        `${t(lang, 'scopeCurrentPage')} (${
                          crops.filter((c) => c.pageNumber === currentPage).length
                        })`,
                      ],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      disabled={val === 'selected' && selectedCropIds.size === 0}
                      onClick={() => setScope(val)}
                      className={`px-2.5 py-2 rounded-md border text-center font-medium transition-colors disabled:opacity-40 ${
                        scope === val
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                  {t(lang, 'exportDestination')}
                </label>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setDestination('zip')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md border text-start ${
                      destination === 'zip'
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <FolderArchive className="w-4 h-4 shrink-0" />
                    <span className="font-medium">{t(lang, 'destDeviceZip')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDestination('device')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md border text-start ${
                      destination === 'device'
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <FolderOutput className="w-4 h-4 shrink-0" />
                    <span className="font-medium">{t(lang, 'destDeviceFolder')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDestination('drive')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md border text-start ${
                      destination === 'drive'
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Cloud className="w-4 h-4 shrink-0" />
                    <span className="font-medium">{t(lang, 'destGoogleDrive')}</span>
                  </button>
                </div>

                {destination === 'drive' && (
                  <div className="p-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500">{t(lang, 'selectedDestination')}</div>
                      <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                        {driveDestination.pathNames.map((b) => b.name).join(' > ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onChooseDriveFolder}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 font-medium hover:bg-slate-100 shrink-0"
                    >
                      {t(lang, 'chooseDriveFolder')}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Format, DPI, Quality, Naming */}
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                    {t(lang, 'formatLabel')}
                  </label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as ExportFormat)}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono uppercase"
                  >
                    <option value="png">PNG (Lossless)</option>
                    <option value="tiff">TIFF (Lossless)</option>
                    <option value="jpeg">JPEG</option>
                    <option value="webp">WebP</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                    {t(lang, 'dpiLabel')}
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={[150, 300, 600, 1200].includes(dpi) ? dpi : 'custom'}
                      onChange={(e) => {
                        if (e.target.value !== 'custom') {
                          const v = Number(e.target.value);
                          setDpi(v);
                          setCustomDpi(String(v));
                        } else {
                          setDpi(Math.max(72, Number(customDpi) || 300));
                        }
                      }}
                      className="flex-1 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                    >
                      <option value={150}>150 DPI</option>
                      <option value={300}>300 DPI</option>
                      <option value={600}>600 DPI</option>
                      <option value={1200}>1200 DPI</option>
                      <option value="custom">{t(lang, 'customDpi')}</option>
                    </select>
                    {![150, 300, 600, 1200].includes(dpi) && (
                      <input
                        type="number"
                        min={72}
                        max={2400}
                        value={customDpi}
                        onChange={(e) => {
                          setCustomDpi(e.target.value);
                          const n = Number(e.target.value);
                          if (n >= 72 && n <= 2400) setDpi(n);
                        }}
                        className="w-16 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 font-mono"
                      />
                    )}
                  </div>
                </div>
              </div>

              {(format === 'jpeg' || format === 'webp') && (
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <label className="font-semibold text-slate-700 dark:text-slate-200">
                      {t(lang, 'qualityLabel')}
                    </label>
                    <span className="font-mono tabular-nums">{Math.round(jpegQuality * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1}
                    step={0.02}
                    value={jpegQuality}
                    onChange={(e) => setJpegQuality(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                  {t(lang, 'folderNameLabel')}
                </label>
                <input
                  type="text"
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="text-slate-600 dark:text-slate-400 block">{t(lang, 'namingMode')}</label>
                  <select
                    value={namingMode}
                    onChange={(e) => setNamingMode(e.target.value as any)}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="table">{t(lang, 'useTableNames')}</option>
                    <option value="auto">p001_c01</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-slate-600 dark:text-slate-400 block">{t(lang, 'prefixLabel')}</label>
                  <input
                    type="text"
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-slate-600 dark:text-slate-400 block">{t(lang, 'suffixLabel')}</label>
                  <input
                    type="text"
                    value={suffix}
                    onChange={(e) => setSuffix(e.target.value)}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveOrder}
                  onChange={(e) => setPreserveOrder(e.target.checked)}
                />
                <span>{t(lang, 'preserveOrder')}</span>
              </label>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {t(lang, 'dpiNote')}
              </p>
            </div>
          </div>

          {/* Pre-export Dimension & Size Preview / Live Job Queue */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-semibold">
                {plannedFiles.length} {lang === 'ar' ? 'ملف جاهز للتصدير' : 'files ready'}
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {t(lang, 'estimatedTotal')}: {formatBytes(totalEstimatedBytes)}
              </span>
            </div>
            <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {plannedFiles.map((f) => {
                const job = jobStatuses.find((j) => j.cropId === f.crop.id);
                return (
                  <div key={f.crop.id} className="px-3 py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div dir="ltr" className="font-medium text-slate-800 dark:text-slate-100 truncate text-start">
                        {job?.fileName || f.fileName}
                      </div>
                      <div dir="ltr" className="text-[11px] font-mono tabular-nums text-slate-500 text-start">
                        {f.px.widthPx} × {f.px.heightPx} px · {formatBytes(job?.bytes ?? f.estBytes)}
                      </div>
                    </div>
                    {job && (
                      <div className="flex items-center gap-2 shrink-0">
                        {job.status === 'success' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>100%</span>
                          </span>
                        ) : job.status === 'failed' ? (
                          <span className="text-red-600 dark:text-red-400 max-w-[200px] truncate" title={job.error}>
                            {job.error}
                          </span>
                        ) : (
                          <span className="font-mono tabular-nums text-blue-600">
                            {job.progress}%
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0 bg-slate-50 dark:bg-slate-900">
          <div>
            {hasFailures && !isExporting && (
              <button
                type="button"
                onClick={handleRetryFailed}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-amber-600 text-white hover:bg-amber-700"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t(lang, 'retryFailed')}</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700"
            >
              {t(lang, 'close')}
            </button>
            <button
              type="button"
              disabled={isExporting || plannedFiles.length === 0}
              onClick={handleStartExport}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t(lang, 'startExport')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
