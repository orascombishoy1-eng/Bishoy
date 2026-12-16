import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { CropRegion, UiLang } from '../types/crop';
import { PdfDocumentProxy, renderPageThumbnail } from '../utils/pdfEngine';
import { t } from '../utils/i18n';

interface ThumbnailSidebarProps {
  lang: UiLang;
  pdfDoc: PdfDocumentProxy;
  pageCount: number;
  currentPage: number;
  crops: CropRegion[];
  onSelectPage: (page: number) => void;
  onClose?: () => void;
}

interface LazyThumbProps {
  pdfDoc: PdfDocumentProxy;
  pageNumber: number;
  isActive: boolean;
  cropCount: number;
  onSelect: () => void;
  lang: UiLang;
}

const LazyThumbItem: React.FC<LazyThumbProps> = React.memo(({
  pdfDoc,
  pageNumber,
  isActive,
  cropCount,
  onSelect,
  lang,
}) => {
  const containerRef = useRef<HTMLButtonElement | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const loadedRef = useRef(false);

  useEffect(() => {
    loadedRef.current = false;
    setThumbUrl(null);
  }, [pdfDoc, pageNumber]);

  useEffect(() => {
    let cancelled = false;
    const el = containerRef.current;
    if (!el || loadedRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !loadedRef.current) {
          loadedRef.current = true;
          observer.disconnect();
          renderPageThumbnail(pdfDoc, pageNumber, 150)
            .then((url) => {
              if (!cancelled) setThumbUrl(url);
            })
            .catch(() => {
              loadedRef.current = false;
            });
        }
      },
      { rootMargin: '300px 0px' }
    );
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [pdfDoc, pageNumber]);

  useEffect(() => {
    if (isActive && containerRef.current) {
      containerRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [isActive]);

  return (
    <button
      ref={containerRef}
      type="button"
      onClick={onSelect}
      aria-label={`${t(lang, 'filterPage')} ${pageNumber}`}
      aria-current={isActive ? 'page' : undefined}
      className={`w-full p-2 rounded-lg border text-start transition-colors flex flex-col items-center gap-1.5 ${
        isActive
          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
      }`}
    >
      <div className="w-full aspect-[3/4] bg-white dark:bg-slate-800 rounded overflow-hidden flex items-center justify-center border border-slate-200/70 dark:border-slate-700/70">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={`${t(lang, 'filterPage')} ${pageNumber}`}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            className="max-w-full max-h-full object-contain"
          />
        ) : (
          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            {pageNumber}
          </span>
        )}
      </div>
      <div className="w-full flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 px-0.5">
        <span>{pageNumber}</span>
        {cropCount > 0 && (
          <span className="text-blue-600 dark:text-blue-400 font-semibold">
            {cropCount}
          </span>
        )}
      </div>
    </button>
  );
});

export const ThumbnailSidebar: React.FC<ThumbnailSidebarProps> = ({
  lang,
  pdfDoc,
  pageCount,
  currentPage,
  crops,
  onSelectPage,
  onClose,
}) => {
  const countsByPage = React.useMemo(() => {
    const map = new Map<number, number>();
    for (const c of crops) {
      map.set(c.pageNumber, (map.get(c.pageNumber) || 0) + 1);
    }
    return map;
  }, [crops]);

  return (
    <aside
      aria-label={t(lang, 'thumbnails')}
      className="fixed inset-y-0 start-0 z-40 w-56 shadow-2xl md:static md:w-40 lg:w-44 md:shadow-none bg-slate-50 dark:bg-slate-900 border-e border-slate-200 dark:border-slate-800 flex flex-col shrink-0 overflow-hidden"
    >
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
        <div className="flex items-center gap-1.5">
          <span>{t(lang, 'thumbnails')}</span>
          <span className="font-mono tabular-nums text-slate-500">({pageCount})</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, 'close')}
            className="md:hidden p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
        {Array.from({ length: pageCount }, (_, idx) => {
          const p = idx + 1;
          return (
            <LazyThumbItem
              key={p}
              pdfDoc={pdfDoc}
              pageNumber={p}
              isActive={currentPage === p}
              cropCount={countsByPage.get(p) || 0}
              onSelect={() => onSelectPage(p)}
              lang={lang}
            />
          );
        })}
      </div>
    </aside>
  );
};
