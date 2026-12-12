import { Download, Printer } from 'lucide-react';
import {
  AnalyzedDocument,
  EngineSettings,
  EvaluationReport,
  IntegratedInsights,
  ProjectRecord,
  TopicInfo,
} from '../types/farsiInsight';
import { downloadTextFile, exportDocumentsToCsv } from '../utils/exportUtils';

interface ReportPageProps {
  project: ProjectRecord;
  documents: AnalyzedDocument[];
  topics: TopicInfo[];
  insights: IntegratedInsights;
  evaluation: EvaluationReport;
  settings: EngineSettings;
}

export function ReportPage({
  project,
  documents,
  topics,
  insights,
  evaluation,
  settings,
}: ReportPageProps) {
  const handleCsvExport = () => {
    const csv = exportDocumentsToCsv(documents, settings.maskPiiInReports);
    downloadTextFile(csv, `${project.name.replace(/\s+/g, '_')}_analysis.csv`, 'text/csv;charset=utf-8');
  };

  const handleJsonExport = () => {
    const json = JSON.stringify({ projectName: project.name, insights, evaluation, topics, documents }, null, 2);
    downloadTextFile(json, `${project.name.replace(/\s+/g, '_')}_report.json`, 'application/json;charset=utf-8');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-base font-semibold text-slate-900">خروجی و گزارش تحلیلی</h2>
          <p className="text-xs text-slate-500 mt-1">
            خروجی CSV (سازگار با اکسل فارسی)، JSON کامل یا چاپ مستقیم گزارش مدیریتی PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCsvExport}
            className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>خروجی CSV</span>
          </button>
          <button
            type="button"
            onClick={handleJsonExport}
            className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>خروجی JSON</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>چاپ / ذخیره PDF</span>
          </button>
        </div>
      </div>

      {/* Printable Report Preview */}
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="border-b border-slate-200 pb-4 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900">گزارش جامع تحلیل بازخوردهای فارسی — {project.name}</h1>
            <p className="text-xs text-slate-500 mt-1">
              موتور: {project.metrics?.engineUsed || 'موتور تحلیل فارسی'} · تعداد اسناد معتبر: {insights.validDocs}
            </p>
          </div>
          <div className="text-left text-xs text-slate-500 font-mono-num">
            <div>NSI: {insights.netSentimentScore > 0 ? `+${insights.netSentimentScore}` : insights.netSentimentScore}</div>
            <div>میانگین اطمینان: {insights.confidenceStats.avgConfidence}٪</div>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">خلاصه یافته‌های کلیدی</h3>
          <ul className="list-disc pr-5 space-y-1.5 text-xs text-slate-700 leading-relaxed">
            {insights.executiveSummary.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-100 text-xs font-mono-num">
          <div>مثبت: {insights.sentimentDistribution.مثبت}</div>
          <div>منفی: {insights.sentimentDistribution.منفی}</div>
          <div>ترکیبی: {insights.sentimentDistribution.ترکیبی}</div>
          <div>خنثی: {insights.sentimentDistribution.خنثی}</div>
        </div>

        {evaluation.labeledCount > 0 && (
          <div className="pt-2 border-t border-slate-100 text-xs text-slate-700 font-mono-num">
            ارزیابی روی {evaluation.labeledCount} برچسب طلایی: Accuracy {evaluation.accuracy}٪ · Macro F1{' '}
            {evaluation.macroF1}٪
          </div>
        )}
      </div>
    </div>
  );
}
