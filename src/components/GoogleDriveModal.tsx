import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  Folder,
  FileText,
  ChevronRight,
  Search,
  FolderPlus,
  RefreshCw,
  ArrowLeft,
  Check,
  HardDrive,
  Users,
  Share2,
  AlertCircle,
  Download,
} from 'lucide-react';
import { DriveBreadcrumb, DriveItem, SharedDrive, UiLang } from '../types/crop';
import {
  createDriveFolder,
  DriveAuthExpiredError,
  DriveAuthUser,
  listDriveItems,
  listSharedDrives,
} from '../utils/googleDrive';
import { formatBytes } from '../utils/cropMath';
import { formatDriveAuthError } from '../utils/driveAuthHelpers';
import { t } from '../utils/i18n';

interface GoogleDriveModalProps {
  lang: UiLang;
  mode: 'import' | 'pickFolder';
  isConnected: boolean;
  isExpired: boolean;
  driveUser: DriveAuthUser | null;
  initialDestination?: { folderId: string; pathNames: DriveBreadcrumb[] };
  onSignIn: (forceAccountSelect?: boolean) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onImportFiles: (files: DriveItem[]) => Promise<void>;
  onSelectFolder: (folderId: string, path: DriveBreadcrumb[]) => void;
  onClose: () => void;
}

export const GoogleDriveModal: React.FC<GoogleDriveModalProps> = ({
  lang,
  mode,
  isConnected,
  isExpired,
  driveUser,
  initialDestination,
  onSignIn,
  onDisconnect,
  onImportFiles,
  onSelectFolder,
  onClose,
}) => {
  const [driveScope, setDriveScope] = useState<'myDrive' | 'sharedWithMe' | 'sharedDrive'>('myDrive');
  const [sharedDrives, setSharedDrives] = useState<SharedDrive[]>([]);
  const [activeDriveId, setActiveDriveId] = useState<string | undefined>(undefined);

  const [breadcrumbs, setBreadcrumbs] = useState<DriveBreadcrumb[]>(
    mode === 'pickFolder' && initialDestination?.pathNames?.length
      ? initialDestination.pathNames
      : [{ id: 'root', name: t(lang, 'myDrive') }]
  );

  const [items, setItems] = useState<DriveItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [pdfOnly, setPdfOnly] = useState(true);
  const [sortBy, setSortBy] = useState<'name' | 'modifiedTime desc' | 'quotaBytesUsed desc'>('name');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewItem, setPreviewItem] = useState<DriveItem | null>(null);

  // New folder creation
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] || { id: 'root', name: t(lang, 'myDrive') };

  const loadFolderContents = useCallback(
    async (append = false, token?: string) => {
      if (!isConnected) return;
      setLoading(true);
      setError(null);
      try {
        const res = await listDriveItems({
          folderId: currentFolder.id,
          mode: driveScope,
          driveId: activeDriveId,
          searchQuery,
          pdfOnly: mode === 'import' ? pdfOnly : false,
          foldersOnly: mode === 'pickFolder',
          sortBy,
          pageToken: token,
        });
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setNextPageToken(res.nextPageToken);
      } catch (err: any) {
        if (err instanceof DriveAuthExpiredError) {
          setError(t(lang, 'driveExpired'));
        } else {
          setError(err?.message || 'Error loading Google Drive');
        }
      } finally {
        setLoading(false);
      }
    },
    [isConnected, currentFolder.id, driveScope, activeDriveId, searchQuery, pdfOnly, mode, sortBy, lang]
  );

  useEffect(() => {
    if (isConnected) {
      setAuthError(null);
      loadFolderContents(false);
      listSharedDrives().then(setSharedDrives).catch(() => {});
    }
  }, [isConnected, loadFolderContents]);

  const handleSignInClick = async (forceAccountSelect = false) => {
    if (signingIn) return;
    setSigningIn(true);
    setAuthError(null);
    setError(null);
    try {
      await onSignIn(forceAccountSelect);
    } catch (err) {
      const msg = formatDriveAuthError(err, lang);
      if (isConnected) {
        setError(msg);
      } else {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const enterFolder = (folder: DriveItem) => {
    setSelectedIds(new Set());
    setPreviewItem(null);
    setSearchQuery('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const navigateBreadcrumb = (idx: number) => {
    setSelectedIds(new Set());
    setPreviewItem(null);
    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
  };

  const switchRootScope = (
    nextScope: 'myDrive' | 'sharedWithMe' | 'sharedDrive',
    drive?: SharedDrive
  ) => {
    setDriveScope(nextScope);
    setSearchQuery('');
    setSelectedIds(new Set());
    setPreviewItem(null);
    if (nextScope === 'myDrive') {
      setActiveDriveId(undefined);
      setBreadcrumbs([{ id: 'root', name: t(lang, 'myDrive') }]);
    } else if (nextScope === 'sharedWithMe') {
      setActiveDriveId(undefined);
      setBreadcrumbs([{ id: 'sharedWithMe', name: t(lang, 'sharedWithMe') }]);
    } else if (drive) {
      setActiveDriveId(drive.id);
      setBreadcrumbs([{ id: drive.id, name: drive.name }]);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setCreatingFolder(true);
    setError(null);
    try {
      const created = await createDriveFolder(newFolderName.trim(), currentFolder.id);
      setNewFolderName('');
      setNewFolderOpen(false);
      await loadFolderContents(false);
      if (mode === 'pickFolder') {
        setBreadcrumbs((prev) => [...prev, { id: created.id, name: created.name }]);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to create folder');
    } finally {
      setCreatingFolder(false);
    }
  };

  const folders = items.filter((i) => i.isFolder);
  const files = items.filter((i) => !i.isFolder);
  const selectedFiles = files.filter((f) => selectedIds.has(f.id));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'import' ? t(lang, 'driveBrowserTitle') : t(lang, 'driveExportPickerTitle')}
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-5xl h-[92dvh] sm:h-[86vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 sm:gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {mode === 'import' ? t(lang, 'driveBrowserTitle') : t(lang, 'driveExportPickerTitle')}
            </h2>
            {isConnected && driveUser && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {driveUser.email}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {isConnected && (
              <>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => handleSignInClick(true)}
                  className="px-2 sm:px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  {t(lang, 'switchAccount')}
                </button>
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="px-2 sm:px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  {t(lang, 'disconnectDrive')}
                </button>
              </>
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

        {/* Unauthenticated / Expired State */}
        {!isConnected ? (
          <div className="flex-1 flex flex-col items-center justify-center p-5 sm:p-8 text-center space-y-5 overflow-y-auto">
            <div className="w-14 h-14 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <HardDrive className="w-7 h-7" />
            </div>
            <div className="max-w-md space-y-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isExpired ? t(lang, 'driveExpired') : t(lang, 'signInPromptTitle')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t(lang, 'signInPromptDesc')}
              </p>
            </div>
            <button
              type="button"
              disabled={signingIn}
              aria-busy={signingIn}
              onClick={() => handleSignInClick(false)}
              className="gsi-material-button disabled:opacity-60 disabled:cursor-wait"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {signingIn ? t(lang, 'connectingDrive') : 'Sign in with Google'}
                </span>
              </div>
            </button>
            {authError && (
              <div
                role="alert"
                className="max-w-md w-full px-3.5 py-2.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs flex items-start gap-2 text-start"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col md:flex-row min-h-0">
            {/* Scope Sidebar: horizontal strip on mobile, left sidebar on md+ */}
            <aside className="flex md:flex-col items-center md:items-stretch gap-1 overflow-x-auto md:overflow-y-auto no-scrollbar border-b md:border-b-0 md:border-e border-slate-200 dark:border-slate-800 p-2 sm:p-2.5 md:w-48 bg-slate-50/70 dark:bg-slate-900/60 shrink-0">
              <button
                type="button"
                onClick={() => switchRootScope('myDrive')}
                className={`flex items-center gap-2 px-2.5 py-1.5 md:py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 md:w-full ${
                  driveScope === 'myDrive'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <HardDrive className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(lang, 'myDrive')}</span>
              </button>

              <button
                type="button"
                onClick={() => switchRootScope('sharedWithMe')}
                className={`flex items-center gap-2 px-2.5 py-1.5 md:py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 md:w-full ${
                  driveScope === 'sharedWithMe'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(lang, 'sharedWithMe')}</span>
              </button>

              {sharedDrives.length > 0 && (
                <div className="flex md:flex-col items-center md:items-stretch md:pt-3 gap-1 shrink-0">
                  <div className="hidden md:block px-2 text-[11px] font-semibold text-slate-400">
                    {t(lang, 'sharedDrives')}
                  </div>
                  {sharedDrives.map((sd) => (
                    <button
                      key={sd.id}
                      type="button"
                      onClick={() => switchRootScope('sharedDrive', sd)}
                      className={`flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 md:w-full ${
                        driveScope === 'sharedDrive' && activeDriveId === sd.id
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{sd.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </aside>

            {/* Main Drive Explorer Area */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              {/* Breadcrumbs + Search + Sort + New Folder */}
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar text-xs">
                    {breadcrumbs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => navigateBreadcrumb(breadcrumbs.length - 2)}
                        aria-label={t(lang, 'goBack')}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                      </button>
                    )}
                    {breadcrumbs.map((bc, idx) => (
                      <React.Fragment key={`${bc.id}-${idx}`}>
                        {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0 rtl:rotate-180" />}
                        <button
                          type="button"
                          onClick={() => navigateBreadcrumb(idx)}
                          className={`px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap ${
                            idx === breadcrumbs.length - 1
                              ? 'font-bold text-slate-900 dark:text-slate-100'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {bc.name}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {mode === 'pickFolder' && (
                      <button
                        type="button"
                        onClick={() => setNewFolderOpen((v) => !v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <FolderPlus className="w-3.5 h-3.5 text-blue-600" />
                        <span>{t(lang, 'newFolder')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => loadFolderContents(false)}
                      aria-label={t(lang, 'refresh')}
                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* New Folder Inline Form */}
                {newFolderOpen && (
                  <form onSubmit={handleCreateFolder} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder={t(lang, 'folderNamePlaceholder')}
                      className="flex-1 px-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      autoFocus
                    />
                    <button
                      type="submit"
                      disabled={creatingFolder || !newFolderName.trim()}
                      className="px-3 py-1.5 text-xs font-semibold rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {t(lang, 'createFolder')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewFolderOpen(false)}
                      className="px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700"
                    >
                      {t(lang, 'cancel')}
                    </button>
                  </form>
                )}

                {/* Search + Filters */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t(lang, 'searchDrive')}
                      className="w-full ps-8 pe-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>

                  {mode === 'import' && (
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pdfOnly}
                        onChange={(e) => setPdfOnly(e.target.checked)}
                      />
                      <span>{t(lang, 'pdfOnlyFilter')}</span>
                    </label>
                  )}

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="name">{t(lang, 'sortName')}</option>
                    <option value="modifiedTime desc">{t(lang, 'sortModified')}</option>
                    <option value="quotaBytesUsed desc">{t(lang, 'sortSize')}</option>
                  </select>
                </div>
              </div>

              {/* Error banner */}
              {error && (
                <div className="m-3 p-3 rounded border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Content List */}
              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                {!loading && items.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    {t(lang, 'emptyFolder')}
                  </div>
                ) : (
                  <>
                    {/* Folders Section */}
                    {folders.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold text-slate-500">
                          {t(lang, 'foldersSection')} ({folders.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {folders.map((folder) => (
                            <button
                              key={folder.id}
                              type="button"
                              onClick={() => enterFolder(folder)}
                              className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 dark:hover:border-blue-700 text-start transition-colors"
                            >
                              <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                              <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                                {folder.name}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Files Section (Import Mode) */}
                    {mode === 'import' && files.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold text-slate-500">
                          {t(lang, 'filesSection')} ({files.length})
                        </div>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                          {files.map((file) => {
                            const checked = selectedIds.has(file.id);
                            return (
                              <div
                                key={file.id}
                                onClick={() => setPreviewItem(file)}
                                className={`flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer transition-colors ${
                                  checked || previewItem?.id === file.id
                                    ? 'bg-blue-50/70 dark:bg-blue-950/30'
                                    : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      e.stopPropagation();
                                      setSelectedIds((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(file.id)) next.delete(file.id);
                                        else next.add(file.id);
                                        return next;
                                      });
                                    }}
                                  />
                                  <FileText className="w-4 h-4 text-red-500 shrink-0" />
                                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                    {file.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                                  {file.size && <span>{formatBytes(Number(file.size))}</span>}
                                  {file.modifiedTime && (
                                    <span className="hidden sm:inline">{new Date(file.modifiedTime).toLocaleDateString()}</span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {nextPageToken && (
                      <div className="text-center pt-2">
                        <button
                          type="button"
                          onClick={() => loadFolderContents(true, nextPageToken)}
                          className="px-3 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                        >
                          {lang === 'ar' ? 'تحميل المزيد' : 'Load More'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Footer Action Bar */}
              <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 sm:gap-3 bg-slate-50 dark:bg-slate-900 shrink-0">
                <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                  {mode === 'pickFolder' ? (
                    <span>
                      {t(lang, 'selectedDestination')}:{' '}
                      <strong className="font-semibold">
                        {breadcrumbs.map((b) => b.name).join(' > ')}
                      </strong>
                    </span>
                  ) : previewItem ? (
                    <span>
                      {previewItem.name}
                      {previewItem.size ? ` · ${formatBytes(Number(previewItem.size))}` : ''}
                    </span>
                  ) : (
                    <span>
                      {selectedFiles.length} {lang === 'ar' ? 'ملف محدد' : 'selected'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700"
                  >
                    {t(lang, 'cancel')}
                  </button>

                  {mode === 'pickFolder' ? (
                    <button
                      type="button"
                      onClick={() => onSelectFolder(currentFolder.id, breadcrumbs)}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{t(lang, 'selectThisFolder')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={selectedFiles.length === 0 && !previewItem}
                      onClick={() =>
                        onImportFiles(selectedFiles.length > 0 ? selectedFiles : previewItem ? [previewItem] : [])
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {t(lang, 'importSelectedDrive')} (
                        {selectedFiles.length > 0 ? selectedFiles.length : previewItem ? 1 : 0})
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
