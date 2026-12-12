import { useMemo, useState } from 'react';
import { AnalyzedDocument, EmotionType } from '../types/farsiInsight';

const EMOTIONS_ORDER: EmotionType[] = ['خشم', 'شادی', 'غم', 'ترس', 'نفرت', 'تعجب', 'نگرانی', 'ناامیدی'];

export function EmotionPage({ documents }: { documents: AnalyzedDocument[] }) {
  const [selectedEmotion, setSelectedEmotion] = useState<'all' | EmotionType>('all');

  const counts = useMemo(() => {
    const map: Record<EmotionType, number> = {
      خشم: 0,
      شادی: 0,
      غم: 0,
      ترس: 0,
      نفرت: 0,
      تعجب: 0,
      نگرانی: 0,
      ناامیدی: 0,
    };
    for (const d of documents) {
      if (d.isInvalid) continue;
      for (const e of d.emotions) map[e.emotion]++;
    }
    return map;
  }, [documents]);

  const docsWithEmotion = useMemo(() => {
    return documents.filter((d) => {
      if (d.isInvalid || d.emotions.length === 0) return false;
      if (selectedEmotion === 'all') return true;
      return d.emotions.some((e) => e.emotion === selectedEmotion);
    });
  }, [documents, selectedEmotion]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {EMOTIONS_ORDER.map((em) => {
          const active = selectedEmotion === em;
          return (
            <button
              key={em}
              type="button"
              onClick={() => setSelectedEmotion(active ? 'all' : em)}
              className={`p-4 rounded-xl border text-right transition-colors ${
                active
                  ? 'border-blue-600 bg-blue-50/50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-xs text-slate-500">{em}</div>
              <div className="text-xl font-bold text-slate-900 font-mono-num mt-1">{counts[em]}</div>
            </button>
          );
        })}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            متون دارای هیجان ({selectedEmotion === 'all' ? 'همه هیجان‌ها' : selectedEmotion})
          </h2>
          {selectedEmotion !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedEmotion('all')}
              className="text-xs text-blue-700 hover:underline"
            >
              نمایش همه
            </button>
          )}
        </div>

        {docsWithEmotion.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">موردی برای نمایش یافت نشد.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {docsWithEmotion.map((doc) => (
              <div key={doc.id} className="py-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono-num">
                    {doc.id} · {doc.source}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 font-mono-num">
                    {doc.emotions.map((e) => (
                      <span key={e.emotion} className="text-blue-800 font-medium">
                        {e.emotion} ({Math.round(e.score * 100)}٪)
                      </span>
                    ))}
                  </div>
                </div>
                <p className="text-sm text-slate-800 leading-relaxed">{doc.originalText}</p>
                <div className="text-[11px] text-slate-500">
                  نشانه‌های شناسایی‌شده:{' '}
                  {doc.emotions.flatMap((e) => e.matchedTerms).slice(0, 6).join('، ')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
