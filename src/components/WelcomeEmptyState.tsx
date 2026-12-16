import React, { useState } from 'react';
import {
  FileUp,
  FolderOpen,
  FileCode2,
  Clock,
  Sparkles,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import { ProjectMeta, UiLang } from '../types/crop';
import { t } from '../utils/i18n';
import { formatBytes } from '../utils/cropMath';
import { PWAInstallButton } from './PWAInstallButton';

interface WelcomeEmptyStateProps {
  lang: UiLang;
  recentProjects: ProjectMeta[];
  isImporting: boolean;
  importProgress: number;
  importFileName: string | null;
  importError: string | null;
  onCancelImport: () => void;
  onFilesSelected: (files: FileList | File[]) => void;
  onOpenFileDialog: () => void;
  onOpenDriveBrowser: () => void;
  onLoadSamplePdf: () => void;
  onImportProjectFile: () => void;
  onRestoreRecentProject: (projectId: string) => void;
  onDeleteRecentProject: (projectId: string) => void;
}

export const WelcomeEmptyState: React.FC<WelcomeEmptyStateProps> = ({
  lang,
  recentProjects,
  isImporting,
  importProgress,
  importFileName,
  importError,
  onCancelImport,
  onFilesSelected,
  onOpenFileDialog,
  onOpenDriveBrowser,
  onLoadSamplePdf,
  onImportProjectFile,
  onRestoreRecentProject,
  onDeleteRecentProject,
}) => {
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-5 sm:py-10">
      <div className="max-w-5xl mx-auto space-y-6 sm:space-y-8">
        {/* Hero Workspace Title */}
        <div className="space-y-2 max-w-3xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            {t(lang, 'welcomeTitle')}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            {t(lang, 'welcomeSubtitle')}
          </p>
        </div>

        {/* Error banner */}
        {importError && (
          <div
            role="alert"
            className="flex items-center gap-3 p-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-sm"
          >
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{importError}</span>
          </div>
        )}

        {/* Drag & Drop / Import Panel */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-5 sm:p-10 transition-colors bg-white dark:bg-slate-900 ${
            isDragging
              ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/20'
              : 'border-slate-300 dark:border-slate-700'
          }`}
        >
          {isImporting ? (
            <div className="max-w-md mx-auto text-center space-y-4">
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t(lang, 'importingFile')}
              </div>
              {importFileName && (
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {importFileName}
                </div>
              )}
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-150"
                  style={{ width: `${Math.max(4, importProgress)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-500">
                <span>{importProgress}%</span>
                <button
                  type="button"
                  onClick={onCancelImport}
                  className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 font-sans font-medium"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t(lang, 'cancelImport')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center space-y-5">
              <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-blue-600 dark:text-blue-400">
                <FileUp className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t(lang, 'dropPdfHere')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(lang, 'dropHint')}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 pt-1 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onOpenFileDialog}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  <FileUp className="w-4 h-4" />
                  <span>{t(lang, 'browseDevice')}</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenDriveBrowser}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{t(lang, 'openDrive')}</span>
                </button>

                <button
                  type="button"
                  onClick={onLoadSamplePdf}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>{t(lang, 'loadSamplePdf')}</span>
                </button>

                <button
                  type="button"
                  onClick={onImportProjectFile}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <FileCode2 className="w-4 h-4 text-slate-500" />
                  <span>{t(lang, 'openProjectFile')}</span>
                </button>

                <PWAInstallButton lang={lang} showGuideOnAndroid />
              </div>
            </div>
          )}
        </div>

        {/* Recent Auto-Saved Projects */}
        <section className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" />
              <span>{t(lang, 'recentProjects')}</span>
            </h2>
          </div>

          {recentProjects.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              {t(lang, 'noRecentProjects')}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {recentProjects.map((proj) => (
                <div
                  key={proj.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onRestoreRecentProject(proj.id)}
                    className="flex-1 min-w-0 text-start space-y-1"
                  >
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {proj.fileName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex items-center gap-1.5">
                      <span>{proj.pageCount}p</span>
                      <span aria-hidden="true">·</span>
                      <span>{proj.cropCount} crops</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(proj.fileSize)}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRecentProject(proj.id)}
                    aria-label={`${t(lang, 'deleteCrop')} ${proj.fileName}`}
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
};
