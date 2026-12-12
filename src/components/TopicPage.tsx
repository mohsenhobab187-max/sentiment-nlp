import { useMemo, useState } from 'react';
import { AnalyzedDocument, TopicInfo } from '../types/farsiInsight';

export function TopicPage({
  topics,
  documents,
}: {
  topics: TopicInfo[];
  documents: AnalyzedDocument[];
}) {
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(topics[0]?.id ?? null);

  const activeTopic = topics.find((t) => t.id === selectedTopicId) || topics[0] || null;

  const topicDocs = useMemo(() => {
    if (!activeTopic) return [];
    return documents.filter((d) => !d.isInvalid && d.topicId === activeTopic.id);
  }, [documents, activeTopic]);

  if (topics.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        موضوعی برای نمایش وجود ندارد. بررسی کنید که بخش «استخراج موضوعات» در تنظیمات فعال باشد.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 space-y-3">
        {topics.map((t) => {
          const active = activeTopic?.id === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedTopicId(t.id)}
              className={`w-full text-right p-4 rounded-xl border transition-colors space-y-2 ${
                active
                  ? 'border-blue-600 bg-blue-50/40'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">{t.name}</span>
                <span className="text-xs text-slate-500 font-mono-num">
                  {t.docCount} متن · اطمینان {Math.round(t.avgConfidence * 100)}٪
                </span>
              </div>
              <div className="text-xs text-slate-600">
                کلیدواژه‌ها: {t.keywords.join('، ')}
              </div>
              <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden flex">
                <div className="bg-emerald-600" style={{ width: `${t.positiveShare}%` }} />
                <div className="bg-rose-600" style={{ width: `${t.negativeShare}%` }} />
                <div className="bg-amber-500" style={{ width: `${t.mixedShare}%` }} />
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono-num text-slate-500">
                <span className="text-emerald-700">مثبت {t.positiveShare}٪</span>
                <span className="text-rose-700">منفی {t.negativeShare}٪</span>
                <span>خنثی {t.neutralShare}٪</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        {activeTopic && (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  اسناد خوشه موضوعی: {activeTopic.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  کلیدواژه‌های معرف: {activeTopic.keywords.join(' · ')}
                </p>
              </div>
              <span className="text-xs text-slate-500 font-mono-num">{topicDocs.length} مورد</span>
            </div>

            <div className="space-y-3 max-h-[540px] overflow-y-auto pl-1">
              {topicDocs.map((doc) => (
                <div key={doc.id} className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/40 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-mono-num">
                    <span>
                      {doc.id} · {doc.source}
                    </span>
                    <span
                      className={
                        doc.sentiment.label === 'مثبت'
                          ? 'text-emerald-700 font-semibold'
                          : doc.sentiment.label === 'منفی'
                            ? 'text-rose-700 font-semibold'
                            : 'text-amber-700 font-semibold'
                      }
                    >
                      {doc.sentiment.label} ({Math.round(doc.sentiment.confidence * 100)}٪)
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 leading-relaxed">{doc.originalText}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
