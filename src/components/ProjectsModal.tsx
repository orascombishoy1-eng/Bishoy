import React from 'react';
import { X, Download, Upload, Trash2, FolderOpen } from 'lucide-react';
import { ProjectMeta, UiLang } from '../types/crop';
import { formatBytes } from '../utils/cropMath';
import { t } from '../utils/i18n';

interface ProjectsModalProps {
  lang: UiLang;
  hasActiveProject: boolean;
  projects: ProjectMeta[];
  onRestoreProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onExportProjectJson: () => void;
  onImportProjectJson: () => void;
  onClose: () => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  lang,
  hasActiveProject,
  projects,
  onRestoreProject,
  onDeleteProject,
  onExportProjectJson,
  onImportProjectJson,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'projects')}
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-2xl max-h-[92dvh] sm:max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'projects')}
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

        <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center gap-2 text-xs">
          {hasActiveProject && (
            <button
              type="button"
              onClick={onExportProjectJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t(lang, 'exportProjectJson')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onImportProjectJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium hover:bg-slate-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{t(lang, 'importProjectJson')}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2">
          {projects.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">
              {t(lang, 'noRecentProjects')}
            </p>
          ) : (
            projects.map((p) => (
              <div
                key={p.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-400 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {p.fileName}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                    <span>{p.pageCount}p</span>
                    <span>·</span>
                    <span>{p.cropCount} crops</span>
                    <span>·</span>
                    <span>{formatBytes(p.fileSize)}</span>
                    <span>·</span>
                    <span>{new Date(p.updatedAt).toLocaleString()}</span>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onRestoreProject(p.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:opacity-90"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'فتح' : 'Open'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
                    aria-label={`${t(lang, 'deleteCrop')} ${p.fileName}`}
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
