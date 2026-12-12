import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { CustomLexiconEntry, EngineSettings } from '../types/farsiInsight';

interface SettingsPageProps {
  settings: EngineSettings;
  customLexicon: CustomLexiconEntry[];
  onUpdateSettings: (next: EngineSettings) => void;
  onUpdateLexicon: (next: CustomLexiconEntry[]) => void;
  onReanalyzeAll: () => void;
}

export function SettingsPage({
  settings,
  customLexicon,
  onUpdateSettings,
  onUpdateLexicon,
  onReanalyzeAll,
}: SettingsPageProps) {
  const [word, setWord] = useState('');
  const [polarity, setPolarity] = useState<'positive' | 'negative'>('positive');
  const [weight, setWeight] = useState(1.8);

  const addWord = () => {
    if (!word.trim()) return;
    onUpdateLexicon([
      ...customLexicon.filter((x) => x.word !== word.trim()),
      { word: word.trim(), polarity, weight },
    ]);
    setWord('');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">تنظیمات موتورهای پردازش زبان فارسی</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              انتخاب بین موتور سبک سریع و موتور هوشمند ترنسفورمر آفلاین (ParsBERT / Persian BERT)
            </p>
          </div>
          <button
            type="button"
            onClick={onReanalyzeAll}
            className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
          >
            اعمال و بازتحلیل کل پروژه
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-lg border border-slate-200 space-y-2">
            <div className="font-semibold text-slate-900">موتور تحلیل اصلی</div>
            <select
              value={settings.engineTier}
              onChange={(e) =>
                onUpdateSettings({ ...settings, engineTier: e.target.value as EngineSettings['engineTier'] })
              }
              className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="light">موتور سبک (قواعد فارسی + NMF / فوق‌سریع)</option>
              <option value="smart">موتور هوشمند ترنسفورمر آفلاین (بدون نیاز به GPU)</option>
            </select>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 space-y-2">
            <div className="font-semibold text-slate-900">مدل فارسی موتور هوشمند</div>
            <select
              value={settings.smartModelId}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  smartModelId: e.target.value as EngineSettings['smartModelId'],
                })
              }
              className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="cinesense_persian_bert">Persian Sentiment BERT (CineSense INT8)</option>
              <option value="parsbert_mlm">ParsBERT Base Persian (HooshvareLab ONNX Q4)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {(
            [
              { key: 'enableSentiment', label: 'تحلیل قطبیت احساسات' },
              { key: 'enableEmotion', label: 'تشخیص ۸ هیجان فارسی' },
              { key: 'enableAspect', label: 'تحلیل مبتنی بر جنبه (ABSA)' },
              { key: 'enableTopic', label: 'استخراج و خوشه‌بندی موضوعات' },
              { key: 'deduplicateTexts', label: 'شناسایی خودکار متون تکراری' },
              { key: 'maskPiiInReports', label: 'پوشش شماره تماس و ایمیل در خروجی' },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50"
            >
              <span className="text-slate-800 font-medium">{item.label}</span>
              <input
                type="checkbox"
                checked={Boolean(settings[item.key])}
                onChange={(e) => onUpdateSettings({ ...settings, [item.key]: e.target.checked })}
                className="rounded border-slate-300"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Custom Domain Lexicon */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">واژه‌نامه اختصاصی دامنه کسب‌وکار</h3>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            value={word}
            onChange={(e) => setWord(e.target.value)}
            placeholder="واژه فارسی (مثلاً آکبند)"
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg"
          />
          <select
            value={polarity}
            onChange={(e) => setPolarity(e.target.value as 'positive' | 'negative')}
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg"
          >
            <option value="positive">قطبیت مثبت</option>
            <option value="negative">قطبیت منفی</option>
          </select>
          <input
            type="number"
            step="0.2"
            min="0.5"
            max="3.0"
            value={weight}
            onChange={(e) => setWeight(Number(e.target.value))}
            className="p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono-num"
          />
          <button
            type="button"
            onClick={addWord}
            className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white rounded-lg font-medium flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>افزودن به واژه‌نامه</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {customLexicon.map((entry) => (
            <div
              key={entry.word}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs flex items-center gap-2"
            >
              <span className={entry.polarity === 'positive' ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>
                {entry.word} ({entry.polarity === 'positive' ? '+' : '-'}{entry.weight})
              </span>
              <button
                type="button"
                onClick={() => onUpdateLexicon(customLexicon.filter((x) => x.word !== entry.word))}
                className="text-slate-400 hover:text-rose-600"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
