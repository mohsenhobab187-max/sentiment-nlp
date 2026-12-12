import { useMemo, useState } from 'react';
import { Highlighter, Search } from 'lucide-react';
import { AnalyzedDocument, SentimentLabel } from '../types/farsiInsight';
import { HighlightedPersianText } from './HighlightedPersianText';

interface SentimentPageProps {
  documents: AnalyzedDocument[];
  initialSearch?: string;
}

export function SentimentPage({ documents, initialSearch = '' }: SentimentPageProps) {
  const [search, setSearch] = useState(initialSearch);
  const [labelFilter, setLabelFilter] = useState<'all' | SentimentLabel>('all');
  const [confTier, setConfTier] = useState<'all' | 'high' | 'low'>('all');
  const [showHighlights, setShowHighlights] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim();
    return documents.filter((d) => {
      if (d.isInvalid) return false;
      if (labelFilter !== 'all' && d.sentiment.label !== labelFilter) return false;
      if (confTier === 'high' && d.sentiment.confidence < 0.8) return false;
      if (confTier === 'low' && !d.sentiment.isLowConfidence && d.sentiment.confidence >= 0.7) return false;
      if (q && !d.originalText.includes(q) && !d.source.includes(q)) return false;
      return true;
    });
  }, [documents, search, labelFilter, confTier]);

  const counts = useMemo(() => {
    const valid = documents.filter((d) => !d.isInvalid);
    return {
      all: valid.length,
      مثبت: valid.filter((d) => d.sentiment.label === 'مثبت').length,
      منفی: valid.filter((d) => d.sentiment.label === 'منفی').length,
      ترکیبی: valid.filter((d) => d.sentiment.label === 'ترکیبی').length,
      خنثی: valid.filter((d) => d.sentiment.label === 'خنثی').length,
    };
  }, [documents]);

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
          {(['all', 'مثبت', 'منفی', 'ترکیبی', 'خنثی'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setLabelFilter(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                labelFilter === tab
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab === 'all' ? 'همه' : tab} ({counts[tab]})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            {(
              [
                { id: 'all', label: 'همه اطمینان‌ها' },
                { id: 'high', label: 'اطمینان بالا ≥۸۰٪' },
                { id: 'low', label: 'ابهام / نیاز بازبینی' },
              ] as const
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setConfTier(c.id)}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors whitespace-nowrap shrink-0 ${
                  confTier === c.id
                    ? 'bg-white text-slate-900 shadow-sm font-medium'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowHighlights((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              showHighlights
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Highlighter className="w-3.5 h-3.5" />
            <span>هایلایت شواهد</span>
          </button>

          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو در متن یا منبع..."
              className="w-full pr-9 pl-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Document List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          متنی با فیلترهای انتخاب‌شده یافت نشد.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((doc) => {
            const labelColor =
              doc.sentiment.label === 'مثبت'
                ? 'text-emerald-700'
                : doc.sentiment.label === 'منفی'
                  ? 'text-rose-700'
                  : doc.sentiment.label === 'ترکیبی'
                    ? 'text-amber-700'
                    : 'text-slate-600';

            return (
              <div key={doc.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-slate-400">{doc.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{doc.source}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{doc.date}</span>
                    {doc.topicName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-700">موضوع: {doc.topicName}</span>
                      </>
                    )}
                    {doc.isDuplicate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700">تکراری</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2 font-mono-num">
                    <span className={`font-semibold text-sm ${labelColor}`}>{doc.sentiment.label}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-700">
                      ضریب اطمینان {Math.round(doc.sentiment.confidence * 100)}٪
                    </span>
                    {doc.sentiment.isLowConfidence && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 font-sans">نیازمند بازبینی</span>
                      </>
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-900 leading-relaxed">
                  <HighlightedPersianText
                    text={doc.originalText}
                    matchedPositive={doc.sentiment.matchedPositive}
                    matchedNegative={doc.sentiment.matchedNegative}
                    enabled={showHighlights}
                  />
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
                  <div className="text-slate-600">{doc.sentiment.explanation}</div>
                  <div className="flex flex-wrap items-center md:justify-end gap-3 font-mono-num text-slate-500">
                    <span>مثبت {Math.round(doc.sentiment.classScores.مثبت * 100)}٪</span>
                    <span>منفی {Math.round(doc.sentiment.classScores.منفی * 100)}٪</span>
                    <span>ترکیبی {Math.round(doc.sentiment.classScores.ترکیبی * 100)}٪</span>
                    <span>خنثی {Math.round(doc.sentiment.classScores.خنثی * 100)}٪</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
