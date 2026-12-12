import { EmotionDetection, EmotionType } from '../types/farsiInsight';
import { PreprocessedResult } from './preprocessing';

const EMOTION_LEXICON: Record<EmotionType, { words: string[]; emojis: string[] }> = {
  خشم: {
    words: ['عصبانی', 'عصبی', 'خشمگین', 'توهین', 'توهین‌آمیز', 'چه وضعشه', 'افتضاح', 'مسخره', 'کلافه', 'اعصاب'],
    emojis: ['😡', '🤬', '😤'],
  },
  شادی: {
    words: ['خوشحال', 'خوشحالم', 'شاد', 'عالی', 'فوق‌العاده', 'لذت', 'دمتون', 'ممنون', 'خرسند', 'عالییی'],
    emojis: ['😍', '😊', '❤️', '👏', '🔥'],
  },
  غم: {
    words: ['غمگین', 'ناراحت', 'دلخور', 'دلخورم', 'اندوه', 'افسوس', 'حالم گرفته', 'گریه'],
    emojis: ['😢', '😭', '😔', '💔'],
  },
  ترس: {
    words: ['می‌ترسم', 'میترسم', 'ترس', 'وحشت', 'هراس', 'خطر', 'امنیتی', 'لو رفته', 'هک'],
    emojis: ['😨', '😱'],
  },
  نفرت: {
    words: ['متنفر', 'متنفرم', 'چندش', 'تقلبی', 'آشغال', 'نامرغوب', 'نفرت', 'مزخرف'],
    emojis: ['🤮', '👎'],
  },
  تعجب: {
    words: ['تعجب', 'شگفت‌زده', 'شگفتزده', 'باورنکردنی', 'فکر نمی‌کردم', 'شوکه', 'عجیب'],
    emojis: ['😮', '😲', '🤯'],
  },
  نگرانی: {
    words: ['نگران', 'نگرانم', 'مضطرب', 'استرس', 'دلشوره', 'پیگیری', 'آیا', 'بلاتکلیف'],
    emojis: ['😰', '😟'],
  },
  ناامیدی: {
    words: ['ناامید', 'مأیوس', 'پشیمان', 'ارزش ندارد', 'بی‌فایده', 'ریختیم دور', 'انتظار نداشتم'],
    emojis: ['😞', '😒'],
  },
};

export function detectPersianEmotions(prep: PreprocessedResult): EmotionDetection[] {
  if (prep.isEmptyOrInvalid) return [];

  const detections: EmotionDetection[] = [];
  const text = prep.normalizedText;

  (Object.keys(EMOTION_LEXICON) as EmotionType[]).forEach((emotion) => {
    const def = EMOTION_LEXICON[emotion];
    const matchedTerms: string[] = [];
    let score = 0;

    for (const word of def.words) {
      if (text.includes(word)) {
        matchedTerms.push(word);
        score += 0.34;
      }
    }
    for (const em of prep.emojis) {
      if (def.emojis.includes(em)) {
        matchedTerms.push(`ایموجی ${em}`);
        score += 0.38;
      }
    }

    if (matchedTerms.length > 0) {
      if (prep.exclamationCount > 0 && (emotion === 'خشم' || emotion === 'تعجب' || emotion === 'شادی')) {
        score += 0.1;
      }
      detections.push({
        emotion,
        score: Number(Math.min(0.96, 0.42 + score).toFixed(2)),
        matchedTerms: Array.from(new Set(matchedTerms)),
        clauseText: prep.originalText.slice(0, 95),
      });
    }
  });

  return detections.sort((a, b) => b.score - a.score).slice(0, 3);
}
