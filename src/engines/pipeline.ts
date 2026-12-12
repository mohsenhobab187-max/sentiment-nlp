import {
  AnalyzedDocument,
  CustomAspectDef,
  CustomLexiconEntry,
  EngineSettings,
  HumanAnnotation,
  ProcessingMetrics,
  RawInputRow,
  TopicInfo,
} from '../types/farsiInsight';
import { DEFAULT_ASPECT_DEFINITIONS, extractAspectSentiments } from './aspect';
import { detectPersianEmotions } from './emotion';
import { preprocessPersianText } from './preprocessing';
import { analyzePersianSentiment, trainAdaptedSentimentModel } from './sentiment';
import { runTopicModeling } from './topicModeling';

export function getDefaultEngineSettings(): EngineSettings {
  return {
    engineTier: 'light',
    smartModelId: 'cinesense_persian_bert',
    processingMode: 'accurate',
    sentimentModel: 'general_persian',
    enableSentiment: true,
    enableEmotion: true,
    enableAspect: true,
    enableTopic: true,
    topicCount: 'auto',
    normalizeDigitsToLatin: true,
    deduplicateTexts: true,
    maskPiiInReports: true,
  };
}

export interface PipelineRunParams {
  rawRows?: RawInputRow[];
  existingDocs?: AnalyzedDocument[];
  settings: EngineSettings;
  customAspects: CustomAspectDef[];
  customLexicon: CustomLexiconEntry[];
  annotations: Record<string, HumanAnnotation>;
  forceReanalyze?: boolean;
}

export function runAnalysisPipeline(params: PipelineRunParams): {
  documents: AnalyzedDocument[];
  topics: TopicInfo[];
  metrics: ProcessingMetrics;
} {
  const startTime = performance.now();

  const {
    rawRows,
    existingDocs = [],
    settings,
    customAspects = DEFAULT_ASPECT_DEFINITIONS,
    customLexicon = [],
    annotations = {},
    forceReanalyze = false,
  } = params;

  const existingById = new Map(existingDocs.map((d) => [d.id, d]));

  const inputs: Array<{ id: string; text: string; source: string; date: string }> = rawRows
    ? rawRows.map((r, idx) => ({
        id: r.id || `doc_${Date.now()}_${idx + 1}`,
        text: r.text,
        source: r.source?.trim() || 'ورود مستقیم',
        date: r.date?.trim() || 'نامشخص',
      }))
    : existingDocs.map((d) => ({
        id: d.id,
        text: d.originalText,
        source: d.source,
        date: d.date,
      }));

  const preps = inputs.map((inp) => ({
    inp,
    prep: preprocessPersianText(inp.text, {
      normalizeDigitsToLatin: settings.normalizeDigitsToLatin,
    }),
  }));

  const adaptedModel = trainAdaptedSentimentModel(
    preps.map((p) => ({ id: p.inp.id, tokens: p.prep.tokens })),
    annotations
  );

  const seenHashes = new Map<string, string>();
  let skippedUnchanged = 0;
  let duplicatesDetected = 0;
  let invalidDetected = 0;

  const lightEngineLabel =
    settings.processingMode === 'accurate'
      ? 'موتور سبک دقیق (قواعد فارسی + NMF دوگرمی)'
      : 'موتور سبک فوری (قواعد فارسی + K-Means)';

  let analyzedDocs: AnalyzedDocument[] = preps.map(({ inp, prep }) => {
    if (prep.isEmptyOrInvalid) invalidDetected++;

    let isDuplicate = false;
    let duplicateOfId: string | undefined;
    if (!prep.isEmptyOrInvalid && settings.deduplicateTexts) {
      const existingFirstId = seenHashes.get(prep.contentHash);
      if (existingFirstId) {
        isDuplicate = true;
        duplicateOfId = existingFirstId;
        duplicatesDetected++;
      } else {
        seenHashes.set(prep.contentHash, inp.id);
      }
    }

    const prev = existingById.get(inp.id);
    if (!forceReanalyze && prev && prev.contentHash === prep.contentHash && prev.isDuplicate === isDuplicate) {
      skippedUnchanged++;
      return prev;
    }

    const sentiment = settings.enableSentiment
      ? {
          ...analyzePersianSentiment(prep, {
            modelType: settings.sentimentModel,
            customLexicon,
            adaptedModel,
          }),
          engineUsed: lightEngineLabel,
        }
      : {
          label: 'خنثی' as const,
          confidence: 0,
          classScores: { مثبت: 0, منفی: 0, خنثی: 1, ترکیبی: 0 },
          explanation: 'موتور تحلیل قطبیت غیرفعال است.',
          isLowConfidence: false,
          engineUsed: lightEngineLabel,
        };

    const emotions = settings.enableEmotion && !prep.isEmptyOrInvalid ? detectPersianEmotions(prep) : [];

    const aspects =
      settings.enableAspect && !prep.isEmptyOrInvalid
        ? extractAspectSentiments(prep, customAspects, customLexicon)
        : [];

    return {
      id: inp.id,
      originalText: prep.originalText,
      normalizedText: prep.normalizedText,
      contentHash: prep.contentHash,
      source: inp.source,
      date: inp.date,
      isDuplicate,
      duplicateOfId,
      isInvalid: prep.isEmptyOrInvalid,
      invalidReason: prep.invalidReason,
      preprocessing: {
        emojis: prep.emojis,
        exclamationCount: prep.exclamationCount,
        questionCount: prep.questionCount,
        elongatedWords: prep.elongatedWords,
      },
      sentiment,
      emotions,
      aspects,
      topicId: prev?.topicId ?? null,
      topicName: prev?.topicName ?? null,
      topicConfidence: prev?.topicConfidence ?? 0,
    };
  });

  let topics: TopicInfo[] = [];
  if (settings.enableTopic && analyzedDocs.length > 0) {
    const topicRes = runTopicModeling(analyzedDocs, {
      topicCount: settings.topicCount,
      mode: settings.processingMode,
    });
    analyzedDocs = topicRes.updatedDocs;
    topics = topicRes.topics;
  } else {
    analyzedDocs = analyzedDocs.map((d) => ({
      ...d,
      topicId: null,
      topicName: null,
      topicConfidence: 0,
    }));
  }

  const durationMs = Math.max(1, Math.round(performance.now() - startTime));
  const docBytes = analyzedDocs.length * (settings.processingMode === 'accurate' ? 4200 : 2100);
  const matrixBytes = settings.enableTopic
    ? analyzedDocs.length * (settings.processingMode === 'accurate' ? 220 * 8 * 2 : 120 * 8)
    : 0;
  const baseEngineBytes = settings.processingMode === 'accurate' ? 18 * 1024 * 1024 : 9 * 1024 * 1024;
  const estimatedRamMb = Number(((baseEngineBytes + docBytes + matrixBytes) / (1024 * 1024)).toFixed(1));

  return {
    documents: analyzedDocs,
    topics,
    metrics: {
      mode: settings.processingMode,
      totalProcessed: analyzedDocs.length,
      skippedUnchanged,
      duplicatesDetected,
      invalidDetected,
      durationMs,
      estimatedRamMb,
      lastRunAt: new Date().toISOString(),
      engineUsed: lightEngineLabel,
    },
  };
}

export interface PipelineProgress {
  stage: string;
  completed: number;
  total: number;
  percent: number;
}

async function postJsonOrThrow(url: string, body: unknown) {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await resp.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!resp.ok || !data?.ok) {
    const errMsg =
      (typeof data?.error === 'string' && data.error) ||
      `خطای سرور (${resp.status}) در ارتباط با موتور هوشمند ترنسفورمر فارسی`;
    throw new Error(errMsg);
  }
  return data;
}

export async function executeSmartOrLightPipeline(
  params: PipelineRunParams,
  onProgress?: (progress: PipelineProgress) => void
): Promise<{
  documents: AnalyzedDocument[];
  topics: TopicInfo[];
  metrics: ProcessingMetrics;
}> {
  if (params.settings.engineTier === 'smart') {
    const compactRows: RawInputRow[] = params.rawRows
      ? params.rawRows.map((r, idx) => ({
          id: r.id || `doc_${Date.now()}_${idx + 1}`,
          text: r.text,
          source: r.source,
          date: r.date,
        }))
      : (params.existingDocs || []).map((d) => ({
          id: d.id,
          text: d.originalText,
          source: d.source,
          date: d.date,
        }));

    const total = compactRows.length;
    const modelName =
      params.settings.smartModelId === 'parsbert_mlm'
        ? 'ParsBERT Base'
        : 'Persian Sentiment BERT';

    onProgress?.({
      stage: `آماده‌سازی و بارگذاری مدل ${modelName} روی CPU...`,
      completed: 0,
      total,
      percent: 6,
    });

    const startData = await postJsonOrThrow('/api/analyze/smart-session/start', {
      rows: compactRows,
      settings: params.settings,
      annotations: params.annotations,
    });

    const sessionId = String(startData.sessionId);
    const BATCH_SIZE = 8;
    let processed = 0;

    for (let i = 0; i < compactRows.length; i += BATCH_SIZE) {
      const chunk = compactRows.slice(i, i + BATCH_SIZE);
      onProgress?.({
        stage: `در حال تحلیل عصبی متون (${Math.min(i + chunk.length, total)} از ${total})...`,
        completed: processed,
        total,
        percent: total > 0 ? Math.min(88, 12 + Math.round((processed / total) * 76)) : 50,
      });

      await postJsonOrThrow('/api/analyze/smart-session/batch', {
        sessionId,
        rows: chunk,
        customAspects: params.customAspects,
        customLexicon: params.customLexicon,
      });
      processed += chunk.length;
    }

    onProgress?.({
      stage: 'خوشه‌بندی معنایی موضوعات و محاسبه ضرایب اطمینان...',
      completed: total,
      total,
      percent: 94,
    });

    const finishData = await postJsonOrThrow('/api/analyze/smart-session/finish', {
      sessionId,
    });

    onProgress?.({
      stage: 'تکمیل تحلیل هوشمند',
      completed: total,
      total,
      percent: 100,
    });

    return {
      documents: finishData.documents as AnalyzedDocument[],
      topics: finishData.topics as TopicInfo[],
      metrics: finishData.metrics as ProcessingMetrics,
    };
  }

  return runAnalysisPipeline(params);
}
