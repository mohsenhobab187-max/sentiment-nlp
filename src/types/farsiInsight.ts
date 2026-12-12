export type SentimentLabel = 'مثبت' | 'منفی' | 'خنثی' | 'ترکیبی';

export type EmotionType =
  | 'خشم'
  | 'شادی'
  | 'غم'
  | 'ترس'
  | 'نفرت'
  | 'تعجب'
  | 'نگرانی'
  | 'ناامیدی';

export type EngineTier = 'light' | 'smart';
export type SmartModelId = 'cinesense_persian_bert' | 'parsbert_mlm';
export type ProcessingMode = 'fast' | 'accurate';
export type SentimentModelType = 'general_persian' | 'adapted_project';

export interface RawInputRow {
  id?: string;
  text: string;
  source?: string;
  date?: string;
}

export interface PreprocessingSummary {
  emojis: string[];
  exclamationCount: number;
  questionCount: number;
  elongatedWords: string[];
}

export interface SentimentResult {
  label: SentimentLabel;
  confidence: number;
  classScores: Record<SentimentLabel, number>;
  explanation: string;
  secondaryModelLabel?: SentimentLabel;
  modelDisagreement?: boolean;
  isLowConfidence: boolean;
  engineUsed?: string;
  matchedPositive?: string[];
  matchedNegative?: string[];
}

export interface EmotionDetection {
  emotion: EmotionType;
  score: number;
  matchedTerms: string[];
  clauseText: string;
}

export interface AspectMention {
  aspect: string;
  group: string;
  sentiment: SentimentLabel;
  confidence: number;
  snippet: string;
  matchedKeyword: string;
}

export interface AnalyzedDocument {
  id: string;
  originalText: string;
  normalizedText: string;
  contentHash: string;
  source: string;
  date: string;
  isDuplicate: boolean;
  duplicateOfId?: string;
  isInvalid: boolean;
  invalidReason?: string;
  preprocessing: PreprocessingSummary;
  sentiment: SentimentResult;
  emotions: EmotionDetection[];
  aspects: AspectMention[];
  topicId: string | null;
  topicName: string | null;
  topicConfidence: number;
}

export interface TopicInfo {
  id: string;
  name: string;
  keywords: string[];
  docCount: number;
  positiveShare: number;
  negativeShare: number;
  neutralShare: number;
  mixedShare: number;
  avgConfidence: number;
  sampleDocIds: string[];
}

export interface CustomAspectDef {
  id: string;
  name: string;
  group: string;
  keywords: string[];
}

export interface CustomLexiconEntry {
  word: string;
  polarity: 'positive' | 'negative';
  weight: number;
}

export interface HumanAnnotation {
  docId: string;
  sentiment?: SentimentLabel;
  primaryEmotion?: EmotionType;
  aspects?: Array<{ aspect: string; sentiment: SentimentLabel }>;
  updatedAt: string;
}

export interface EngineSettings {
  engineTier: EngineTier;
  smartModelId: SmartModelId;
  processingMode: ProcessingMode;
  sentimentModel: SentimentModelType;
  enableSentiment: boolean;
  enableEmotion: boolean;
  enableAspect: boolean;
  enableTopic: boolean;
  topicCount: number | 'auto';
  normalizeDigitsToLatin: boolean;
  deduplicateTexts: boolean;
  maskPiiInReports: boolean;
}

export interface ProcessingMetrics {
  mode: ProcessingMode;
  totalProcessed: number;
  skippedUnchanged: number;
  duplicatesDetected: number;
  invalidDetected: number;
  durationMs: number;
  estimatedRamMb: number;
  lastRunAt: string;
  engineUsed: string;
}

export interface DriverImpactItem {
  name: string;
  kind: 'aspect' | 'topic';
  mentions: number;
  positiveCount: number;
  negativeCount: number;
  netSentiment: number;
  impactScore: number;
  avgConfidence: number;
  sampleQuotes: Array<{ docId: string; text: string; sentiment: SentimentLabel; confidence: number }>;
}

export interface ConfidenceBucket {
  rangeLabel: string;
  min: number;
  max: number;
  count: number;
}

export interface ConfidenceStats {
  avgConfidence: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  buckets: ConfidenceBucket[];
}

export interface TopKeywordInsight {
  word: string;
  count: number;
  positiveRatio: number;
  negativeRatio: number;
  polarity: 'positive' | 'negative' | 'mixed';
}

export interface IntegratedInsights {
  totalDocs: number;
  validDocs: number;
  duplicateDocs: number;
  invalidDocs: number;
  netSentimentScore: number;
  sentimentDistribution: Record<SentimentLabel, number>;
  emotionDistribution: Record<EmotionType, number>;
  aspectSummary: Array<{
    aspect: string;
    group: string;
    total: number;
    positive: number;
    negative: number;
    neutral: number;
    mixed: number;
    netScore: number;
  }>;
  driverImpacts: DriverImpactItem[];
  confidenceStats: ConfidenceStats;
  topKeywords: TopKeywordInsight[];
  dateTrends: Array<{
    date: string;
    total: number;
    positive: number;
    negative: number;
    mixed: number;
    neutral: number;
    netScore: number;
  }>;
  sourceBreakdown: Array<{
    source: string;
    total: number;
    positive: number;
    negative: number;
  }>;
  alerts: Array<{
    id: string;
    severity: 'high' | 'medium';
    title: string;
    description: string;
    relatedDocIds: string[];
  }>;
  executiveSummary: string[];
}

export interface ClassMetricRow {
  label: SentimentLabel;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface EvaluationReport {
  labeledCount: number;
  accuracy: number;
  macroPrecision: number;
  macroRecall: number;
  macroF1: number;
  perClass: ClassMetricRow[];
  confusionMatrix: number[][];
  emotionLabeledCount: number;
  emotionAccuracy: number;
  absaLabeledCount: number;
  absaAspectPrecision: number;
  absaAspectRecall: number;
  absaAspectF1: number;
  absaSentimentAccuracy: number;
  disagreementCount: number;
  lowConfidenceCount: number;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  settings: EngineSettings;
  documents: AnalyzedDocument[];
  topics: TopicInfo[];
  customAspects: CustomAspectDef[];
  customLexicon: CustomLexiconEntry[];
  annotations: Record<string, HumanAnnotation>;
  metrics: ProcessingMetrics | null;
}

export interface SmartModelInfo {
  key: string;
  id: string;
  label: string;
  task: string;
  dtype: string;
  approxSizeMb: number;
  cachedOnDisk: boolean;
  diskSizeMb: number;
  loadedInMemory: boolean;
}

export interface ModelsStatusResponse {
  offlineReady: boolean;
  allCached: boolean;
  serverRamMb: number;
  totalCacheMb: number;
  cacheDir: string;
  models: SmartModelInfo[];
}

export interface BenchmarkEngineRow {
  engineKey: string;
  engineLabel: string;
  accuracy: number;
  macroF1: number;
  avgConfidence: number;
  durationMs: number;
}
