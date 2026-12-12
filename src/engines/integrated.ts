import {
  AnalyzedDocument,
  ConfidenceBucket,
  ConfidenceStats,
  DriverImpactItem,
  EmotionType,
  IntegratedInsights,
  SentimentLabel,
  TopicInfo,
  TopKeywordInsight,
} from '../types/farsiInsight';
import { isPersianStopWord, preprocessPersianText } from './preprocessing';

const ALL_EMOTIONS: EmotionType[] = ['خشم', 'شادی', 'غم', 'ترس', 'نفرت', 'تعجب', 'نگرانی', 'ناامیدی'];

function calcNetScore(docs: AnalyzedDocument[]): number {
  if (docs.length === 0) return 0;
  let pos = 0;
  let neg = 0;
  for (const d of docs) {
    if (d.sentiment.label === 'مثبت') pos++;
    else if (d.sentiment.label === 'منفی') neg++;
  }
  return Math.round(((pos - neg) / docs.length) * 100);
}

export function computeIntegratedInsights(
  documents: AnalyzedDocument[],
  topics: TopicInfo[]
): IntegratedInsights {
  const validDocs = documents.filter((d) => !d.isInvalid);
  const uniqueValidDocs = validDocs.filter((d) => !d.isDuplicate);
  const duplicateDocs = documents.filter((d) => d.isDuplicate).length;
  const invalidDocs = documents.filter((d) => d.isInvalid).length;

  const sentimentDistribution: Record<SentimentLabel, number> = {
    مثبت: 0,
    منفی: 0,
    خنثی: 0,
    ترکیبی: 0,
  };
  const emotionDistribution: Record<EmotionType, number> = {
    خشم: 0,
    شادی: 0,
    غم: 0,
    ترس: 0,
    نفرت: 0,
    تعجب: 0,
    نگرانی: 0,
    ناامیدی: 0,
  };

  for (const d of validDocs) {
    sentimentDistribution[d.sentiment.label]++;
    for (const em of d.emotions) {
      emotionDistribution[em.emotion]++;
    }
  }

  const netSentimentScore = calcNetScore(validDocs);

  // Confidence stats & 5-bucket calibration histogram
  const bucketDefs = [
    { rangeLabel: '۴۰–۵۵٪', min: 0, max: 0.55 },
    { rangeLabel: '۵۵–۷۰٪', min: 0.55, max: 0.7 },
    { rangeLabel: '۷۰–۸۰٪', min: 0.7, max: 0.8 },
    { rangeLabel: '۸۰–۹۰٪', min: 0.8, max: 0.9 },
    { rangeLabel: '۹۰–۱۰۰٪', min: 0.9, max: 1.01 },
  ];
  const bucketCounts = new Array<number>(bucketDefs.length).fill(0);
  let confSum = 0;
  let highCount = 0;
  let mediumCount = 0;
  let lowCount = 0;

  for (const d of validDocs) {
    const c = d.sentiment.confidence;
    confSum += c;
    if (c >= 0.8) highCount++;
    else if (c >= 0.65) mediumCount++;
    else lowCount++;

    for (let i = 0; i < bucketDefs.length; i++) {
      if (c >= bucketDefs[i].min && c < bucketDefs[i].max) {
        bucketCounts[i]++;
        break;
      }
    }
  }

  const buckets: ConfidenceBucket[] = bucketDefs.map((b, i) => ({
    ...b,
    count: bucketCounts[i],
  }));

  const confidenceStats: ConfidenceStats = {
    avgConfidence: validDocs.length > 0 ? Number(((confSum / validDocs.length) * 100).toFixed(1)) : 0,
    highCount,
    mediumCount,
    lowCount,
    buckets,
  };

  // Aspect summary & Driver Impact (Chattermill / Qualtrics Driver iQ style)
  const aspectMap = new Map<
    string,
    {
      group: string;
      positive: number;
      negative: number;
      neutral: number;
      mixed: number;
      total: number;
      confSum: number;
      quotes: Array<{ docId: string; text: string; sentiment: SentimentLabel; confidence: number }>;
    }
  >();

  for (const d of uniqueValidDocs) {
    for (const asp of d.aspects) {
      const entry = aspectMap.get(asp.aspect) || {
        group: asp.group,
        positive: 0,
        negative: 0,
        neutral: 0,
        mixed: 0,
        total: 0,
        confSum: 0,
        quotes: [],
      };
      entry.total++;
      entry.confSum += asp.confidence;
      if (asp.sentiment === 'مثبت') entry.positive++;
      else if (asp.sentiment === 'منفی') entry.negative++;
      else if (asp.sentiment === 'ترکیبی') entry.mixed++;
      else entry.neutral++;

      if (entry.quotes.length < 6) {
        entry.quotes.push({
          docId: d.id,
          text: d.originalText,
          sentiment: asp.sentiment,
          confidence: asp.confidence,
        });
      }
      aspectMap.set(asp.aspect, entry);
    }
  }

  const aspectSummary = Array.from(aspectMap.entries())
    .map(([aspect, st]) => ({
      aspect,
      group: st.group,
      total: st.total,
      positive: st.positive,
      negative: st.negative,
      neutral: st.neutral,
      mixed: st.mixed,
      netScore: st.total > 0 ? Math.round(((st.positive - st.negative) / st.total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const totalValidRef = Math.max(1, uniqueValidDocs.length);
  const driverImpacts: DriverImpactItem[] = Array.from(aspectMap.entries())
    .map(([name, st]) => {
      const netSentiment = st.total > 0 ? Math.round(((st.positive - st.negative) / st.total) * 100) : 0;
      const impactScore = Number((((st.positive - st.negative) / totalValidRef) * 100).toFixed(1));
      return {
        name,
        kind: 'aspect' as const,
        mentions: st.total,
        positiveCount: st.positive,
        negativeCount: st.negative,
        netSentiment,
        impactScore,
        avgConfidence: Number(((st.confSum / Math.max(1, st.total)) * 100).toFixed(1)),
        sampleQuotes: st.quotes,
      };
    })
    .sort((a, b) => Math.abs(b.impactScore) - Math.abs(a.impactScore));

  // Top keywords colored by polarity
  const kwMap = new Map<string, { count: number; pos: number; neg: number }>();
  for (const d of uniqueValidDocs) {
    const prep = preprocessPersianText(d.originalText);
    const uniqToks = new Set(prep.tokens.filter((t) => t.length >= 3 && !isPersianStopWord(t)));
    for (const w of uniqToks) {
      const cur = kwMap.get(w) || { count: 0, pos: 0, neg: 0 };
      cur.count++;
      if (d.sentiment.label === 'مثبت') cur.pos++;
      else if (d.sentiment.label === 'منفی') cur.neg++;
      kwMap.set(w, cur);
    }
  }

  const topKeywords: TopKeywordInsight[] = Array.from(kwMap.entries())
    .filter(([, v]) => v.count >= 2)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 18)
    .map(([word, v]) => {
      const positiveRatio = Math.round((v.pos / v.count) * 100);
      const negativeRatio = Math.round((v.neg / v.count) * 100);
      const polarity: 'positive' | 'negative' | 'mixed' =
        positiveRatio >= negativeRatio + 20
          ? 'positive'
          : negativeRatio >= positiveRatio + 20
            ? 'negative'
            : 'mixed';
      return { word, count: v.count, positiveRatio, negativeRatio, polarity };
    });

  // Date Trends
  const dateMap = new Map<string, AnalyzedDocument[]>();
  for (const d of validDocs) {
    const key = d.date || 'نامشخص';
    const arr = dateMap.get(key) || [];
    arr.push(d);
    dateMap.set(key, arr);
  }
  const dateTrends = Array.from(dateMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, list]) => ({
      date,
      total: list.length,
      positive: list.filter((x) => x.sentiment.label === 'مثبت').length,
      negative: list.filter((x) => x.sentiment.label === 'منفی').length,
      mixed: list.filter((x) => x.sentiment.label === 'ترکیبی').length,
      neutral: list.filter((x) => x.sentiment.label === 'خنثی').length,
      netScore: calcNetScore(list),
    }));

  // Source Breakdown
  const sourceMap = new Map<string, AnalyzedDocument[]>();
  for (const d of validDocs) {
    const key = d.source || 'نامشخص';
    const arr = sourceMap.get(key) || [];
    arr.push(d);
    sourceMap.set(key, arr);
  }
  const sourceBreakdown = Array.from(sourceMap.entries())
    .map(([source, list]) => ({
      source,
      total: list.length,
      positive: list.filter((x) => x.sentiment.label === 'مثبت').length,
      negative: list.filter((x) => x.sentiment.label === 'منفی').length,
    }))
    .sort((a, b) => b.total - a.total);

  // Alerts
  const alerts: IntegratedInsights['alerts'] = [];
  const criticalNegAspects = driverImpacts.filter((d) => d.impactScore <= -5);
  for (const asp of criticalNegAspects.slice(0, 2)) {
    alerts.push({
      id: `alert_asp_${asp.name}`,
      severity: 'high',
      title: `اثر منفی بالا در جنبه «${asp.name}»`,
      description: `این جنبه با ${asp.negativeCount} بازخورد منفی، شاخص خالص رضایت را ${Math.abs(asp.impactScore)}٪ کاهش داده است.`,
      relatedDocIds: asp.sampleQuotes.filter((q) => q.sentiment === 'منفی').map((q) => q.docId),
    });
  }

  const securityDocs = validDocs.filter(
    (d) => d.emotions.some((e) => e.emotion === 'ترس') || d.aspects.some((a) => a.aspect.includes('امنیت'))
  );
  if (securityDocs.length > 0) {
    alerts.push({
      id: 'alert_security_fear',
      severity: 'high',
      title: 'هشدار ریسک امنیتی و ترس کاربر',
      description: `${securityDocs.length} بازخورد شامل نشانه‌های ترس یا دغدغه امنیتی شناسایی شد و نیازمند بررسی فوری تیم فنی است.`,
      relatedDocIds: securityDocs.map((d) => d.id),
    });
  }

  const lowConfDocs = validDocs.filter((d) => d.sentiment.isLowConfidence);
  if (lowConfDocs.length > 0 && validDocs.length >= 5) {
    alerts.push({
      id: 'alert_low_conf',
      severity: 'medium',
      title: 'موارد با ضریب اطمینان پایین برای بازبینی انسانی',
      description: `${lowConfDocs.length} متن دارای ابهام یا اختلاف بین مدل عصبی و قواعد فارسی است؛ برچسب‌گذاری انسانی این موارد دقت پروژه را افزایش می‌دهد.`,
      relatedDocIds: lowConfDocs.slice(0, 5).map((d) => d.id),
    });
  }

  // Executive Summary
  const executiveSummary: string[] = [];
  if (validDocs.length > 0) {
    const posPct = Math.round((sentimentDistribution.مثبت / validDocs.length) * 100);
    const negPct = Math.round((sentimentDistribution.منفی / validDocs.length) * 100);
    executiveSummary.push(
      `از مجموع ${validDocs.length} بازخورد معتبر، ${posPct}٪ مثبت و ${negPct}٪ منفی هستند؛ شاخص خالص احساسات (NSI) برابر با ${netSentimentScore > 0 ? '+' : ''}${netSentimentScore} و میانگین ضریب اطمینان مدل ${confidenceStats.avgConfidence}٪ است.`
    );
  }
  const topEmotion = ALL_EMOTIONS.map((e) => ({ e, c: emotionDistribution[e] })).sort((a, b) => b.c - a.c)[0];
  if (topEmotion && topEmotion.c > 0) {
    executiveSummary.push(`غالب‌ترین هیجان شناسایی‌شده در متون «${topEmotion.e}» با ${topEmotion.c} مورد وقوع است.`);
  }
  if (driverImpacts.length > 0) {
    const worst = [...driverImpacts].sort((a, b) => a.impactScore - b.impactScore)[0];
    const best = [...driverImpacts].sort((a, b) => b.impactScore - a.impactScore)[0];
    if (best && best.impactScore > 0) {
      executiveSummary.push(`قوی‌ترین پیشران مثبت تجربه مشتری «${best.name}» با اثر خالص +${best.impactScore}٪ است.`);
    }
    if (worst && worst.impactScore < 0) {
      executiveSummary.push(`مهم‌ترین گلوگاه نارضایتی «${worst.name}» با اثر منفی ${worst.impactScore}٪ و میانگین اطمینان ${worst.avgConfidence}٪ شناسایی شد.`);
    }
  }
  if (topics.length > 0) {
    executiveSummary.push(`پرتکرارترین خوشه موضوعی «${topics[0].name}» با سهم ${topics[0].docCount} بازخورد است.`);
  }

  return {
    totalDocs: documents.length,
    validDocs: validDocs.length,
    duplicateDocs,
    invalidDocs,
    netSentimentScore,
    sentimentDistribution,
    emotionDistribution,
    aspectSummary,
    driverImpacts,
    confidenceStats,
    topKeywords,
    dateTrends,
    sourceBreakdown,
    alerts,
    executiveSummary,
  };
}
