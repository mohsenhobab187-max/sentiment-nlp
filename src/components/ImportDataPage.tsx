import { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  Download,
  FileSpreadsheet,
  HardDrive,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ModelsStatusResponse, RawInputRow, SmartModelId } from '../types/farsiInsight';
import { parseCsvToRows } from '../utils/exportUtils';

interface ImportDataPageProps {
  onImportRows: (rows: RawInputRow[], replaceExisting: boolean) => void;
  onLoadSampleDataset: () => void;
  modelsStatus: ModelsStatusResponse | null;
  activeSmartModelId: SmartModelId;
  onWarmupModel: (target: SmartModelId | 'all') => Promise<void>;
  onClearModelCache: () => Promise<void>;
  isWarmingModel: boolean;
}

export function ImportDataPage({
  onImportRows,
  onLoadSampleDataset,
  modelsStatus,
  activeSmartModelId,
  onWarmupModel,
  onClearModelCache,
  isWarmingModel,
}: ImportDataPageProps) {
  const [pastedText, setPastedText] = useState('');
  const [defaultSource, setDefaultSource] = useState('ورود مستقیم');
  const [replaceExisting, setReplaceExisting] = useState(false);

  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRawRows, setCsvRawRows] = useState<Array<Record<string, string>>>([]);
  const [textCol, setTextCol] = useState('');
  const [sourceCol, setSourceCol] = useState('');
  const [dateCol, setDateCol] = useState('');
  const [importMessage, setImportMessage] = useState<string | null>(null);

  const handlePasteSubmit = () => {
    const lines = pastedText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const today = new Date().toLocaleDateString('fa-IR');
    const rows: RawInputRow[] = lines.map((line, i) => ({
      id: `txt_${Date.now()}_${i + 1}`,
      text: line,
      source: defaultSource.trim() || 'ورود مستقیم',
      date: today,
    }));
    onImportRows(rows, replaceExisting);
    setPastedText('');
    setImportMessage(`${rows.length} متن با موفقیت پردازش و به پروژه اضافه شد.`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      if (file.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(content);
          const arr = Array.isArray(parsed) ? parsed : parsed.rows || parsed.documents || [];
          const rows: RawInputRow[] = arr
            .map((item: Record<string, unknown>, idx: number) => ({
              id: String(item.id || `json_${Date.now()}_${idx + 1}`),
              text: String(item.text || item.originalText || item.comment || ''),
              source: String(item.source || 'فایل JSON'),
              date: String(item.date || 'نامشخص'),
            }))
            .filter((r: RawInputRow) => r.text.trim().length > 0);
          onImportRows(rows, replaceExisting);
          setImportMessage(`${rows.length} رکورد از فایل JSON بارگذاری شد.`);
        } catch {
          setImportMessage('ساختار فایل JSON معتبر نیست.');
        }
        return;
      }

      const parsedRows = parseCsvToRows(content);
      if (parsedRows.length === 0) return;
      const headers = Object.keys(parsedRows[0]);
      setCsvHeaders(headers);
      setCsvRawRows(parsedRows);
      setTextCol(headers.find((h) => /text|comment|review|متن|نظر|بازخورد/i.test(h)) || headers[0]);
      setSourceCol(headers.find((h) => /source|channel|منبع/i.test(h)) || '');
      setDateCol(headers.find((h) => /date|time|تاریخ/i.test(h)) || '');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleCsvConfirm = () => {
    if (!textCol || csvRawRows.length === 0) return;
    const rows: RawInputRow[] = csvRawRows
      .map((r, i) => ({
        id: `csv_${Date.now()}_${i + 1}`,
        text: r[textCol] || '',
        source: sourceCol ? r[sourceCol] : 'فایل CSV',
        date: dateCol ? r[dateCol] : 'نامشخص',
      }))
      .filter((r) => r.text.trim().length > 0);
    onImportRows(rows, replaceExisting);
    setCsvRawRows([]);
    setCsvHeaders([]);
    setImportMessage(`${rows.length} ردیف از فایل CSV با موفقیت تحلیل شد.`);
  };

  return (
    <div className="space-y-6">
      {importMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
          <span>{importMessage}</span>
          <button
            type="button"
            onClick={() => setImportMessage(null)}
            className="text-emerald-700 hover:underline"
          >
            بستن
          </button>
        </div>
      )}

      {/* Offline Persian Transformer Model Hub */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-blue-700" />
              <span>مرکز مدل‌های آفلاین فارسی (بدون نیاز به GPU)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              مدل‌های ParsBERT و Persian Sentiment BERT یک‌بار در پوشه محلی{' '}
              <span className="font-mono-num">{modelsStatus?.cacheDir || 'models_cache/'}</span> ذخیره می‌شوند و در اجراهای بعدی بدون اینترنت و با پردازنده معمولی (CPU) اجرا می‌گردند.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onWarmupModel(activeSmartModelId)}
              disabled={isWarmingModel}
              className="px-3.5 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isWarmingModel ? 'در حال دریافت و کش...' : 'آماده‌سازی مدل فعال'}</span>
            </button>
            <button
              type="button"
              onClick={() => onWarmupModel('all')}
              disabled={isWarmingModel}
              className="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isWarmingModel ? 'animate-spin' : ''}`} />
              <span>دانلود هر ۳ مدل برای حالت کاملاً آفلاین</span>
            </button>
            <button
              type="button"
              onClick={onClearModelCache}
              disabled={isWarmingModel}
              className="px-3 py-2 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>پاک‌سازی کش</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(modelsStatus?.models || []).map((m) => (
            <div key={m.key} className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 leading-snug">{m.label}</div>
                <span
                  className={`text-[11px] font-medium shrink-0 ${
                    m.cachedOnDisk ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {m.cachedOnDisk ? 'ذخیره‌شده آفلاین' : 'نیازمند دانلود'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">{m.task}</p>
              <div className="flex items-center justify-between text-[11px] text-slate-600 pt-2 border-t border-slate-200 font-mono-num">
                <span>
                  کوانتایز {m.dtype.toUpperCase()} · {m.cachedOnDisk ? `${m.diskSizeMb} MB` : `~${m.approxSizeMb} MB`}
                </span>
                <span className="flex items-center gap-1 text-slate-700">
                  {m.loadedInMemory && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                  <span>{m.loadedInMemory ? 'بارگذاری در RAM' : 'آماده روی دیسک'}</span>
                </span>
              </div>
            </div>
          ))}
        </div>

        {modelsStatus && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 font-mono-num">
            <span className="flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-slate-400" />
              <span>مصرف فعلی حافظه سرور: {modelsStatus.serverRamMb} MB</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>حجم کل کش مدل‌ها روی دیسک: {modelsStatus.totalCacheMb} MB</span>
            <span aria-hidden="true">·</span>
            <span>وضعیت آفلاین: {modelsStatus.offlineReady ? 'آماده اجرا بدون اینترنت' : 'نیازمند دریافت اولیه'}</span>
          </div>
        )}
      </div>

      {/* Data Import Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Direct Text Paste */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">ورود مستقیم نظرات (هر خط یک متن)</h3>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>جایگزینی با داده‌های فعلی</span>
            </label>
          </div>

          <textarea
            rows={7}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder="هر خط را به یک نظر یا پیام اختصاص دهید..."
            className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={defaultSource}
              onChange={(e) => setDefaultSource(e.target.value)}
              placeholder="نام منبع (مثلاً اینستاگرام)"
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
            <button
              type="button"
              onClick={handlePasteSubmit}
              disabled={!pastedText.trim()}
              className="px-4 py-2 bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
            >
              افزودن و تحلیل متون
            </button>
          </div>
        </div>

        {/* File Import & Sample Dataset */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-blue-700" />
              <span>بارگذاری فایل CSV یا JSON و دیتاست نمونه</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              پشتیبانی از هزاران نظر مشتری بدون ارسال داده به فضای ابری خارجی.
            </p>
          </div>

          <label className="block border border-dashed border-slate-300 hover:border-blue-600 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-50/50">
            <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2" />
            <div className="text-xs font-medium text-slate-800">انتخاب فایل CSV / TXT / JSON</div>
            <div className="text-[11px] text-slate-500 mt-1">پشتیبانی کامل از UTF-8 فارسی</div>
            <input
              type="file"
              accept=".csv,.txt,.json"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          {csvHeaders.length > 0 && (
            <div className="p-4 rounded-lg border border-blue-200 bg-blue-50/40 space-y-3 text-xs">
              <div className="font-semibold text-blue-950">
                تطبیق ستون‌های فایل ({csvRawRows.length} ردیف)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-600 mb-1">ستون متن</label>
                  <select
                    value={textCol}
                    onChange={(e) => setTextCol(e.target.value)}
                    className="w-full p-1.5 bg-white border border-slate-200 rounded"
                  >
                    {csvHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">ستون منبع</label>
                  <select
                    value={sourceCol}
                    onChange={(e) => setSourceCol(e.target.value)}
                    className="w-full p-1.5 bg-white border border-slate-200 rounded"
                  >
                    <option value="">ندارد</option>
                    {csvHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">ستون تاریخ</label>
                  <select
                    value={dateCol}
                    onChange={(e) => setDateCol(e.target.value)}
                    className="w-full p-1.5 bg-white border border-slate-200 rounded"
                  >
                    <option value="">ندارد</option>
                    {csvHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCsvConfirm}
                className="px-4 py-1.5 bg-blue-800 text-white rounded-lg font-medium"
              >
                شروع تحلیل ردیف‌های CSV
              </button>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-4">
            <div className="text-xs text-slate-600">
              مایل به آزمایش سریع با ۳۲ بازخورد واقعی فارسی و برچسب طلایی هستید؟
            </div>
            <button
              type="button"
              onClick={onLoadSampleDataset}
              className="px-3.5 py-2 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5 text-blue-700" />
              <span>بارگذاری دیتاست نمونه فارسی</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
