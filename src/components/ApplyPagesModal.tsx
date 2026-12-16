import React, { useState } from 'react';
import { X, Layers } from 'lucide-react';
import { UiLang } from '../types/crop';
import { parsePageRange } from '../utils/cropMath';
import { t } from '../utils/i18n';

interface ApplyPagesModalProps {
  lang: UiLang;
  pageCount: number;
  currentPage: number;
  onApply: (pages: number[]) => void;
  onClose: () => void;
}

export const ApplyPagesModal: React.FC<ApplyPagesModalProps> = ({
  lang,
  pageCount,
  currentPage,
  onApply,
  onClose,
}) => {
  const [rangeText, setRangeText] = useState(
    pageCount > 1 ? `1-${pageCount}` : String(currentPage)
  );

  const parsedPages = parsePageRange(rangeText, pageCount).filter((p) => p !== currentPage);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedPages.length > 0) {
      onApply(parsedPages);
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'applyPagesTitle')}
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-3 sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl w-full max-w-md overflow-hidden shadow-2xl"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <span>{t(lang, 'applyPagesTitle')}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, 'close')}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <label className="font-semibold text-slate-700 dark:text-slate-200 block">
            {t(lang, 'pageRangeLabel')}
          </label>
          <input
            type="text"
            value={rangeText}
            onChange={(e) => setRangeText(e.target.value)}
            placeholder="1-5, 8, 10-12"
            className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            autoFocus
          />
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            {parsedPages.length} {lang === 'ar' ? 'صفحة مستهدفة' : 'target pages'}
          </p>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700"
          >
            {t(lang, 'cancel')}
          </button>
          <button
            type="submit"
            disabled={parsedPages.length === 0}
            className="px-4 py-1.5 text-xs font-semibold rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45"
          >
            {t(lang, 'applyNow')}
          </button>
        </div>
      </form>
    </div>
  );
};
