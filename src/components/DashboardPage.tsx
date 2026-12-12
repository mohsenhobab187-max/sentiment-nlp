import { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpLeft,
  CheckCircle2,
  MessageSquareQuote,
  ShieldAlert,
} from 'lucide-react';
import {
  AnalyzedDocument,
  EvaluationReport,
  IntegratedInsights,
  ProcessingMetrics,
  TopicInfo,
} from '../types/farsiInsight';
import {
  ConfidenceHistogramChart,
  DriverImpactChart,
  EmotionBarsChart,
  SentimentDonutChart,
  TrendLineChart,
} from './Charts';

interface DashboardPageProps {
  insights: IntegratedInsights;
  topics: TopicInfo[];
  documents: AnalyzedDocument[];
  metrics: ProcessingMetrics | null;
  evaluation: EvaluationReport;
  onNavigateTab: (tab: 'sentiment' | 'emotion' | 'aspect' | 'topic' | 'evaluation') => void;
  onSelectKeywordFilter?: (word: string) => void;
}

export function DashboardPage({
  insights,
  topics,
  metrics,
  evaluation,
  onNavigateTab,
  onSelectKeywordFilter,
}: DashboardPageProps) {
  const [selectedDriver, setSelectedDriver] = useState<string | null>(
    insights.driverImpacts[0]?.name ?? null
  );

  const activeDriver =
    insights.driverImpacts.find((d) => d.name === selectedDriver) ||
    insights.driverImpacts[0] ||
    null;

  if (insights.totalDocs === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <h2 className="text-base font-semibold text-slate-900">هنوز داده‌ای تحلیل نشده است</h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          از بخش «ورود داده» فایل CSV، متون دلخواه یا مجموعه نمونه فارسی را وارد کنید تا داشبورد هوشمند ساخته شود.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">شاخص خالص احساسات (NSI)</div>
          <div
            className={`text-2xl font-bold font-mono-num ${
              insights.netSentimentScore >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {insights.netSentimentScore > 0 ? `+${insights.netSentimentScore}` : insights.netSentimentScore}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono-num">
            {insights.validDocs} متن معتبر · {insights.duplicateDocs} تکراری
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">دقت روی برچسب‌های طلایی</div>
          <div className="text-2xl font-bold text-blue-900 font-mono-num">
            {evaluation.labeledCount > 0 ? `${evaluation.accuracy}٪` : 'ثبت‌نشده'}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono-num">
            {evaluation.labeledCount > 0
              ? `Macro F1: ${evaluation.macroF1}٪ (${evaluation.labeledCount} نمونه)`
              : 'برای سنجش دقت برچسب ثبت کنید'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">میانگین ضریب اطمینان مدل</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-num">
            {insights.confidenceStats.avgConfidence}٪
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono-num">
            {insights.confidenceStats.highCount} اطمینان بالا · {insights.confidenceStats.lowCount} نیازمند بازبینی
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">کارایی موتور محلی (CPU)</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-num">
            {metrics ? `${(metrics.durationMs / 1000).toFixed(2)} ثانیه` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono-num truncate">
            {metrics ? `RAM: ${metrics.estimatedRamMb} MB · ${metrics.engineUsed}` : 'آماده پردازش'}
          </div>
        </div>
      </div>

      {/* Executive Summary & Critical Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">خلاصه مدیریتی و یافته‌های کلیدی</h2>
            <button
              onClick={() => onNavigateTab('evaluation')}
              className="text-xs text-blue-700 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>بررسی دقت و خطاها</span>
              <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
            {insights.executiveSummary.map((line, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-1" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">هشدارهای عملیاتی و اولویت پیگیری</h2>
          {insights.alerts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">هشدار بحرانی در داده‌های فعلی شناسایی نشد.</p>
          ) : (
            <div className="space-y-3">
              {insights.alerts.map((al) => (
                <div
                  key={al.id}
                  className={`p-3 rounded-lg border text-xs space-y-1 ${
                    al.severity === 'high'
                      ? 'bg-rose-50/50 border-rose-200 text-rose-950'
                      : 'bg-amber-50/50 border-amber-200 text-amber-950'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {al.severity === 'high' ? (
                      <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <span>{al.title}</span>
                  </div>
                  <p className="text-slate-700 leading-relaxed">{al.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Driver Impact + Verbatim Drill-Down (Chattermill / Qualtrics Driver iQ style) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                تحلیل پیشران‌های اثرگذار بر رضایت مشتری (Driver Impact)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                سهم واقعی هر جنبه در افزایش یا کاهش شاخص کل رضایت — برای مشاهده شواهد روی هر مورد کلیک کنید
              </p>
            </div>
            <button
              onClick={() => onNavigateTab('aspect')}
              className="text-xs text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              جزئیات جنبه‌ها
            </button>
          </div>
          <DriverImpactChart
            drivers={insights.driverImpacts}
            selectedDriver={activeDriver?.name ?? null}
            onSelectDriver={(name) => setSelectedDriver(name)}
          />
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <MessageSquareQuote className="w-4 h-4 text-blue-700" />
              <span>شواهد متنی پیشران: {activeDriver ? activeDriver.name : 'انتخاب نشده'}</span>
            </h2>
            {activeDriver && (
              <span className="text-xs text-slate-500 font-mono-num">
                {activeDriver.positiveCount} مثبت · {activeDriver.negativeCount} منفی
              </span>
            )}
          </div>

          {!activeDriver || activeDriver.sampleQuotes.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              یک پیشران را از نمودار مقابل انتخاب کنید.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pl-1">
              {activeDriver.sampleQuotes.map((q) => (
                <div key={q.docId + q.text.slice(0, 10)} className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono-num">{q.docId}</span>
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          q.sentiment === 'مثبت'
                            ? 'text-emerald-700 font-semibold'
                            : q.sentiment === 'منفی'
                              ? 'text-rose-700 font-semibold'
                              : 'text-amber-700 font-semibold'
                        }
                      >
                        {q.sentiment}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">اطمینان {Math.round(q.confidence * 100)}٪</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed">{q.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sentiment Distribution, Confidence Calibration, Emotions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">توزیع قطبیت احساسات</h2>
            <button
              onClick={() => onNavigateTab('sentiment')}
              className="text-xs text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              مشاهده متون
            </button>
          </div>
          <SentimentDonutChart distribution={insights.sentimentDistribution} />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">توزیع ضریب اطمینان تحلیل</h2>
            <span className="text-xs text-slate-500 font-mono-num">
              میانگین {insights.confidenceStats.avgConfidence}٪
            </span>
          </div>
          <ConfidenceHistogramChart buckets={insights.confidenceStats.buckets} />
          <div className="flex items-center justify-between text-xs text-slate-600 pt-1 border-t border-slate-100 font-mono-num">
            <span>بالا (≥۸۰٪): {insights.confidenceStats.highCount}</span>
            <span>متوسط: {insights.confidenceStats.mediumCount}</span>
            <span>پایین: {insights.confidenceStats.lowCount}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">طیف ۸ هیجان فارسی</h2>
            <button
              onClick={() => onNavigateTab('emotion')}
              className="text-xs text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              تحلیل هیجان
            </button>
          </div>
          <EmotionBarsChart distribution={insights.emotionDistribution} />
        </div>
      </div>

      {/* Top Keywords + Date Trends & Topics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">واژگان پرتکرار به تفکیک قطبیت</h2>
            <span className="text-xs text-slate-500">کلیک برای جستجو در متون</span>
          </div>
          {insights.topKeywords.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">واژه پرتکراری استخراج نشد.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {insights.topKeywords.map((kw) => {
                const cls =
                  kw.polarity === 'positive'
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100'
                    : kw.polarity === 'negative'
                      ? 'border-rose-200 bg-rose-50/70 text-rose-900 hover:bg-rose-100'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100';
                return (
                  <button
                    key={kw.word}
                    type="button"
                    onClick={() => {
                      onSelectKeywordFilter?.(kw.word);
                      onNavigateTab('sentiment');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors ${cls}`}
                  >
                    <span className="font-medium">{kw.word}</span>
                    <span className="text-[11px] opacity-75 font-mono-num">({kw.count})</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">روند زمانی و موضوعات برتر</h2>
            <button
              onClick={() => onNavigateTab('topic')}
              className="text-xs text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              {topics.length} موضوع شناسایی‌شده
            </button>
          </div>
          <TrendLineChart trends={insights.dateTrends} />
        </div>
      </div>
    </div>
  );
}
