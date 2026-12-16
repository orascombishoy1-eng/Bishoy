import React, { useEffect, useRef, useState } from 'react';
import {
  FileUp,
  FolderOpen,
  Save,
  Download,
  Settings,
  Sun,
  Moon,
  Languages,
  Cloud,
  LogOut,
  RefreshCw,
  FolderKanban,
  Undo2,
  Redo2,
  FileX,
  Menu,
  X,
} from 'lucide-react';
import { UiLang } from '../types/crop';
import { t } from '../utils/i18n';
import { DriveAuthUser } from '../utils/googleDrive';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  lang: UiLang;
  theme: 'light' | 'dark';
  hasDocument: boolean;
  fileName: string | null;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  cropCount: number;
  canUndo: boolean;
  canRedo: boolean;
  driveUser: DriveAuthUser | null;
  driveConnected: boolean;
  driveExpired: boolean;
  onImportLocalClick: () => void;
  onOpenDriveBrowser: () => void;
  onSaveProject: () => void;
  onOpenProjectsModal: () => void;
  onOpenExportModal: () => void;
  onOpenSettingsModal: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onConnectDrive: () => void;
  onDisconnectDrive: () => void;
  onSwitchDriveAccount: () => void;
  onCloseDocument?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  lang,
  theme,
  hasDocument,
  fileName,
  saveStatus,
  cropCount,
  canUndo,
  canRedo,
  driveUser,
  driveConnected,
  driveExpired,
  onImportLocalClick,
  onOpenDriveBrowser,
  onSaveProject,
  onOpenProjectsModal,
  onOpenExportModal,
  onOpenSettingsModal,
  onUndo,
  onRedo,
  onToggleTheme,
  onToggleLang,
  onConnectDrive,
  onDisconnectDrive,
  onSwitchDriveAccount,
  onCloseDocument,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const saveLabel =
    saveStatus === 'saving'
      ? t(lang, 'saving')
      : saveStatus === 'saved'
      ? t(lang, 'saved')
      : saveStatus === 'error'
      ? t(lang, 'saveFailed')
      : '';

  const runMobileAction = (fn: () => void) => {
    setMobileMenuOpen(false);
    fn();
  };

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-30 w-full shrink-0 h-12 sm:h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-3 flex items-center justify-between gap-2"
    >
      {/* Zone 1: Brand Wordmark + Active Document Context */}
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          {t(lang, 'appName')}
        </span>
        {hasDocument && fileName && (
          <div className="hidden lg:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
            <span aria-hidden="true">/</span>
            <span className="truncate max-w-[115px] xl:max-w-[140px] font-medium text-slate-700 dark:text-slate-200" title={fileName}>
              {fileName}
            </span>
            {saveLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    saveStatus === 'error'
                      ? 'text-red-600 dark:text-red-400 whitespace-nowrap'
                      : saveStatus === 'saving'
                      ? 'text-amber-600 dark:text-amber-400 whitespace-nowrap'
                      : 'text-emerald-600 dark:text-emerald-400 whitespace-nowrap'
                  }
                >
                  {saveLabel}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Zone 2: Core Workspace Actions (Desktop lg+) */}
      <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1 min-w-0" aria-label="Primary actions">
        <button
          type="button"
          onClick={onImportLocalClick}
          className="inline-flex items-center gap-1.5 px-1.5 lg:px-2 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <FileUp className="w-3.5 h-3.5" />
          <span>{t(lang, 'importLocal')}</span>
        </button>

        <button
          type="button"
          onClick={onOpenDriveBrowser}
          className="inline-flex items-center gap-1.5 px-1.5 lg:px-2 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span>{t(lang, 'openDrive')}</span>
        </button>

        <button
          type="button"
          onClick={onOpenProjectsModal}
          className="inline-flex items-center gap-1.5 px-1.5 lg:px-2 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <FolderKanban className="w-3.5 h-3.5" />
          <span>{t(lang, 'projects')}</span>
        </button>

        {hasDocument && (
          <>
            <button
              type="button"
              onClick={onSaveProject}
              className="inline-flex items-center gap-1.5 px-1.5 lg:px-2 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{t(lang, 'saveProject')}</span>
            </button>

            {onCloseDocument && (
              <button
                type="button"
                onClick={onCloseDocument}
                aria-label={t(lang, 'closePdf')}
                title={t(lang, 'closePdf')}
                className="inline-flex items-center gap-1.5 px-1.5 lg:px-2 py-1.5 text-xs font-medium rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap shrink-0"
              >
                <FileX className="w-3.5 h-3.5" />
                <span>{t(lang, 'closePdf')}</span>
              </button>
            )}

            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label={t(lang, 'undo')}
              title={`${t(lang, 'undo')} (Ctrl+Z)`}
              className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors shrink-0"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label={t(lang, 'redo')}
              title={`${t(lang, 'redo')} (Ctrl+Y)`}
              className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors shrink-0"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onOpenSettingsModal}
          aria-label={t(lang, 'settings')}
          title={t(lang, 'settings')}
          className="inline-flex items-center gap-1.5 px-1.5 lg:px-2 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Settings className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">{t(lang, 'settings')}</span>
        </button>
      </nav>

      {/* Zone 3: Drive Connection State + Theme/Lang + Primary Export CTA + Mobile Menu */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {hasDocument && (
          <div className="flex lg:hidden items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label={t(lang, 'undo')}
              className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label={t(lang, 'redo')}
              className="p-1.5 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>
        )}

        {driveConnected && driveUser ? (
          <div className="hidden lg:flex items-center gap-1.5 xl:gap-2 px-2 xl:px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs">
            <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="hidden xl:inline max-w-[130px] truncate text-slate-700 dark:text-slate-200" title={driveUser.email || ''}>
              {driveUser.email || t(lang, 'driveConnected')}
            </span>
            <button
              type="button"
              onClick={onSwitchDriveAccount}
              title={t(lang, 'switchAccount')}
              aria-label={t(lang, 'switchAccount')}
              className="p-0.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onDisconnectDrive}
              title={t(lang, 'disconnectDrive')}
              aria-label={t(lang, 'disconnectDrive')}
              className="p-0.5 text-slate-500 hover:text-red-600 dark:hover:text-red-400"
            >
              <LogOut className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onConnectDrive}
            title={driveExpired ? t(lang, 'driveExpired') : t(lang, 'connectDrive')}
            aria-label={driveExpired ? t(lang, 'driveExpired') : t(lang, 'connectDrive')}
            className="hidden lg:inline-flex items-center gap-1.5 px-2 xl:px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Cloud className={`w-3.5 h-3.5 ${driveExpired ? 'text-amber-600' : 'text-slate-400'}`} />
            <span className="hidden xl:inline">{driveExpired ? t(lang, 'driveExpired') : t(lang, 'connectDrive')}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleLang}
          aria-label={t(lang, 'languageLabel')}
          title={lang === 'ar' ? 'English' : 'العربية'}
          className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 text-xs font-mono font-medium rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Languages className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={t(lang, 'themeLabel')}
          className="hidden md:inline-flex p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="hidden lg:inline-flex">
          <PWAInstallButton lang={lang} compact />
        </div>

        {hasDocument && (
          <button
            type="button"
            onClick={onOpenExportModal}
            disabled={cropCount === 0}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t(lang, 'exportImages')}</span>
            <span className="sm:hidden">{lang === 'ar' ? 'تصدير' : 'Export'}</span>
            <span className="font-mono tabular-nums">({cropCount})</span>
          </button>
        )}

        {/* Mobile & Tablet Menu Toggle */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-expanded={mobileMenuOpen}
          aria-label={t(lang, 'menu')}
          className="lg:hidden p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
        >
          {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </div>

      {/* Mobile & Tablet Dropdown Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden absolute top-full inset-x-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-2xl p-3 space-y-2.5 z-50">
          {hasDocument && fileName && (
            <div className="px-2.5 py-2 rounded-md bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-semibold text-slate-800 dark:text-slate-100" title={fileName}>
                {fileName}
              </span>
              {saveLabel && (
                <span
                  className={`shrink-0 ${
                    saveStatus === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : saveStatus === 'saving'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {saveLabel}
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => runMobileAction(onImportLocalClick)}
              className="flex items-center gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              <FileUp className="w-4 h-4 shrink-0" />
              <span className="truncate">{t(lang, 'importLocal')}</span>
            </button>

            <button
              type="button"
              onClick={() => runMobileAction(onOpenDriveBrowser)}
              className="flex items-center gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span className="truncate">{t(lang, 'openDrive')}</span>
            </button>

            <button
              type="button"
              onClick={() => runMobileAction(onOpenProjectsModal)}
              className="flex items-center gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              <FolderKanban className="w-4 h-4 shrink-0" />
              <span className="truncate">{t(lang, 'projects')}</span>
            </button>

            <button
              type="button"
              onClick={() => runMobileAction(onOpenSettingsModal)}
              className="flex items-center gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span className="truncate">{t(lang, 'settings')}</span>
            </button>

            {hasDocument && (
              <button
                type="button"
                onClick={() => runMobileAction(onSaveProject)}
                className="flex items-center gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
              >
                <Save className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(lang, 'saveProject')}</span>
              </button>
            )}

            {hasDocument && onCloseDocument && (
              <button
                type="button"
                onClick={() => runMobileAction(onCloseDocument)}
                className="flex items-center gap-2 px-3 py-2 rounded-md border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-medium"
              >
                <FileX className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(lang, 'closePdf')}</span>
              </button>
            )}
          </div>

          {/* Drive Connection + Language + Theme Row */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            {driveConnected && driveUser ? (
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex-1 min-w-[180px]">
                <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate text-slate-700 dark:text-slate-200 flex-1">
                  {driveUser.email || t(lang, 'driveConnected')}
                </span>
                <button
                  type="button"
                  onClick={() => runMobileAction(onSwitchDriveAccount)}
                  title={t(lang, 'switchAccount')}
                  className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => runMobileAction(onDisconnectDrive)}
                  title={t(lang, 'disconnectDrive')}
                  className="p-1 text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => runMobileAction(onConnectDrive)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
              >
                <Cloud className={`w-3.5 h-3.5 ${driveExpired ? 'text-amber-600' : 'text-slate-400'}`} />
                <span>{driveExpired ? t(lang, 'driveExpired') : t(lang, 'connectDrive')}</span>
              </button>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => runMobileAction(onToggleLang)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-mono font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Languages className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
              </button>

              <button
                type="button"
                onClick={() => runMobileAction(onToggleTheme)}
                aria-label={t(lang, 'themeLabel')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{theme === 'dark' ? t(lang, 'themeLight') : t(lang, 'themeDark')}</span>
              </button>

              <PWAInstallButton
                lang={lang}
                compact
                showGuideOnAndroid
                onActionTaken={() => setMobileMenuOpen(false)}
              />
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

