import { AspectMention, CustomAspectDef, CustomLexiconEntry } from '../types/farsiInsight';
import { PreprocessedResult, preprocessPersianText } from './preprocessing';
import { analyzePersianSentiment, splitPersianClauses } from './sentiment';

export const DEFAULT_ASPECT_DEFINITIONS: CustomAspectDef[] = [
  {
    id: 'asp_quality',
    name: 'کیفیت محصول و خدمات',
    group: 'کیفیت',
    keywords: ['کیفیت', 'باکیفیت', 'ساخت', 'دستگاه', 'کالا', 'محصول', 'خدمات', 'تقلبی', 'شیشه', 'غذا', 'جنس'],
  },
  {
    id: 'asp_price',
    name: 'قیمت و تعرفه',
    group: 'ارزش و قیمت',
    keywords: ['قیمت', 'تعرفه', 'هزینه', 'تخفیف', 'ارزش', 'گران', 'اشتراک', 'فاکتور', 'پول'],
  },
  {
    id: 'asp_delivery',
    name: 'سرعت ارسال و تحویل',
    group: 'لجستیک',
    keywords: ['ارسال', 'تحویل', 'پیک', 'تأخیر', 'تاخیر', 'انبار', 'پست', 'زمان'],
  },
  {
    id: 'asp_support',
    name: 'پشتیبانی و پاسخگویی',
    group: 'پشتیبانی',
    keywords: ['پشتیبانی', 'اپراتور', 'پاسخگویی', 'پاسخگو', 'پاسخ', 'تماس', 'کارشناس', 'تیکت', 'برخورد', 'پیگیری'],
  },
  {
    id: 'asp_packaging',
    name: 'بسته‌بندی و ظاهر',
    group: 'بسته‌بندی',
    keywords: ['بسته‌بندی', 'بسته بندی', 'بسته', 'کارتن', 'شیک', 'ضدضربه'],
  },
  {
    id: 'asp_ux',
    name: 'رابط کاربری و نرم‌افزار',
    group: 'نرم‌افزار',
    keywords: ['اپلیکیشن', 'سایت', 'رابط کاربری', 'طراحی', 'فونت', 'جستجو', 'آپدیت', 'نسخه', 'درگاه'],
  },
  {
    id: 'asp_perf',
    name: 'عملکرد و سرعت سیستم',
    group: 'عملکرد فنی',
    keywords: ['سرعت', 'لود', 'کندی', 'خطا', 'پرداخت', 'عملکرد', 'کارکرد', 'سبک'],
  },
  {
    id: 'asp_security',
    name: 'امنیت و حریم خصوصی',
    group: 'امنیت',
    keywords: ['امنیتی', 'اطلاعات', 'حساب', 'لو', 'باگ', 'گارانتی'],
  },
];

export function extractAspectSentiments(
  prep: PreprocessedResult,
  customAspects: CustomAspectDef[] = DEFAULT_ASPECT_DEFINITIONS,
  customLexicon: CustomLexiconEntry[] = []
): AspectMention[] {
  if (prep.isEmptyOrInvalid) return [];

  const clauses = splitPersianClauses(prep.normalizedText);
  const results: AspectMention[] = [];

  for (const clause of clauses) {
    const clausePrep = preprocessPersianText(clause);
    const clauseSent = analyzePersianSentiment(clausePrep, { customLexicon });

    for (const def of customAspects) {
      const matchedKeyword = def.keywords.find((kw) => clause.includes(kw));
      if (!matchedKeyword) continue;

      const existing = results.find((r) => r.aspect === def.name);
      if (existing) {
        if (existing.sentiment !== clauseSent.label && clauseSent.label !== 'خنثی') {
          existing.sentiment = 'ترکیبی';
          existing.snippet = `${existing.snippet} / ${clause}`;
        }
        continue;
      }

      results.push({
        aspect: def.name,
        group: def.group,
        sentiment: clauseSent.label,
        confidence: clauseSent.confidence,
        snippet: clause,
        matchedKeyword,
      });
    }
  }

  return results;
}
