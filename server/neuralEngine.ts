import fs from 'fs';
import path from 'path';
import { env, pipeline } from '@huggingface/transformers';
import {
  AnalyzedDocument,
  AspectMention,
  CustomAspectDef,
  CustomLexiconEntry,
  EmotionDetection,
  EmotionType,
  EngineSettings,
  HumanAnnotation,
  ProcessingMetrics,
  RawInputRow,
  SentimentLabel,
  SmartModelId,
  TopicInfo,
} from '../src/types/farsiInsight';
import { DEFAULT_ASPECT_DEFINITIONS, extractAspectSentiments } from '../src/engines/aspect';
import { detectPersianEmotions } from '../src/engines/emotion';
import { preprocessPersianText } from '../src/engines/preprocessing';
import {
  analyzePersianSentiment,
  CONTRAST_CONJUNCTIONS_REGEX,
  splitPersianClauses,
  trainAdaptedSentimentModel,
} from '../src/engines/sentiment';
import { buildTopicsSummary, runTopicModeling } from '../src/engines/topicModeling';

const CACHE_DIR = path.resolve(process.cwd(), 'models_cache');
env.cacheDir = CACHE_DIR;

export const SMART_MODELS = {
  cinesense: {
    id: 'Aminvost/cinesense-persian-sentiment-onnx',
    label: 'Persian Sentiment BERT (CineSense INT8)',
    task: 'تحلیل قطبیت و جنبه‌های فارسی (رسمی و محاوره)',
    dtype: 'q8' as const,
    approxSizeMb: 156,
  },
  parsbert: {
    id: 'onnx-community/bert-base-parsbert-uncased-ONNX',
    label: 'ParsBERT Base Persian (HooshvareLab ONNX Q4)',
    task: 'مدل پایه فارسی ParsBERT (استنتاج متنی بدون نیاز به GPU)',
    dtype: 'q4' as const,
    approxSizeMb: 347,
  },
  emotionEmbedder: {
    id: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2',
    label: 'Multilingual Semantic Embedder (MiniLM-L12 INT8)',
    task: 'تشخیص معنایی ۸ هیجان و خوشه‌بندی موضوعات',
    dtype: 'q8' as const,
    approxSizeMb: 113,
  },
};

type ClassifierFn = (texts: string | string[], opts?: Record<string, unknown>) => Promise<unknown>;
type FillMaskFn = (text: string | string[], opts?: Record<string, unknown>) => Promise<unknown>;
type EmbedderFn = (texts: string[], opts?: Record<string, unknown>) => Promise<{ tolist: () => number[][] }>;

let cinesensePipe: ClassifierFn | null = null;
let parsbertPipe: FillMaskFn | null = null;
let embedderPipe: EmbedderFn | null = null;
let emotionProtoEmbeddings: number[][] | null = null;

let cinesensePromise: Promise<ClassifierFn> | null = null;
let parsbertPromise: Promise<FillMaskFn> | null = null;
let embedderPromise: Promise<EmbedderFn> | null = null;

const EMOTION_PROTOTYPES: Array<{ emotion: EmotionType; prompt: string }> = [
  { emotion: 'خشم', prompt: 'خیلی عصبانی و خشمگین هستم، اعصابم خرد شده، توهین و بی‌احترامی غیرقابل تحمل است' },
  { emotion: 'شادی', prompt: 'بسیار خوشحال، شاد، راضی و خرسند هستم و از کیفیت عالی لذت بردم' },
  { emotion: 'غم', prompt: 'بسیار غمگین، ناراحت، دلگیر و اندوهگین شدم و افسوس می‌خورم' },
  { emotion: 'ترس', prompt: 'می‌ترسم، وحشت‌زده و هراسان هستم و نگران خطرات امنیتی هستم' },
  { emotion: 'نفرت', prompt: 'حالم به هم خورد، متنفرم و انزجار دارم، کاملاً تقلبی و آشغال و چندش است' },
  { emotion: 'تعجب', prompt: 'خیلی تعجب کردم، شگفت‌زده و شوکه شدم و اصلاً فکرش را نمی‌کردم' },
  { emotion: 'نگرانی', prompt: 'نگران و مضطرب هستم، استرس و دلشوره دارم و بلاتکلیف مانده‌ام' },
  { emotion: 'ناامیدی', prompt: 'کاملاً ناامید، مأیوس و پشیمان شدم، انتظار نداشتم این‌قدر بد و بی‌فایده باشد' },
];

const PARSBERT_POS_TOKENS = new Set([
  'عالی', 'خوب', 'مثبت', 'جذاب', 'زیبا', 'مناسب', 'فوقالعاده', 'فوق‌العاده',
  'بینظیر', 'بی‌نظیر', 'شگفتانگیز', 'شگفت‌انگیز', 'دلچسب', 'مفید', 'ارزشمند',
  'درست', 'صحیح', 'رضایتبخش', 'حرفه‌ای', 'محترمانه', 'سریع', 'عادلانه',
  'باورنکردنی', 'دیدنی', 'خوشایند', 'خوشحال', 'راضی', 'کارآمد', 'عالیه',
]);

const PARSBERT_NEG_TOKENS = new Set([
  'بد', 'افتضاح', 'ضعیف', 'منفی', 'سخت', 'وحشتناک', 'تلخ', 'فاجعه', 'زشت',
  'ناامیدکننده', 'ناراحتکننده', 'ناراحت‌کننده', 'ناعادلانه', 'دردناک', 'خراب',
  'گران', 'اشتباه', 'غلط', 'مضر', 'بیفایده', 'بی‌فایده', 'عصبانی', 'ناراحت',
  'ناامید', 'توهین', 'عجیب', 'خسته‌کننده', 'کلافه‌کننده', 'بی‌کیفیت', 'داغون',
]);

function inspectDirFiles(dir: string): { hasOnnxWeights: boolean; totalBytes: number } {
  let hasOnnxWeights = false;
  let totalBytes = 0;
  try {
    if (!fs.existsSync(dir)) return { hasOnnxWeights: false, totalBytes: 0 };
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        const sub = inspectDirFiles(full);
        if (sub.hasOnnxWeights) hasOnnxWeights = true;
        totalBytes += sub.totalBytes;
      } else if (ent.isFile()) {
        const st = fs.statSync(full);
        totalBytes += st.size;
        if (ent.name.endsWith('.onnx') && st.size > 1_000_000) {
          hasOnnxWeights = true;
        }
      }
    }
  } catch {
    return { hasOnnxWeights: false, totalBytes: 0 };
  }
  return { hasOnnxWeights, totalBytes };
}

function getModelCacheStats(modelId: string): { cachedOnDisk: boolean; diskSizeMb: number } {
  const dir = path.join(CACHE_DIR, ...modelId.split('/'));
  const { hasOnnxWeights, totalBytes } = inspectDirFiles(dir);
  return {
    cachedOnDisk: hasOnnxWeights,
    diskSizeMb: Number((totalBytes / (1024 * 1024)).toFixed(1)),
  };
}

export function getModelsStatus() {
  const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));
  const cinesenseStats = getModelCacheStats(SMART_MODELS.cinesense.id);
  const parsbertStats = getModelCacheStats(SMART_MODELS.parsbert.id);
  const embedderStats = getModelCacheStats(SMART_MODELS.emotionEmbedder.id);
  const totalCacheMb = Number(
    (cinesenseStats.diskSizeMb + parsbertStats.diskSizeMb + embedderStats.diskSizeMb).toFixed(1)
  );

  return {
    offlineReady:
      (cinesenseStats.cachedOnDisk || parsbertStats.cachedOnDisk) &&
      embedderStats.cachedOnDisk,
    allCached:
      cinesenseStats.cachedOnDisk &&
      parsbertStats.cachedOnDisk &&
      embedderStats.cachedOnDisk,
    serverRamMb: rssMb,
    totalCacheMb,
    cacheDir: 'models_cache/',
    models: [
      {
        key: 'cinesense',
        id: SMART_MODELS.cinesense.id,
        label: SMART_MODELS.cinesense.label,
        task: SMART_MODELS.cinesense.task,
        dtype: SMART_MODELS.cinesense.dtype,
        approxSizeMb: SMART_MODELS.cinesense.approxSizeMb,
        cachedOnDisk: cinesenseStats.cachedOnDisk,
        diskSizeMb: cinesenseStats.diskSizeMb,
        loadedInMemory: Boolean(cinesensePipe),
      },
      {
        key: 'parsbert',
        id: SMART_MODELS.parsbert.id,
        label: SMART_MODELS.parsbert.label,
        task: SMART_MODELS.parsbert.task,
        dtype: SMART_MODELS.parsbert.dtype,
        approxSizeMb: SMART_MODELS.parsbert.approxSizeMb,
        cachedOnDisk: parsbertStats.cachedOnDisk,
        diskSizeMb: parsbertStats.diskSizeMb,
        loadedInMemory: Boolean(parsbertPipe),
      },
      {
        key: 'emotionEmbedder',
        id: SMART_MODELS.emotionEmbedder.id,
        label: SMART_MODELS.emotionEmbedder.label,
        task: SMART_MODELS.emotionEmbedder.task,
        dtype: SMART_MODELS.emotionEmbedder.dtype,
        approxSizeMb: SMART_MODELS.emotionEmbedder.approxSizeMb,
        cachedOnDisk: embedderStats.cachedOnDisk,
        diskSizeMb: embedderStats.diskSizeMb,
        loadedInMemory: Boolean(embedderPipe),
      },
    ],
  };
}

export function clearModelsCache(): { ok: boolean } {
  cinesensePipe = null;
  parsbertPipe = null;
  embedderPipe = null;
  emotionProtoEmbeddings = null;
  cinesensePromise = null;
  parsbertPromise = null;
  embedderPromise = null;
  try {
    if (fs.existsSync(CACHE_DIR)) {
      fs.rmSync(CACHE_DIR, { recursive: true, force: true });
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

async function loadPipelineOfflineFirst<T>(
  task: 'text-classification' | 'fill-mask' | 'feature-extraction',
  modelId: string,
  dtype: 'q8' | 'q4'
): Promise<T> {
  const cached = getModelCacheStats(modelId).cachedOnDisk;
  if (cached) {
    try {
      return (await pipeline(task, modelId, {
        dtype,
        local_files_only: true,
      })) as unknown as T;
    } catch {
      // Fallback to remote download if partial local cache fails
    }
  }
  return (await pipeline(task, modelId, {
    dtype,
    local_files_only: false,
  })) as unknown as T;
}

async function getCinesensePipeline(): Promise<ClassifierFn> {
  if (cinesensePipe) return cinesensePipe;
  if (!cinesensePromise) {
    cinesensePromise = loadPipelineOfflineFirst<ClassifierFn>(
      'text-classification',
      SMART_MODELS.cinesense.id,
      SMART_MODELS.cinesense.dtype
    )
      .then((p) => {
        cinesensePipe = p;
        return p;
      })
      .finally(() => {
        cinesensePromise = null;
      });
  }
  return cinesensePromise;
}

async function getParsbertPipeline(): Promise<FillMaskFn> {
  if (parsbertPipe) return parsbertPipe;
  if (!parsbertPromise) {
    parsbertPromise = loadPipelineOfflineFirst<FillMaskFn>(
      'fill-mask',
      SMART_MODELS.parsbert.id,
      SMART_MODELS.parsbert.dtype
    )
      .then((p) => {
        parsbertPipe = p;
        return p;
      })
      .finally(() => {
        parsbertPromise = null;
      });
  }
  return parsbertPromise;
}

async function getEmbedderPipeline(): Promise<EmbedderFn> {
  if (embedderPipe && emotionProtoEmbeddings) return embedderPipe;
  if (!embedderPromise) {
    embedderPromise = loadPipelineOfflineFirst<EmbedderFn>(
      'feature-extraction',
      SMART_MODELS.emotionEmbedder.id,
      SMART_MODELS.emotionEmbedder.dtype
    )
      .then(async (p) => {
        embedderPipe = p;
        if (!emotionProtoEmbeddings) {
          const out = await p(
            EMOTION_PROTOTYPES.map((proto) => proto.prompt),
            { pooling: 'mean', normalize: true }
          );
          emotionProtoEmbeddings = out.tolist();
        }
        return p;
      })
      .finally(() => {
        embedderPromise = null;
      });
  }
  return embedderPromise;
}

export async function warmupSmartModels(
  smartModelId: SmartModelId | 'all' = 'cinesense_persian_bert'
) {
  await getEmbedderPipeline();
  if (smartModelId === 'all') {
    await getCinesensePipeline();
    await getParsbertPipeline();
  } else if (smartModelId === 'parsbert_mlm') {
    await getParsbertPipeline();
  } else {
    await getCinesensePipeline();
  }
  return getModelsStatus();
}

function scoreParsbertTopTokens(
  preds: Array<{ token_str: string; score: number }>
): { pos: number; neg: number } {
  let pos = 0.04;
  let neg = 0.04;
  for (const p of preds) {
    const tok = (p.token_str || '').trim().replace(/^##/, '');
    if (PARSBERT_POS_TOKENS.has(tok)) pos += p.score;
    if (PARSBERT_NEG_TOKENS.has(tok)) neg += p.score;
  }
  const sum = pos + neg;
  return { pos: pos / sum, neg: neg / sum };
}

async function classifyUniqueTextsBatched(
  texts: string[],
  smartModelId: SmartModelId
): Promise<Map<string, { pos: number; neg: number }>> {
  const unique = Array.from(new Set(texts.map((t) => t.trim()).filter(Boolean)));
  const result = new Map<string, { pos: number; neg: number }>();
  if (unique.length === 0) return result;

  if (smartModelId === 'parsbert_mlm') {
    const fm = await getParsbertPipeline();
    const CHUNK = 10;
    for (let i = 0; i < unique.length; i += CHUNK) {
      const slice = unique.slice(i, i + CHUNK);
      const prompts = slice.map((t) => `«${t.slice(0, 180)}» ، واقعا [MASK] بود .`);
      const rawOut = await fm(prompts.length === 1 ? prompts[0] : prompts, { top_k: 12 });
      const perItem =
        prompts.length === 1
          ? [rawOut as Array<{ token_str: string; score: number }>]
          : (rawOut as Array<Array<{ token_str: string; score: number }>>);
      slice.forEach((origText, idx) => {
        result.set(origText, scoreParsbertTopTokens(perItem[idx] || []));
      });
    }
    return result;
  }

  const clf = await getCinesensePipeline();
  const CHUNK = 16;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    const truncated = slice.map((t) => t.slice(0, 320));
    const rawOut = await clf(truncated.length === 1 ? truncated[0] : truncated, { top_k: null });
    const perItem =
      truncated.length === 1
        ? [rawOut as Array<{ label: string; score: number }>]
        : (rawOut as Array<Array<{ label: string; score: number }>>);

    slice.forEach((origText, idx) => {
      const res = perItem[idx] || [];
      const posObj = res.find((r) => r.label.toLowerCase() === 'positive');
      const negObj = res.find((r) => r.label.toLowerCase() === 'negative');
      result.set(origText, {
        pos: posObj?.score ?? 0.5,
        neg: negObj?.score ?? 0.5,
      });
    });
  }
  return result;
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

interface BatchPreppedDoc {
  inp: { id: string; text: string; source: string; date: string };
  prep: ReturnType<typeof preprocessPersianText>;
  isDuplicate: boolean;
  duplicateOfId?: string;
}

async function analyzeBatchCore(params: {
  docMeta: BatchPreppedDoc[];
  settings: EngineSettings;
  customAspects: CustomAspectDef[];
  customLexicon: CustomLexiconEntry[];
  adaptedModel: ReturnType<typeof trainAdaptedSentimentModel>;
}): Promise<{
  analyzedDocs: AnalyzedDocument[];
  validEmbeddingsByDocId: Map<string, number[]>;
}> {
  const { docMeta, settings, customAspects, customLexicon, adaptedModel } = params;
  const smartModelId: SmartModelId = settings.smartModelId || 'cinesense_persian_bert';

  const validMeta = docMeta.filter((m) => !m.prep.isEmptyOrInvalid && !m.isDuplicate);
  const validTexts = validMeta.map((m) => m.prep.normalizedText);

  const validEmbeddingsByDocId = new Map<string, number[]>();
  if ((settings.enableEmotion || settings.enableTopic) && validMeta.length > 0) {
    const emb = await getEmbedderPipeline();
    const out = await emb(
      validTexts.map((t) => t.slice(0, 320)),
      { pooling: 'mean', normalize: true }
    );
    const list = out.tolist();
    validMeta.forEach((m, idx) => {
      if (list[idx]) validEmbeddingsByDocId.set(m.inp.id, list[idx]);
    });
  }

  const textsToScore: string[] = [];
  const docClausesMap = new Map<string, string[]>();

  for (const m of validMeta) {
    if (settings.enableSentiment) {
      textsToScore.push(m.prep.normalizedText);
    }
    const clauses = splitPersianClauses(m.prep.normalizedText);
    docClausesMap.set(m.inp.id, clauses);

    const hasContrast = CONTRAST_CONJUNCTIONS_REGEX.test(m.prep.normalizedText);
    if (settings.enableSentiment && clauses.length >= 2 && hasContrast) {
      for (const cl of clauses.slice(0, 4)) textsToScore.push(cl);
    }
    if (settings.enableAspect) {
      for (const cl of clauses) {
        if (customAspects.some((def) => def.keywords.some((kw) => cl.includes(kw)))) {
          textsToScore.push(cl);
        }
      }
    }
  }

  const nnScoreMap =
    textsToScore.length > 0
      ? await classifyUniqueTextsBatched(textsToScore, smartModelId)
      : new Map<string, { pos: number; neg: number }>();

  const engineLabel =
    smartModelId === 'parsbert_mlm'
      ? 'ParsBERT ONNX + MiniLM Semantic'
      : 'Persian BERT (CineSense INT8) + MiniLM Semantic';

  const analyzedDocs: AnalyzedDocument[] = docMeta.map(({ inp, prep, isDuplicate, duplicateOfId }) => {
    const lingSentiment = analyzePersianSentiment(prep, {
      modelType: settings.sentimentModel,
      customLexicon,
      adaptedModel,
    });

    if (prep.isEmptyOrInvalid) {
      return {
        id: inp.id,
        originalText: prep.originalText,
        normalizedText: prep.normalizedText,
        contentHash: prep.contentHash,
        source: inp.source,
        date: inp.date,
        isDuplicate,
        duplicateOfId,
        isInvalid: true,
        invalidReason: prep.invalidReason,
        preprocessing: {
          emojis: prep.emojis,
          exclamationCount: prep.exclamationCount,
          questionCount: prep.questionCount,
          elongatedWords: prep.elongatedWords,
        },
        sentiment: { ...lingSentiment, engineUsed: engineLabel },
        emotions: [],
        aspects: [],
        topicId: null,
        topicName: null,
        topicConfidence: 0,
      };
    }

    let sentiment = { ...lingSentiment, engineUsed: engineLabel };
    if (settings.enableSentiment && !isDuplicate) {
      const clauses = docClausesMap.get(inp.id) || splitPersianClauses(prep.normalizedText);
      const hasContrast = CONTRAST_CONJUNCTIONS_REGEX.test(prep.normalizedText);
      const rawNnDoc = nnScoreMap.get(prep.normalizedText.trim()) || { pos: 0.5, neg: 0.5 };

      let nnDoc = rawNnDoc;
      if (smartModelId === 'parsbert_mlm') {
        const lingPosRaw = lingSentiment.classScores.مثبت + 0.45 * lingSentiment.classScores.ترکیبی;
        const lingNegRaw = lingSentiment.classScores.منفی + 0.45 * lingSentiment.classScores.ترکیبی;
        const lingSum = lingPosRaw + lingNegRaw || 1;
        const nnMargin = Math.abs(rawNnDoc.pos - rawNnDoc.neg);
        const nnWeight = Math.min(0.68, Math.max(0.25, nnMargin * 1.35));
        const fusedPos = nnWeight * rawNnDoc.pos + (1 - nnWeight) * (lingPosRaw / lingSum);
        const fusedNeg = nnWeight * rawNnDoc.neg + (1 - nnWeight) * (lingNegRaw / lingSum);
        const fusedSum = fusedPos + fusedNeg || 1;
        nnDoc = { pos: fusedPos / fusedSum, neg: fusedNeg / fusedSum };
      }

      let finalLabel: SentimentLabel = lingSentiment.label;
      let finalPos = nnDoc.pos;
      let finalNeg = nnDoc.neg;
      let finalMix = 0.04;
      let finalNeu = 0.06;
      let computedConfidence = Math.max(nnDoc.pos, nnDoc.neg);

      const noLexiconHits =
        (lingSentiment.matchedPositive?.length ?? 0) === 0 &&
        (lingSentiment.matchedNegative?.length ?? 0) === 0;

      if (
        lingSentiment.label === 'خنثی' &&
        lingSentiment.classScores.خنثی >= 0.5 &&
        prep.emojis.length === 0 &&
        (noLexiconHits || lingSentiment.classScores.خنثی >= 0.65)
      ) {
        finalLabel = 'خنثی';
        finalNeu = Math.max(0.76, lingSentiment.classScores.خنثی);
        finalPos = 0.11;
        finalNeg = 0.09;
        computedConfidence = Number(Math.max(0.78, lingSentiment.confidence).toFixed(2));
      } else if (clauses.length >= 2 && hasContrast) {
        const clauseResults = clauses.slice(0, 4).map((cl) => {
          const rawCl = nnScoreMap.get(cl.trim()) || { pos: 0.5, neg: 0.5 };
          if (smartModelId !== 'parsbert_mlm') return rawCl;
          const clPrep = preprocessPersianText(cl, {
            normalizeDigitsToLatin: settings.normalizeDigitsToLatin,
          });
          const clLing = analyzePersianSentiment(clPrep, {
            modelType: settings.sentimentModel,
            customLexicon,
            adaptedModel,
          });
          const lPos = clLing.classScores.مثبت;
          const lNeg = clLing.classScores.منفی;
          const lSum = lPos + lNeg || 1;
          const clMargin = Math.abs(rawCl.pos - rawCl.neg);
          const w = Math.min(0.65, Math.max(0.25, clMargin * 1.3));
          const p = w * rawCl.pos + (1 - w) * (lPos / lSum);
          const n = w * rawCl.neg + (1 - w) * (lNeg / lSum);
          const s = p + n || 1;
          return { pos: p / s, neg: n / s };
        });

        const hasPosClause = clauseResults.some((c) => c.pos >= 0.58);
        const hasNegClause = clauseResults.some((c) => c.neg >= 0.58);

        if (hasPosClause && hasNegClause) {
          finalLabel = 'ترکیبی';
          finalMix = 0.82;
          finalPos = Math.max(...clauseResults.map((c) => c.pos)) * 0.45;
          finalNeg = Math.max(...clauseResults.map((c) => c.neg)) * 0.45;
          finalNeu = 0.04;
          computedConfidence = Math.min(
            0.94,
            (Math.max(...clauseResults.map((c) => c.pos)) + Math.max(...clauseResults.map((c) => c.neg))) / 2
          );
        } else {
          finalLabel = nnDoc.pos >= nnDoc.neg ? 'مثبت' : 'منفی';
        }
      } else {
        finalLabel = nnDoc.pos >= nnDoc.neg ? 'مثبت' : 'منفی';
      }

      const sum = finalPos + finalNeg + finalNeu + finalMix || 1;
      const classScores: Record<SentimentLabel, number> = {
        مثبت: Number((finalPos / sum).toFixed(3)),
        منفی: Number((finalNeg / sum).toFixed(3)),
        خنثی: Number((finalNeu / sum).toFixed(3)),
        ترکیبی: Number((finalMix / sum).toFixed(3)),
      };

      const confidence = Number(Math.min(0.98, Math.max(0.45, computedConfidence)).toFixed(2));
      const disagreement = finalLabel !== lingSentiment.label;

      sentiment = {
        label: finalLabel,
        confidence,
        classScores,
        explanation: `تحلیل شبکه عصبی (${smartModelId === 'parsbert_mlm' ? 'ParsBERT' : 'Persian BERT'}) با اطمینان ${Math.round(confidence * 100)}٪ · ${lingSentiment.explanation}`,
        secondaryModelLabel: lingSentiment.label,
        modelDisagreement: disagreement,
        isLowConfidence: confidence < 0.64 || disagreement,
        engineUsed: engineLabel,
        matchedPositive: lingSentiment.matchedPositive,
        matchedNegative: lingSentiment.matchedNegative,
      };
    }

    let emotions: EmotionDetection[] = [];
    if (settings.enableEmotion && !isDuplicate) {
      const lexEmotions = detectPersianEmotions(prep);
      const merged = new Map<EmotionType, EmotionDetection>(
        lexEmotions.map((e) => [e.emotion, { ...e }])
      );

      const vec = validEmbeddingsByDocId.get(inp.id);
      if (vec && emotionProtoEmbeddings) {
        const sims = EMOTION_PROTOTYPES.map((proto, pi) => ({
          emotion: proto.emotion,
          sim: dot(vec, emotionProtoEmbeddings![pi]),
        })).sort((a, b) => b.sim - a.sim);

        for (const top of sims.slice(0, 2)) {
          if (top.sim >= 0.41) {
            const existing = merged.get(top.emotion);
            const neuralScore = Number(Math.min(0.96, 0.45 + top.sim * 0.7).toFixed(2));
            if (existing) {
              existing.score = Math.max(existing.score, neuralScore);
              existing.matchedTerms = [...new Set([...existing.matchedTerms, 'تطابق معنایی ترنسفورمر'])];
            } else {
              merged.set(top.emotion, {
                emotion: top.emotion,
                score: neuralScore,
                matchedTerms: ['تشخیص معنایی ترنسفورمر'],
                clauseText: prep.normalizedText.slice(0, 90),
              });
            }
          }
        }
      }
      emotions = Array.from(merged.values()).sort((a, b) => b.score - a.score);
    }

    const aspects: AspectMention[] = [];
    if (settings.enableAspect && !isDuplicate) {
      const clauses = docClausesMap.get(inp.id) || splitPersianClauses(prep.normalizedText);
      for (const clause of clauses) {
        const clauseNn = nnScoreMap.get(clause.trim());
        for (const def of customAspects) {
          const matchedKeyword = def.keywords.find((kw) => clause.includes(kw));
          if (!matchedKeyword) continue;

          const scorePair = clauseNn || { pos: 0.5, neg: 0.5 };
          const aspSentiment: SentimentLabel =
            scorePair.pos >= 0.58 ? 'مثبت' : scorePair.neg >= 0.58 ? 'منفی' : 'خنثی';
          const conf = Number(Math.max(scorePair.pos, scorePair.neg).toFixed(2));

          const existing = aspects.find((a) => a.aspect === def.name);
          if (existing) {
            if (existing.sentiment !== aspSentiment) {
              existing.sentiment = 'ترکیبی';
              existing.snippet = `${existing.snippet} / ${clause}`;
            }
            continue;
          }
          aspects.push({
            aspect: def.name,
            group: def.group,
            sentiment: aspSentiment,
            confidence: conf,
            snippet: clause,
            matchedKeyword,
          });
        }
      }
    }

    return {
      id: inp.id,
      originalText: prep.originalText,
      normalizedText: prep.normalizedText,
      contentHash: prep.contentHash,
      source: inp.source,
      date: inp.date,
      isDuplicate,
      duplicateOfId,
      isInvalid: false,
      preprocessing: {
        emojis: prep.emojis,
        exclamationCount: prep.exclamationCount,
        questionCount: prep.questionCount,
        elongatedWords: prep.elongatedWords,
      },
      sentiment,
      emotions,
      aspects,
      topicId: null,
      topicName: null,
      topicConfidence: 0,
    };
  });

  return { analyzedDocs, validEmbeddingsByDocId };
}

function assignSemanticTopics(
  allDocs: AnalyzedDocument[],
  embeddingsByDocId: Map<string, number[]>,
  settings: EngineSettings
): { documents: AnalyzedDocument[]; topics: TopicInfo[] } {
  const byId = new Map(allDocs.map((d) => [d.id, d]));
  for (const d of allDocs) {
    if (d.isDuplicate && d.duplicateOfId) {
      const orig = byId.get(d.duplicateOfId);
      if (orig) {
        d.sentiment = orig.sentiment;
        d.emotions = orig.emotions;
        d.aspects = orig.aspects;
      }
    }
  }

  if (!settings.enableTopic || allDocs.length === 0) {
    return { documents: allDocs, topics: [] };
  }

  const validEmbeddedDocs = allDocs.filter(
    (d) => !d.isInvalid && !d.isDuplicate && embeddingsByDocId.has(d.id)
  );
  const docEmbeddings = validEmbeddedDocs.map((d) => embeddingsByDocId.get(d.id)!);

  if (docEmbeddings.length < 2) {
    const topicRes = runTopicModeling(allDocs, {
      topicCount: settings.topicCount,
      mode: 'accurate',
    });
    return { documents: topicRes.updatedDocs, topics: topicRes.topics };
  }

  const k =
    settings.topicCount === 'auto'
      ? Math.min(6, Math.max(2, Math.round(Math.sqrt(docEmbeddings.length / 2))))
      : Math.max(1, Math.min(settings.topicCount, docEmbeddings.length));

  const centroids: number[][] = [docEmbeddings[0].slice()];
  for (let c = 1; c < k; c++) {
    let bestIdx = c % docEmbeddings.length;
    let lowestSim = Infinity;
    for (let i = 0; i < docEmbeddings.length; i++) {
      const maxSim = Math.max(...centroids.map((cent) => dot(docEmbeddings[i], cent)));
      if (maxSim < lowestSim) {
        lowestSim = maxSim;
        bestIdx = i;
      }
    }
    centroids.push(docEmbeddings[bestIdx].slice());
  }

  const assignments = new Array<number>(docEmbeddings.length).fill(0);
  const confs = new Array<number>(docEmbeddings.length).fill(0.7);
  for (let iter = 0; iter < 12; iter++) {
    for (let i = 0; i < docEmbeddings.length; i++) {
      let bestC = 0;
      let bestS = -Infinity;
      for (let c = 0; c < k; c++) {
        const s = dot(docEmbeddings[i], centroids[c]);
        if (s > bestS) {
          bestS = s;
          bestC = c;
        }
      }
      assignments[i] = bestC;
      confs[i] = Math.max(0.35, Math.min(0.97, bestS));
    }
    for (let c = 0; c < k; c++) centroids[c].fill(0);
    for (let i = 0; i < docEmbeddings.length; i++) {
      const c = assignments[i];
      for (let j = 0; j < centroids[c].length; j++) centroids[c][j] += docEmbeddings[i][j];
    }
    for (let c = 0; c < k; c++) {
      const norm = Math.sqrt(centroids[c].reduce((s, v) => s + v * v, 0)) || 1;
      for (let j = 0; j < centroids[c].length; j++) centroids[c][j] /= norm;
    }
  }

  const clusterTokens = Array.from({ length: k }, () => new Map<string, number>());
  const tfidfTopicRef = runTopicModeling(allDocs, { topicCount: k, mode: 'accurate' });
  const stopWords = new Set([
    'از', 'به', 'در', 'با', 'برای', 'که', 'این', 'آن', 'را', 'و', 'هم', 'اما', 'ولی',
    'است', 'بود', 'شد', 'خیلی', 'واقعا', 'واقعاً', 'همه',
  ]);

  validEmbeddedDocs.forEach((doc, i) => {
    const c = assignments[i];
    const words = doc.normalizedText
      .replace(/[!؟?.,،؛:()«»]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !stopWords.has(w));
    for (const w of words) {
      clusterTokens[c].set(w, (clusterTokens[c].get(w) ?? 0) + 1);
    }
  });

  const topicMeta = new Map<string, { name: string; keywords: string[] }>();
  for (let c = 0; c < k; c++) {
    const ranked = Array.from(clusterTokens[c].entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([term]) => term);
    const fallbackKw = tfidfTopicRef.topics[c]?.keywords || [];
    const keywords = ranked.length >= 2 ? ranked : fallbackKw;
    const id = `topic_${c + 1}`;
    topicMeta.set(id, {
      name: keywords.slice(0, 2).join(' و ') || `موضوع معنایی ${c + 1}`,
      keywords,
    });
  }

  validEmbeddedDocs.forEach((doc, i) => {
    const id = `topic_${assignments[i] + 1}`;
    doc.topicId = id;
    doc.topicName = topicMeta.get(id)?.name ?? id;
    doc.topicConfidence = Number(confs[i].toFixed(2));
  });

  for (const d of allDocs) {
    if (d.isDuplicate && d.duplicateOfId) {
      const orig = byId.get(d.duplicateOfId);
      if (orig) {
        d.topicId = orig.topicId;
        d.topicName = orig.topicName;
        d.topicConfidence = orig.topicConfidence;
      }
    }
  }

  const topics = buildTopicsSummary(allDocs, topicMeta);
  return { documents: allDocs, topics };
}

interface SmartSessionState {
  id: string;
  createdAt: number;
  startedPerf: number;
  settings: EngineSettings;
  seenHashes: Map<string, string>;
  adaptedModel: ReturnType<typeof trainAdaptedSentimentModel>;
  analyzedDocs: AnalyzedDocument[];
  embeddingsByDocId: Map<string, number[]>;
  duplicatesDetected: number;
  invalidDetected: number;
}

const activeSessions = new Map<string, SmartSessionState>();

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [id, s] of activeSessions.entries()) {
    if (now - s.createdAt > 20 * 60 * 1000) {
      activeSessions.delete(id);
    }
  }
}

export async function startSmartSession(params: {
  rows?: RawInputRow[];
  settings?: Partial<EngineSettings>;
  annotations?: Record<string, HumanAnnotation>;
}) {
  pruneExpiredSessions();
  const settings: EngineSettings = {
    engineTier: 'smart',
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
    ...(params.settings || {}),
  };

  const smartModelId: SmartModelId = settings.smartModelId || 'cinesense_persian_bert';
  const modelsStatus = await warmupSmartModels(smartModelId);

  const prepsForTrain = (params.rows || []).map((r, idx) => {
    const id = r.id || `doc_${Date.now()}_${idx + 1}`;
    const prep = preprocessPersianText(r.text, {
      normalizeDigitsToLatin: settings.normalizeDigitsToLatin,
    });
    return { id, tokens: prep.tokens };
  });

  const adaptedModel = trainAdaptedSentimentModel(prepsForTrain, params.annotations || {});
  const sessionId = `ss_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  activeSessions.set(sessionId, {
    id: sessionId,
    createdAt: Date.now(),
    startedPerf: performance.now(),
    settings,
    seenHashes: new Map(),
    adaptedModel,
    analyzedDocs: [],
    embeddingsByDocId: new Map(),
    duplicatesDetected: 0,
    invalidDetected: 0,
  });

  return { sessionId, modelsStatus };
}

export async function processSmartSessionBatch(params: {
  sessionId: string;
  rows: RawInputRow[];
  customAspects?: CustomAspectDef[];
  customLexicon?: CustomLexiconEntry[];
}): Promise<{ documents: AnalyzedDocument[]; processedTotal: number }> {
  const session = activeSessions.get(params.sessionId);
  if (!session) {
    throw new Error('نشست پردازش هوشمند منقضی یا یافت نشد. لطفاً دوباره تلاش کنید.');
  }

  const docMeta: BatchPreppedDoc[] = (params.rows || []).map((r, idx) => {
    const inp = {
      id: r.id || `doc_${Date.now()}_${session.analyzedDocs.length + idx + 1}`,
      text: r.text,
      source: r.source?.trim() || 'ورود مستقیم',
      date: r.date?.trim() || 'نامشخص',
    };
    const prep = preprocessPersianText(inp.text, {
      normalizeDigitsToLatin: session.settings.normalizeDigitsToLatin,
    });
    if (prep.isEmptyOrInvalid) session.invalidDetected++;

    let isDuplicate = false;
    let duplicateOfId: string | undefined;
    if (!prep.isEmptyOrInvalid && session.settings.deduplicateTexts) {
      const firstId = session.seenHashes.get(prep.contentHash);
      if (firstId) {
        isDuplicate = true;
        duplicateOfId = firstId;
        session.duplicatesDetected++;
      } else {
        session.seenHashes.set(prep.contentHash, inp.id);
      }
    }
    return { inp, prep, isDuplicate, duplicateOfId };
  });

  const { analyzedDocs, validEmbeddingsByDocId } = await analyzeBatchCore({
    docMeta,
    settings: session.settings,
    customAspects: params.customAspects || DEFAULT_ASPECT_DEFINITIONS,
    customLexicon: params.customLexicon || [],
    adaptedModel: session.adaptedModel,
  });

  session.analyzedDocs.push(...analyzedDocs);
  for (const [docId, vec] of validEmbeddingsByDocId.entries()) {
    session.embeddingsByDocId.set(docId, vec);
  }

  return {
    documents: analyzedDocs,
    processedTotal: session.analyzedDocs.length,
  };
}

export async function finishSmartSession(sessionId: string): Promise<{
  documents: AnalyzedDocument[];
  topics: TopicInfo[];
  metrics: ProcessingMetrics;
}> {
  const session = activeSessions.get(sessionId);
  if (!session) {
    throw new Error('نشست پردازش هوشمند برای نهایی‌سازی یافت نشد.');
  }
  activeSessions.delete(sessionId);

  const { documents, topics } = assignSemanticTopics(
    session.analyzedDocs,
    session.embeddingsByDocId,
    session.settings
  );

  const durationMs = Math.max(1, Math.round(performance.now() - session.startedPerf));
  const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));
  const smartModelId: SmartModelId = session.settings.smartModelId || 'cinesense_persian_bert';
  const engineLabel =
    smartModelId === 'parsbert_mlm'
      ? 'ParsBERT ONNX + MiniLM Semantic'
      : 'Persian BERT (CineSense INT8) + MiniLM Semantic';

  return {
    documents,
    topics,
    metrics: {
      mode: session.settings.processingMode,
      totalProcessed: documents.length,
      skippedUnchanged: 0,
      duplicatesDetected: session.duplicatesDetected,
      invalidDetected: session.invalidDetected,
      durationMs,
      estimatedRamMb: rssMb,
      lastRunAt: new Date().toISOString(),
      engineUsed: engineLabel,
    },
  };
}

export async function analyzeSingleTextCompare(params: {
  text: string;
  smartModelId?: SmartModelId;
  customAspects?: CustomAspectDef[];
  customLexicon?: CustomLexiconEntry[];
}) {
  const {
    text,
    smartModelId = 'cinesense_persian_bert',
    customAspects = DEFAULT_ASPECT_DEFINITIONS,
    customLexicon = [],
  } = params;

  const prep = preprocessPersianText(text, { normalizeDigitsToLatin: true });
  const tLightStart = performance.now();
  const lightSentiment = analyzePersianSentiment(prep, {
    modelType: 'general_persian',
    customLexicon,
  });
  const lightEmotions = !prep.isEmptyOrInvalid ? detectPersianEmotions(prep) : [];
  const lightAspects = !prep.isEmptyOrInvalid
    ? extractAspectSentiments(prep, customAspects, customLexicon)
    : [];
  const lightDurationMs = Math.max(1, Math.round(performance.now() - tLightStart));

  const tSmartStart = performance.now();
  const settings: EngineSettings = {
    engineTier: 'smart',
    smartModelId,
    processingMode: 'accurate',
    sentimentModel: 'general_persian',
    enableSentiment: true,
    enableEmotion: true,
    enableAspect: true,
    enableTopic: false,
    topicCount: 'auto',
    normalizeDigitsToLatin: true,
    deduplicateTexts: false,
    maskPiiInReports: true,
  };

  const docMeta: BatchPreppedDoc[] = [
    {
      inp: { id: 'sandbox_1', text, source: 'آزمایشگر زنده', date: 'امروز' },
      prep,
      isDuplicate: false,
    },
  ];
  const adaptedModel = trainAdaptedSentimentModel([{ id: 'sandbox_1', tokens: prep.tokens }], {});
  const { analyzedDocs } = await analyzeBatchCore({
    docMeta,
    settings,
    customAspects,
    customLexicon,
    adaptedModel,
  });
  const smartDurationMs = Math.max(1, Math.round(performance.now() - tSmartStart));

  return {
    light: {
      sentiment: { ...lightSentiment, engineUsed: 'موتور سبک فارسی (قواعد نحوی و واژه‌نامه)' },
      emotions: lightEmotions,
      aspects: lightAspects,
      durationMs: lightDurationMs,
      normalizedText: prep.normalizedText,
      preprocessing: {
        emojis: prep.emojis,
        exclamationCount: prep.exclamationCount,
        questionCount: prep.questionCount,
        elongatedWords: prep.elongatedWords,
      },
    },
    smart: {
      ...analyzedDocs[0],
      durationMs: smartDurationMs,
    },
  };
}

export async function runSmartNeuralAnalysis(params: {
  rawRows?: RawInputRow[];
  existingDocs?: AnalyzedDocument[];
  settings: EngineSettings;
  customAspects: CustomAspectDef[];
  customLexicon: CustomLexiconEntry[];
  annotations: Record<string, HumanAnnotation>;
}): Promise<{
  documents: AnalyzedDocument[];
  topics: TopicInfo[];
  metrics: ProcessingMetrics;
}> {
  const startTime = performance.now();
  const {
    rawRows,
    existingDocs = [],
    settings,
    customAspects = DEFAULT_ASPECT_DEFINITIONS,
    customLexicon = [],
    annotations = {},
  } = params;

  const inputs = rawRows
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

  const seenHashes = new Map<string, string>();
  let duplicatesDetected = 0;
  let invalidDetected = 0;

  const docMeta: BatchPreppedDoc[] = inputs.map((inp) => {
    const prep = preprocessPersianText(inp.text, {
      normalizeDigitsToLatin: settings.normalizeDigitsToLatin,
    });
    if (prep.isEmptyOrInvalid) invalidDetected++;
    let isDuplicate = false;
    let duplicateOfId: string | undefined;
    if (!prep.isEmptyOrInvalid && settings.deduplicateTexts) {
      const firstId = seenHashes.get(prep.contentHash);
      if (firstId) {
        isDuplicate = true;
        duplicateOfId = firstId;
        duplicatesDetected++;
      } else {
        seenHashes.set(prep.contentHash, inp.id);
      }
    }
    return { inp, prep, isDuplicate, duplicateOfId };
  });

  const adaptedModel = trainAdaptedSentimentModel(
    docMeta.map((p) => ({ id: p.inp.id, tokens: p.prep.tokens })),
    annotations
  );

  const { analyzedDocs, validEmbeddingsByDocId } = await analyzeBatchCore({
    docMeta,
    settings,
    customAspects,
    customLexicon,
    adaptedModel,
  });

  const { documents, topics } = assignSemanticTopics(analyzedDocs, validEmbeddingsByDocId, settings);

  const durationMs = Math.max(1, Math.round(performance.now() - startTime));
  const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));
  const smartModelId: SmartModelId = settings.smartModelId || 'cinesense_persian_bert';
  const engineLabel =
    smartModelId === 'parsbert_mlm'
      ? 'ParsBERT ONNX + MiniLM Semantic'
      : 'Persian BERT (CineSense INT8) + MiniLM Semantic';

  return {
    documents,
    topics,
    metrics: {
      mode: settings.processingMode,
      totalProcessed: documents.length,
      skippedUnchanged: 0,
      duplicatesDetected,
      invalidDetected,
      durationMs,
      estimatedRamMb: rssMb,
      lastRunAt: new Date().toISOString(),
      engineUsed: engineLabel,
    },
  };
}
