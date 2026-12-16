import React from 'react';
import { X, RotateCcw } from 'lucide-react';
import { CropSettings, ShortcutConfig, UiLang } from '../types/crop';
import { DEFAULT_SHORTCUTS } from '../utils/storage';
import { t } from '../utils/i18n';

interface SettingsModalProps {
  lang: UiLang;
  theme: 'light' | 'dark';
  settings: CropSettings;
  shortcuts: ShortcutConfig;
  onChangeLang: (lang: UiLang) => void;
  onChangeTheme: (theme: 'light' | 'dark') => void;
  onUpdateSettings: (patch: Partial<CropSettings>) => void;
  onUpdateShortcuts: (shortcuts: ShortcutConfig) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  lang,
  theme,
  settings,
  shortcuts,
  onChangeLang,
  onChangeTheme,
  onUpdateSettings,
  onUpdateShortcuts,
  onClose,
}) => {
  const shortcutLabels: { key: keyof ShortcutConfig; label: string }[] = [
    { key: 'openFile', label: t(lang, 'importLocal') },
    { key: 'saveProject', label: t(lang, 'saveProject') },
    { key: 'undo', label: t(lang, 'undo') },
    { key: 'redo', label: t(lang, 'redo') },
    { key: 'deleteCrop', label: t(lang, 'deleteCrop') },
    { key: 'escape', label: t(lang, 'cancelSelection') },
    { key: 'confirmCrop', label: t(lang, 'confirmPolygon') },
    { key: 'zoomIn', label: t(lang, 'zoomIn') },
    { key: 'zoomOut', label: t(lang, 'zoomOut') },
  ];

  const handleShortcutKeyDown = (key: keyof ShortcutConfig, e: React.KeyboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const parts: string[] = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.shiftKey) parts.push('Shift');
    if (e.altKey) parts.push('Alt');
    const mainKey = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    if (!['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
      parts.push(mainKey);
      onUpdateShortcuts({ ...shortcuts, [key]: parts.join('+') });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'settingsTitle')}
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-2xl max-h-[92dvh] sm:max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'settingsTitle')}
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

        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-5 sm:space-y-6 text-xs">
          {/* Appearance & Language */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                {t(lang, 'languageLabel')}
              </label>
              <select
                value={lang}
                onChange={(e) => onChangeLang(e.target.value as UiLang)}
                className="w-full px-3 py-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="ar">العربية (RTL)</option>
                <option value="en">English (LTR)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                {t(lang, 'themeLabel')}
              </label>
              <select
                value={theme}
                onChange={(e) => onChangeTheme(e.target.value as 'light' | 'dark')}
                className="w-full px-3 py-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="light">{t(lang, 'themeLight')}</option>
                <option value="dark">{t(lang, 'themeDark')}</option>
              </select>
            </div>
          </div>

          {/* Default Naming & Quality */}
          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                  {t(lang, 'namingMode')}
                </label>
                <select
                  value={settings.namingPattern}
                  onChange={(e) =>
                    onUpdateSettings({ namingPattern: e.target.value as 'sequential' | 'page_crop' })
                  }
                  className="w-full px-3 py-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="sequential">صورة 001 / Image 001</option>
                  <option value="page_crop">صفحة_قص / Page-Crop</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                  {t(lang, 'formatLabel')}
                </label>
                <select
                  value={settings.defaultFormat}
                  onChange={(e) => onUpdateSettings({ defaultFormat: e.target.value as any })}
                  className="w-full px-3 py-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono uppercase"
                >
                  <option value="png">PNG</option>
                  <option value="tiff">TIFF</option>
                  <option value="jpeg">JPEG</option>
                  <option value="webp">WebP</option>
                </select>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t(lang, 'transparentNote')}
            </p>
          </div>

          {/* Customizable Keyboard Shortcuts */}
          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100">
                {t(lang, 'shortcutsTitle')}
              </h3>
              <button
                type="button"
                onClick={() => onUpdateShortcuts(DEFAULT_SHORTCUTS)}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t(lang, 'resetView')}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {shortcutLabels.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                >
                  <span className="text-slate-700 dark:text-slate-200">{item.label}</span>
                  <input
                    type="text"
                    readOnly
                    value={shortcuts[item.key]}
                    onKeyDown={(e) => handleShortcutKeyDown(item.key, e)}
                    aria-label={item.label}
                    className="w-24 sm:w-28 text-center font-mono px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700"
          >
            {t(lang, 'close')}
          </button>
        </div>
      </div>
    </div>
  );
};
