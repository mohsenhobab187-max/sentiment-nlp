import { useState } from 'react';
import { Award, Play } from 'lucide-react';
import {
  AnalyzedDocument,
  BenchmarkEngineRow,
  CustomAspectDef,
  CustomLexiconEntry,
  EngineSettings,
  EvaluationReport,
  HumanAnnotation,
  RawInputRow,
  SentimentLabel,
} from '../types/farsiInsight';
import { computeEvaluationReport } from '../engines/evaluation';
import { executeSmartOrLightPipeline, runAnalysisPipeline } from '../engines/pipeline';
import { HighlightedPersianText } from './HighlightedPersianText';

interface EvaluationPageProps {
  documents: AnalyzedDocument[];
  annotations: Record<string, HumanAnnotation>;
  evaluation: EvaluationReport;
  settings: EngineSettings;
  customAspects: CustomAspectDef[];
  customLexicon: CustomLexiconEntry[];
  onSaveAnnotation: (docId: string, sentiment: SentimentLabel) => void;
}

const LABELS: SentimentLabel[] = ['مثبت', 'منفی', 'خنثی', 'ترکیبی'];

export function EvaluationPage({
  documents,
  annotations,
  evaluation,
  settings,
  customAspects,
  customLexicon,
  onSaveAnnotation,
}: EvaluationPageProps) {
  const [benchmarkRows, setBenchmarkRows] = useState<BenchmarkEngineRow[]>([]);
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [benchError, setBenchError] = useState<string | null>(null);

  const validDocs = documents.filter((d) => !d.isInvalid);
  const avgConfidence =
    validDocs.length > 0
      ? Number(
          ((validDocs.reduce((s, d) => s + d.sentiment.confidence, 0) / validDocs.length) * 100).toFixed(1)
        )
      : 0;

  const runHeadToHeadBenchmark = async () => {
    const labeledDocs = documents.filter((d) => annotations[d.id]?.sentiment);
    if (labeledDocs.length === 0) {
      setBenchError('ابتدا حداقل چند برچسب طلایی ثبت کنید تا دقت واقعی موتورها قابل مقایسه باشد.');
      return;
    }

    setIsBenchmarking(true);
    setBenchError(null);
    const rowsInput: RawInputRow[] = labeledDocs.map((d) => ({
      id: d.id,
      text: d.originalText,
      source: d.source,
      date: d.date,
    }));

    const outRows: BenchmarkEngineRow[] = [];
    try {
      // 1. Light Engine
      const lightRes = runAnalysisPipeline({
        rawRows: rowsInput,
        settings: { ...settings, engineTier: 'light', enableTopic: false },
        customAspects,
        customLexicon,
        annotations,
      });
      const lightEval = computeEvaluationReport(lightRes.documents, annotations);
      const lightConf =
        lightRes.documents.reduce((s, d) => s + d.sentiment.confidence, 0) /
        Math.max(1, lightRes.documents.length);
      outRows.push({
        engineKey: 'light',
        engineLabel: 'موتور سبک فارسی (قواعد نحوی + واژه‌نامه)',
        accuracy: lightEval.accuracy,
        macroF1: lightEval.macroF1,
        avgConfidence: Number((lightConf * 100).toFixed(1)),
        durationMs: lightRes.metrics.durationMs,
      });

      // 2. Persian Sentiment BERT
      const cineRes = await executeSmartOrLightPipeline({
        rawRows: rowsInput,
        settings: {
          ...settings,
          engineTier: 'smart',
          smartModelId: 'cinesense_persian_bert',
          enableTopic: false,
        },
        customAspects,
        customLexicon,
        annotations,
      });
      const cineEval = computeEvaluationReport(cineRes.documents, annotations);
      const cineConf =
        cineRes.documents.reduce((s, d) => s + d.sentiment.confidence, 0) /
        Math.max(1, cineRes.documents.length);
      outRows.push({
        engineKey: 'cinesense',
        engineLabel: 'Persian Sentiment BERT (CineSense INT8)',
        accuracy: cineEval.accuracy,
        macroF1: cineEval.macroF1,
        avgConfidence: Number((cineConf * 100).toFixed(1)),
        durationMs: cineRes.metrics.durationMs,
      });

      // 3. ParsBERT Base ONNX
      const parsRes = await executeSmartOrLightPipeline({
        rawRows: rowsInput,
        settings: {
          ...settings,
          engineTier: 'smart',
          smartModelId: 'parsbert_mlm',
          enableTopic: false,
        },
        customAspects,
        customLexicon,
        annotations,
      });
      const parsEval = computeEvaluationReport(parsRes.documents, annotations);
      const parsConf =
        parsRes.documents.reduce((s, d) => s + d.sentiment.confidence, 0) /
        Math.max(1, parsRes.documents.length);
      outRows.push({
        engineKey: 'parsbert',
        engineLabel: 'ParsBERT Base Persian (ONNX Q4)',
        accuracy: parsEval.accuracy,
        macroF1: parsEval.macroF1,
        avgConfidence: Number((parsConf * 100).toFixed(1)),
        durationMs: parsRes.metrics.durationMs,
      });

      setBenchmarkRows(outRows);
    } catch (err) {
      setBenchError(err instanceof Error ? err.message : 'خطا در اجرای بنچمارک مقایسه موتورها');
    } finally {
      setIsBenchmarking(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">دقت کلی قطبیت (Accuracy)</div>
          <div className="text-2xl font-bold text-blue-900 font-mono-num mt-1">
            {evaluation.labeledCount > 0 ? `${evaluation.accuracy}٪` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-num">
            بر مبنای {evaluation.labeledCount} برچسب طلایی
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">میانگین ضریب اطمینان مدل</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-num mt-1">{avgConfidence}٪</div>
          <div className="text-xs text-slate-500 mt-1 font-mono-num">
            {evaluation.lowConfidenceCount} مورد با اطمینان پایین
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">امتیاز Macro F1</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono-num mt-1">
            {evaluation.labeledCount > 0 ? `${evaluation.macroF1}٪` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-num">
            Precision {evaluation.macroPrecision}٪ · Recall {evaluation.macroRecall}٪
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">دقت هیجان و ABSA</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-num mt-1">
            {evaluation.absaLabeledCount > 0 ? `${evaluation.absaSentimentAccuracy}٪` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-num">
            تشخیص هیجان: {evaluation.emotionAccuracy}٪ · F1 جنبه: {evaluation.absaAspectF1}٪
          </div>
        </div>
      </div>

      {/* Head-to-Head Engine Benchmark */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-blue-700" />
              <span>آزمون مقایسه‌ای دقت موتورهای تحلیل (Benchmark)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              اجرای واقعی موتور سبک، Persian Sentiment BERT و ParsBERT Base روی برچسب‌های طلایی این پروژه
            </p>
          </div>
          <button
            type="button"
            onClick={runHeadToHeadBenchmark}
            disabled={isBenchmarking}
            className="px-4 py-2 bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isBenchmarking ? 'در حال ارزیابی ۳ موتور...' : 'اجرای بنچمارک واقعی روی داده‌ها'}</span>
          </button>
        </div>

        {benchError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {benchError}
          </div>
        )}

        {benchmarkRows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-medium">موتور تحلیل</th>
                  <th className="py-2 font-medium">دقت (Accuracy)</th>
                  <th className="py-2 font-medium">Macro F1</th>
                  <th className="py-2 font-medium">میانگین ضریب اطمینان</th>
                  <th className="py-2 font-medium">زمان اجرا (CPU)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-num">
                {benchmarkRows.map((row) => (
                  <tr key={row.engineKey}>
                    <td className="py-2.5 font-sans font-semibold text-slate-900">{row.engineLabel}</td>
                    <td className="py-2.5 text-blue-900 font-semibold">{row.accuracy}٪</td>
                    <td className="py-2.5 text-emerald-700 font-semibold">{row.macroF1}٪</td>
                    <td className="py-2.5 text-slate-700">{row.avgConfidence}٪</td>
                    <td className="py-2.5 text-slate-600">{row.durationMs} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Per-Class & Confusion Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">کارایی به تفکیک کلاس قطبیت</h3>
          <table className="w-full text-xs text-right">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">کلاس</th>
                <th className="py-2">Precision</th>
                <th className="py-2">Recall</th>
                <th className="py-2">F1</th>
                <th className="py-2">تعداد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono-num">
              {evaluation.perClass.map((c) => (
                <tr key={c.label}>
                  <td className="py-2 font-sans font-medium text-slate-900">{c.label}</td>
                  <td className="py-2">{c.precision}٪</td>
                  <td className="py-2">{c.recall}٪</td>
                  <td className="py-2 font-semibold text-blue-900">{c.f1}٪</td>
                  <td className="py-2 text-slate-500">{c.support}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">ماتریس درهم‌ریختگی (واقعی در برابر پیش‌بینی)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-center font-mono-num">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-right font-sans">واقعی \ پیش‌بینی</th>
                  {LABELS.map((l) => (
                    <th key={l} className="py-2 font-sans">
                      {l}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {LABELS.map((rowLabel, rIdx) => (
                  <tr key={rowLabel}>
                    <td className="py-2 text-right font-sans font-medium text-slate-900">{rowLabel}</td>
                    {LABELS.map((_, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-2 ${
                          rIdx === cIdx && evaluation.confusionMatrix[rIdx][cIdx] > 0
                            ? 'bg-emerald-50 text-emerald-800 font-bold'
                            : evaluation.confusionMatrix[rIdx][cIdx] > 0
                              ? 'bg-rose-50 text-rose-800'
                              : 'text-slate-400'
                        }`}
                      >
                        {evaluation.confusionMatrix[rIdx][cIdx]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Human-in-the-loop Gold Labeling */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">برچسب‌گذاری و اصلاح انسانی (Human-in-the-Loop)</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            با ثبت یا اصلاح برچسب صحیح هر نظر، دقت واقعی سیستم محاسبه شده و مدل سازگار پروژه بهبود می‌یابد.
          </p>
        </div>

        <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto pl-1">
          {validDocs.slice(0, 25).map((doc) => {
            const gold = annotations[doc.id]?.sentiment;
            const mismatch = Boolean(gold && gold !== doc.sentiment.label);
            return (
              <div key={doc.id} className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1 flex-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 font-mono-num">
                    <span>{doc.id}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">
                      پیش‌بینی: <strong>{doc.sentiment.label}</strong> ({Math.round(doc.sentiment.confidence * 100)}٪)
                    </span>
                    {mismatch && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-rose-700 font-sans font-semibold">اختلاف با برچسب طلایی</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed">
                    <HighlightedPersianText
                      text={doc.originalText}
                      matchedPositive={doc.sentiment.matchedPositive}
                      matchedNegative={doc.sentiment.matchedNegative}
                    />
                  </p>
                </div>

                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg shrink-0">
                  {LABELS.map((lbl) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => onSaveAnnotation(doc.id, lbl)}
                      className={`px-2.5 py-1 rounded text-xs transition-colors whitespace-nowrap ${
                        gold === lbl
                          ? 'bg-blue-800 text-white font-medium'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
