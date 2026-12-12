import {
  CustomLexiconEntry,
  HumanAnnotation,
  SentimentLabel,
  SentimentModelType,
  SentimentResult,
} from '../types/farsiInsight';
import { PreprocessedResult } from './preprocessing';

export const CONTRAST_CONJUNCTIONS_REGEX =
  /(?:^|[\s،.!؟])(?:اما|ولی|هرچند|با این حال|البته|گرچه|اگرچه|با وجود این)(?:$|[\s،.!؟])/;

const CLAUSE_SPLIT_REGEX =
  /(?:[.!؟?\n]+|،\s*(?=اما|ولی|هرچند|با این حال|اگرچه|گرچه|ولی خب)|(?:\s+(?:اما|ولی|هرچند|با این حال)\s+)|،\s+)/;

export function splitPersianClauses(text: string): string[] {
  const raw = text
    .split(CLAUSE_SPLIT_REGEX)
    .map((c) => c.trim())
    .filter((c) => c.length >= 4);
  if (raw.length === 0 && text.trim()) return [text.trim()];
  return raw;
}

const POSITIVE_LEXICON: Record<string, number> = {
  عالی: 2.2,
  فوق‌العاده: 2.3,
  فوقالعاده: 2.3,
  بینظیر: 2.2,
  بی‌نظیر: 2.2,
  خوب: 1.5,
  خوشحال: 1.9,
  خوشحالم: 2.0,
  راضی: 1.8,
  راضی‌کننده: 1.7,
  راضیام: 1.8,
  سریع: 1.5,
  محترمانه: 1.7,
  محترم: 1.6,
  باکیفیت: 1.9,
  کیفیت: 0.4,
  تمیز: 1.4,
  دقیق: 1.5,
  شیک: 1.5,
  زیبا: 1.6,
  روان: 1.6,
  مناسب: 1.4,
  به‌صرفه: 1.6,
  بهصرفه: 1.6,
  منصفانه: 1.6,
  عادلانه: 1.6,
  مفید: 1.5,
  کاربردی: 1.6,
  سبک: 1.3,
  خوانا: 1.3,
  پیشنهاد: 1.3,
  حوصله: 1.2,
  معتبر: 1.5,
  سالم: 1.3,
  خوشبختانه: 1.3,
  شگفت‌زده: 1.7,
  شگفتزده: 1.7,
  لذت: 1.8,
  گرم: 1.1,
  حرفه‌ای: 1.8,
  حرفهای: 1.8,
  دمتون: 1.6,
  ممنون: 1.5,
  تشکر: 1.5,
  سپاس: 1.5,
  ضدضربه: 1.2,
  رایگان: 1.1,
  مرتبط: 1.0,
  'سر وقت': 1.6,
  'به موقع': 1.6,
};

const NEGATIVE_LEXICON: Record<string, number> = {
  بد: 1.8,
  افتضاح: 2.5,
  ضعیف: 1.8,
  کند: 1.6,
  تأخیر: 1.8,
  تاخیر: 1.8,
  عصبانی: 2.2,
  عصبی: 2.0,
  خراب: 2.1,
  آسیب: 1.7,
  پاره: 1.8,
  تقلبی: 2.3,
  بی‌کیفیت: 2.2,
  بیکیفیت: 2.2,
  نامرغوب: 2.1,
  گران: 1.8,
  غیرمنطقی: 1.9,
  بالاست: 1.5,
  زیاده: 1.3,
  خطا: 1.7,
  باگ: 1.8,
  مشکل: 1.5,
  ناامید: 2.0,
  غمگین: 1.9,
  دلخور: 1.8,
  دلخورم: 1.8,
  نگران: 1.6,
  نگرانم: 1.6,
  می‌ترسم: 1.8,
  میترسم: 1.8,
  لو: 1.2,
  کلافه: 1.8,
  توهین: 2.3,
  توهین‌آمیز: 2.4,
  پاسخگو: 0.4,
  نمی‌دهد: 1.2,
  نمیدهد: 1.2,
  ندادند: 1.5,
  پاسخ: 0.2,
  گرفته: 1.2,
  دور: 0.8,
  افتضاحه: 2.4,
  کثیف: 2.0,
  سخت: 1.3,
  پیچیده: 1.3,
  طول: 0.9,
  طولانی: 1.4,
  افزایش: 0.8,
  وضعشه: 1.9,
  ارزش: 0.3,
};

const NEGATION_CUES = ['نه', 'اصلا', 'اصلاً', 'نیست', 'نبود', 'ندارد', 'نداره', 'نشده', 'نمی', 'نشد', 'هیچ'];
const INTENSIFIERS = ['خیلی', 'واقعا', 'واقعاً', 'بسیار', 'فوق', 'کاملا', 'کاملاً', 'شدیدا', 'اصلا', 'مطلق'];

const POSITIVE_PHRASES: Array<[RegExp, number, string]> = [
  [/سر\s*وقت/g, 1.8, 'سر وقت'],
  [/ارزش\s+خرید\s+دارد/g, 1.9, 'ارزش خرید دارد'],
  [/با\s+حوصله/g, 1.6, 'با حوصله'],
  [/بدون\s+خطا/g, 1.8, 'بدون خطا'],
  [/بدون\s+کندی/g, 1.8, 'بدون کندی'],
  [/کاملا\s+راضی/g, 2.0, 'کاملا راضی'],
  [/پیشنهاد\s+می‌?کنم/g, 1.6, 'پیشنهاد می‌کنم'],
];

const NEGATIVE_PHRASES: Array<[RegExp, number, string]> = [
  [/پاسخگو\s+نیست/g, 2.2, 'پاسخگو نیست'],
  [/پاسخ\s+(?:درستی\s+)?ندادند/g, 2.1, 'پاسخ ندادند'],
  [/ارزش\s+(?:خرید|پولش\s+رو)\s+ندار[هد]/g, 2.3, 'ارزش خرید ندارد'],
  [/دیگه\s+خرید\s+نمی‌?کنم/g, 2.3, 'دیگه خرید نمی‌کنم'],
  [/ریختیم\s+دور/g, 2.2, 'ریختیم دور'],
  [/حالم\s+گرفته\s+شد/g, 2.0, 'حالم گرفته شد'],
  [/کار\s+نمی‌?کرد/g, 1.8, 'کار نمی‌کرد'],
  [/جواب\s+نمی‌?د[هد]/g, 1.9, 'جواب نمیدهد'],
  [/طول\s+کشید/g, 1.6, 'طول کشید'],
  [/لو\s+رفته/g, 2.1, 'لو رفته'],
  [/خوب\s+نبود/g, 1.8, 'خوب نبود'],
  [/با\s+ت[اأ]خیر/g, 1.7, 'با تأخیر'],
];

const POSITIVE_EMOJIS = new Set(['😍', '❤️', '👏', '🙏', '😊', '👍', '🔥', '🌟', '💯', '✅']);
const NEGATIVE_EMOJIS = new Set(['😡', '😰', '😨', '😤', '😭', '👎', '💔', '😒', '🤮', '🤬']);

export interface AdaptedNbModel {
  trainedCount: number;
  wordLogOdds: Map<string, number>;
}

export function trainAdaptedSentimentModel(
  docs: Array<{ id: string; tokens: string[] }>,
  annotations: Record<string, HumanAnnotation>
): AdaptedNbModel {
  const posCounts = new Map<string, number>();
  const negCounts = new Map<string, number>();
  let totalPosTokens = 0;
  let totalNegTokens = 0;
  let trainedCount = 0;

  for (const d of docs) {
    const ann = annotations[d.id];
    if (!ann?.sentiment) continue;
    if (ann.sentiment === 'مثبت') {
      trainedCount++;
      for (const t of d.tokens) {
        posCounts.set(t, (posCounts.get(t) ?? 0) + 1);
        totalPosTokens++;
      }
    } else if (ann.sentiment === 'منفی') {
      trainedCount++;
      for (const t of d.tokens) {
        negCounts.set(t, (negCounts.get(t) ?? 0) + 1);
        totalNegTokens++;
      }
    }
  }

  const wordLogOdds = new Map<string, number>();
  if (trainedCount >= 2) {
    const vocab = new Set([...posCounts.keys(), ...negCounts.keys()]);
    const vSize = vocab.size || 1;
    for (const word of vocab) {
      const pPos = ((posCounts.get(word) ?? 0) + 1) / (totalPosTokens + vSize);
      const pNeg = ((negCounts.get(word) ?? 0) + 1) / (totalNegTokens + vSize);
      const logOdds = Math.log(pPos / pNeg);
      if (Math.abs(logOdds) >= 0.35) {
        wordLogOdds.set(word, logOdds);
      }
    }
  }

  return { trainedCount, wordLogOdds };
}

function scoreClausePolarity(
  clauseText: string,
  tokens: string[],
  customLexicon: CustomLexiconEntry[] = [],
  adaptedModel?: AdaptedNbModel
): { pos: number; neg: number; posHits: string[]; negHits: string[] } {
  let pos = 0;
  let neg = 0;
  const posHits: string[] = [];
  const negHits: string[] = [];

  for (const [re, w, label] of POSITIVE_PHRASES) {
    re.lastIndex = 0;
    if (re.test(clauseText)) {
      pos += w;
      posHits.push(label);
    }
  }
  for (const [re, w, label] of NEGATIVE_PHRASES) {
    re.lastIndex = 0;
    if (re.test(clauseText)) {
      neg += w;
      negHits.push(label);
    }
  }

  const customMap = new Map(customLexicon.map((c) => [c.word.trim(), c]));

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : '';
    const next = i + 1 < tokens.length ? tokens[i + 1] : '';
    const hasNegWindow =
      NEGATION_CUES.some((n) => prev === n || next === n || tok.startsWith('نمی') || tok.startsWith('نا')) ||
      (i > 1 && NEGATION_CUES.includes(tokens[i - 2]));
    const multiplier = INTENSIFIERS.includes(prev) ? 1.35 : 1.0;

    const custom = customMap.get(tok);
    if (custom) {
      if (custom.polarity === 'positive') {
        if (hasNegWindow) {
          neg += custom.weight * multiplier;
          negHits.push(`نفی ${tok}`);
        } else {
          pos += custom.weight * multiplier;
          posHits.push(tok);
        }
      } else {
        if (hasNegWindow) {
          pos += custom.weight * 0.7;
          posHits.push(`نفی ${tok}`);
        } else {
          neg += custom.weight * multiplier;
          negHits.push(tok);
        }
      }
      continue;
    }

    const pScore = POSITIVE_LEXICON[tok];
    const nScore = NEGATIVE_LEXICON[tok];

    if (pScore && pScore >= 0.8) {
      if (hasNegWindow) {
        neg += pScore * 0.9 * multiplier;
        negHits.push(`نفی ${tok}`);
      } else {
        pos += pScore * multiplier;
        posHits.push(tok);
      }
    } else if (nScore && nScore >= 0.8) {
      if (hasNegWindow && !tok.startsWith('غیر') && !tok.startsWith('بی')) {
        pos += nScore * 0.65;
        posHits.push(`نفی ${tok}`);
      } else {
        neg += nScore * multiplier;
        negHits.push(tok);
      }
    }

    if (adaptedModel && adaptedModel.trainedCount >= 2) {
      const lo = adaptedModel.wordLogOdds.get(tok);
      if (lo) {
        if (lo > 0) pos += Math.min(0.9, lo * 0.35);
        else neg += Math.min(0.9, Math.abs(lo) * 0.35);
      }
    }
  }

  return {
    pos,
    neg,
    posHits: Array.from(new Set(posHits)),
    negHits: Array.from(new Set(negHits)),
  };
}

export function analyzePersianSentiment(
  prep: PreprocessedResult,
  options: {
    modelType?: SentimentModelType;
    customLexicon?: CustomLexiconEntry[];
    adaptedModel?: AdaptedNbModel;
  } = {}
): SentimentResult {
  if (prep.isEmptyOrInvalid) {
    return {
      label: 'خنثی',
      confidence: 0.5,
      classScores: { مثبت: 0.15, منفی: 0.15, خنثی: 0.65, ترکیبی: 0.05 },
      explanation: prep.invalidReason || 'متن نامعتبر یا خالی.',
      isLowConfidence: true,
      matchedPositive: [],
      matchedNegative: [],
    };
  }

  const clauses = splitPersianClauses(prep.normalizedText);
  const hasContrast = CONTRAST_CONJUNCTIONS_REGEX.test(prep.normalizedText);

  let totalPos = 0;
  let totalNeg = 0;
  const allPosHits: string[] = [];
  const allNegHits: string[] = [];

  for (const cl of clauses) {
    const clTokens = cl
      .replace(/[!؟?.,،؛:()«»]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    const res = scoreClausePolarity(
      cl,
      clTokens,
      options.customLexicon,
      options.modelType === 'adapted_project' ? options.adaptedModel : undefined
    );
    totalPos += res.pos;
    totalNeg += res.neg;
    allPosHits.push(...res.posHits);
    allNegHits.push(...res.negHits);
  }

  for (const em of prep.emojis) {
    if (POSITIVE_EMOJIS.has(em)) {
      totalPos += 1.4;
      allPosHits.push(`ایموجی ${em}`);
    } else if (NEGATIVE_EMOJIS.has(em)) {
      totalNeg += 1.5;
      allNegHits.push(`ایموجی ${em}`);
    }
  }

  if (prep.elongatedWords.length > 0 && totalPos > totalNeg) {
    totalPos += 0.6;
  } else if (prep.exclamationCount >= 2 && totalNeg > totalPos) {
    totalNeg += 0.5;
  }

  const matchedPositive = Array.from(new Set(allPosHits));
  const matchedNegative = Array.from(new Set(allNegHits));

  let label: SentimentLabel = 'خنثی';
  let sPos = totalPos;
  let sNeg = totalNeg;
  let sNeu = 0.7;
  let sMix = 0.25;

  if (totalPos < 0.8 && totalNeg < 0.8) {
    label = 'خنثی';
    sNeu = 2.4;
    sPos = Math.max(0.4, totalPos);
    sNeg = Math.max(0.4, totalNeg);
    sMix = 0.3;
  } else if (totalPos >= 1.1 && totalNeg >= 1.1 && (hasContrast || Math.min(totalPos, totalNeg) >= 1.4)) {
    label = 'ترکیبی';
    sMix = Math.max(totalPos, totalNeg) * 1.15;
    sNeu = 0.2;
  } else if (totalPos > totalNeg) {
    label = 'مثبت';
    sPos = totalPos * 1.35 + 0.4;
    sNeu = 0.2;
  } else {
    label = 'منفی';
    sNeg = totalNeg * 1.35 + 0.4;
    sNeu = 0.2;
  }

  const total = sPos + sNeg + sNeu + sMix || 1;
  const classScores: Record<SentimentLabel, number> = {
    مثبت: Number((sPos / total).toFixed(3)),
    منفی: Number((sNeg / total).toFixed(3)),
    خنثی: Number((sNeu / total).toFixed(3)),
    ترکیبی: Number((sMix / total).toFixed(3)),
  };

  let confidence = Math.max(classScores[label], 0.45);
  if (label === 'مثبت' || label === 'منفی') {
    const strength = Math.abs(totalPos - totalNeg);
    confidence = Math.min(0.97, 0.58 + strength * 0.14);
  } else if (label === 'ترکیبی') {
    confidence = Math.min(0.91, 0.55 + Math.min(totalPos, totalNeg) * 0.14);
  } else {
    confidence = Math.min(0.88, 0.62 + (1 - Math.max(totalPos, totalNeg)) * 0.2);
  }
  confidence = Number(confidence.toFixed(2));

  const evParts: string[] = [];
  if (matchedPositive.length > 0) evParts.push(`نشانه‌های مثبت: ${matchedPositive.slice(0, 4).join('، ')}`);
  if (matchedNegative.length > 0) evParts.push(`نشانه‌های منفی: ${matchedNegative.slice(0, 4).join('، ')}`);
  if (hasContrast) evParts.push('حرف ربط تقابلی (اما/ولی)');

  return {
    label,
    confidence,
    classScores,
    explanation: evParts.length > 0 ? evParts.join(' · ') : 'لحن خبری یا خنثی بدون واژگان احساسی برجسته',
    isLowConfidence: confidence < 0.62,
    matchedPositive,
    matchedNegative,
  };
}

export interface TextHighlightSpan {
  text: string;
  polarity: 'positive' | 'negative' | 'neutral';
}

export function splitTextWithEvidenceHighlights(
  text: string,
  matchedPositive: string[] = [],
  matchedNegative: string[] = []
): TextHighlightSpan[] {
  const cleanPos = matchedPositive.filter((w) => !w.startsWith('ایموجی') && w.length >= 2);
  const cleanNeg = matchedNegative.filter((w) => !w.startsWith('ایموجی') && w.length >= 2);
  const terms = [
    ...cleanPos.map((t) => ({ term: t.replace(/^نفی\s+/, ''), polarity: 'positive' as const })),
    ...cleanNeg.map((t) => ({ term: t.replace(/^نفی\s+/, ''), polarity: 'negative' as const })),
  ].sort((a, b) => b.term.length - a.term.length);

  if (terms.length === 0) return [{ text, polarity: 'neutral' }];

  const escaped = terms.map((t) => t.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'g');
  const termMap = new Map(terms.map((t) => [t.term, t.polarity]));

  const parts = text.split(regex).filter((p) => p.length > 0);
  return parts.map((part) => ({
    text: part,
    polarity: termMap.get(part) || 'neutral',
  }));
}
