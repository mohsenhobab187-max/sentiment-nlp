import { useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import {
  AnalyzedDocument,
  CustomAspectDef,
  CustomLexiconEntry,
  SentimentLabel,
  SentimentResult,
  SmartModelId,
} from '../types/farsiInsight';
import { HighlightedPersianText } from './HighlightedPersianText';

interface SandboxPageProps {
  customAspects: CustomAspectDef[];
  customLexicon: CustomLexiconEntry[];
  defaultSmartModelId: SmartModelId;
}

interface CompareResponse {
  light: {
    sentiment: SentimentResult;
    emotions: AnalyzedDocument['emotions'];
    aspects: AnalyzedDocument['aspects'];
    durationMs: number;
  };
  smart: AnalyzedDocument & { durationMs: number };
}

const SAMPLE_SANDBOX_TEXTS = [
  'کیفیت بسته‌بندی واقعا عالی بود و ارسال هم سریع انجام شد، اما قیمت محصول کمی بالاست.',
  'متاسفانه اپلیکیشن بعد از آپدیت جدید خیلی کند شده و موقع پرداخت خطا میده، پشتیبانی هم پاسخگو نیست 😡',
  'سفارش امروز ثبت شد و پیامک تایید ارسال دریافت کردم.',
  'می‌ترسم اطلاعات حسابم در این باگ امنیتی لو رفته باشه، لطفا سریع بررسی کنید 😨',
];

function SentimentBars({ scores }: { scores: Record<SentimentLabel, number> }) {
  const rows: Array<{ label: SentimentLabel; color: string }> = [
    { label: 'مثبت', color: 'bg-emerald-600' },
    { label: 'منفی', color: 'bg-rose-600' },
    { label: 'ترکیبی', color: 'bg-amber-600' },
    { label: 'خنثی', color: 'bg-slate-500' },
  ];
  return (
    <div className="space-y-1.5">
      {rows.map((r) => {
        const pct = Math.round((scores[r.label] || 0) * 100);
        return (
          <div key={r.label} className="grid grid-cols-12 items-center gap-2 text-xs">
            <span className="col-span-2 text-slate-600">{r.label}</span>
            <div className="col-span-8 h-1.5 bg-slate-100 rounded-sm overflow-hidden">
              <div className={`h-full ${r.color}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="col-span-2 text-left font-mono-num text-slate-600">{pct}٪</span>
          </div>
        );
      })}
    </div>
  );
}

export function SandboxPage({
  customAspects,
  customLexicon,
  defaultSmartModelId,
}: SandboxPageProps) {
  const [text, setText] = useState(SAMPLE_SANDBOX_TEXTS[0]);
  const [smartModelId, setSmartModelId] = useState<SmartModelId>(defaultSmartModelId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompareResponse | null>(null);

  const runCompare = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/analyze/single', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          smartModelId,
          customAspects,
          customLexicon,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'خطا در تحلیل آنی متن');
      }
      setResult({ light: data.light, smart: data.smart });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ارتباط با موتور تحلیل');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              آزمایشگر فوری متن (مقایسه زنده موتور سبک و موتور هوشمند ParsBERT)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              هر نظر فارسی (رسمی یا محاوره‌ای) را وارد کنید تا خروجی موتور سبک و شبکه عصبی ترنسفورمر هم‌زمان مقایسه شود.
            </p>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setSmartModelId('cinesense_persian_bert')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                smartModelId === 'cinesense_persian_bert'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Persian Sentiment BERT
            </button>
            <button
              type="button"
              onClick={() => setSmartModelId('parsbert_mlm')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                smartModelId === 'parsbert_mlm'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ParsBERT Base (ONNX)
            </button>
          </div>
        </div>

        <textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="متن فارسی خود را اینجا بنویسید..."
          className="w-full p-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 leading-relaxed"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">نمونه‌ها:</span>
            {SAMPLE_SANDBOX_TEXTS.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setText(s)}
                className="text-xs px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-slate-700"
              >
                نمونه {idx + 1}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={runCompare}
            disabled={loading || !text.trim()}
            className="px-4 py-2 bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-white text-xs font-medium rounded-lg flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{loading ? 'در حال استنتاج CPU...' : 'تحلیل و مقایسه هم‌زمان'}</span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}
      </div>

      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Light Engine Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">موتور سبک (قواعد و واژه‌نامه فارسی)</h3>
                <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                  زمان استنتاج: {result.light.durationMs} میلی‌ثانیه
                </p>
              </div>
              <div className="text-left font-mono-num">
                <div className="text-base font-bold text-slate-900">{result.light.sentiment.label}</div>
                <div className="text-xs text-slate-500">
                  اطمینان {Math.round(result.light.sentiment.confidence * 100)}٪
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-lg text-sm text-slate-800 leading-relaxed">
              <HighlightedPersianText
                text={text}
                matchedPositive={result.light.sentiment.matchedPositive}
                matchedNegative={result.light.sentiment.matchedNegative}
              />
            </div>

            <SentimentBars scores={result.light.sentiment.classScores} />

            <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
              <div className="text-slate-600">{result.light.sentiment.explanation}</div>
              <div className="text-slate-700">
                <span className="font-semibold">هیجان‌ها: </span>
                {result.light.emotions.length > 0
                  ? result.light.emotions.map((e) => `${e.emotion} (${Math.round(e.score * 100)}٪)`).join(' · ')
                  : 'خنثی'}
              </div>
              <div className="text-slate-700">
                <span className="font-semibold">جنبه‌ها: </span>
                {result.light.aspects.length > 0
                  ? result.light.aspects.map((a) => `${a.aspect}: ${a.sentiment}`).join(' · ')
                  : 'جنبه مشخصی یافت نشد'}
              </div>
            </div>
          </div>

          {/* Smart Neural Engine Card */}
          <div className="bg-white border border-blue-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-blue-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-blue-700" />
                  <span>
                    موتور هوشمند ({smartModelId === 'parsbert_mlm' ? 'ParsBERT Base' : 'Persian Sentiment BERT'})
                  </span>
                </h3>
                <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                  زمان استنتاج CPU: {result.smart.durationMs} میلی‌ثانیه
                </p>
              </div>
              <div className="text-left font-mono-num">
                <div className="text-base font-bold text-blue-900">{result.smart.sentiment.label}</div>
                <div className="text-xs text-slate-600">
                  اطمینان {Math.round(result.smart.sentiment.confidence * 100)}٪
                </div>
              </div>
            </div>

            <div className="p-3 bg-blue-50/40 rounded-lg text-sm text-slate-800 leading-relaxed">
              <HighlightedPersianText
                text={text}
                matchedPositive={result.smart.sentiment.matchedPositive}
                matchedNegative={result.smart.sentiment.matchedNegative}
              />
            </div>

            <SentimentBars scores={result.smart.sentiment.classScores} />

            <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
              <div className="text-slate-600">{result.smart.sentiment.explanation}</div>
              <div className="text-slate-700">
                <span className="font-semibold">هیجان‌های معنایی: </span>
                {result.smart.emotions.length > 0
                  ? result.smart.emotions.map((e) => `${e.emotion} (${Math.round(e.score * 100)}٪)`).join(' · ')
                  : 'خنثی'}
              </div>
              <div className="text-slate-700">
                <span className="font-semibold">جنبه‌ها (ABSA): </span>
                {result.smart.aspects.length > 0
                  ? result.smart.aspects
                      .map((a) => `${a.aspect}: ${a.sentiment} (${Math.round(a.confidence * 100)}٪)`)
                      .join(' · ')
                  : 'جنبه مشخصی یافت نشد'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
