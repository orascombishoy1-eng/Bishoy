import React, { useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { UiLang } from '../types/crop';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  lang: UiLang;
  compact?: boolean;
  showGuideOnAndroid?: boolean;
  onActionTaken?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  compact = false,
  showGuideOnAndroid = false,
  onActionTaken,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState<'ios' | 'android' | null>(null);

  if (isInstalled) {
    return null;
  }

  const label =
    lang === 'ar' ? 'تثبيت التطبيق' : 'Install App';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          onActionTaken?.();
          install().catch(() => {});
        }}
        title={label}
        aria-label={label}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0'
            : 'inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition-colors whitespace-nowrap'
        }
      >
        <Smartphone className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
        <span>{label}</span>
      </button>
    );
  }

  const canShowGuide = isIOS || (showGuideOnAndroid && isAndroid);
  if (!canShowGuide) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setGuideOpen(isIOS ? 'ios' : 'android');
        }}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors whitespace-nowrap shrink-0'
            : 'inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors whitespace-nowrap'
        }
      >
        <Smartphone className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
        <span>{label}</span>
      </button>

      {guideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {guideOpen === 'ios'
                  ? lang === 'ar'
                    ? 'التثبيت على iPhone / iPad'
                    : 'Install on iPhone / iPad'
                  : lang === 'ar'
                  ? 'التثبيت على أندرويد (موبايل / تابلت)'
                  : 'Install on Android (Phone / Tablet)'}
              </h3>
              <button
                type="button"
                onClick={() => setGuideOpen(null)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {guideOpen === 'ios' ? (
              <ol className="text-sm text-slate-600 dark:text-slate-300 space-y-2 list-decimal list-inside">
                <li>
                  {lang === 'ar'
                    ? 'اضغط على زر المشاركة (Share) في شريط Safari.'
                    : 'Tap the Share button in the Safari toolbar.'}
                </li>
                <li>
                  {lang === 'ar'
                    ? 'مرر للأسفل واختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).'
                    : 'Scroll down and tap "Add to Home Screen".'}
                </li>
              </ol>
            ) : (
              <ol className="text-sm text-slate-600 dark:text-slate-300 space-y-2 list-decimal list-inside">
                <li>
                  {lang === 'ar'
                    ? 'افتح التطبيق في متصفح Chrome على هاتفك أو جهازك اللوحي.'
                    : 'Open the app in Google Chrome on your Android phone or tablet.'}
                </li>
                <li>
                  {lang === 'ar'
                    ? 'اضغط على قائمة المتصفح (⋮) بالأعلى واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'
                    : 'Tap the browser menu (⋮) and select "Install app" or "Add to Home screen".'}
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => {
                setGuideOpen(null);
                onActionTaken?.();
              }}
              className="w-full py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
            >
              {lang === 'ar' ? 'فهمت' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
