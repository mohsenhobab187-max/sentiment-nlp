import {
  AnalyzedDocument,
  ClassMetricRow,
  EvaluationReport,
  HumanAnnotation,
  SentimentLabel,
} from '../types/farsiInsight';

const SENTIMENT_CLASSES: SentimentLabel[] = ['مثبت', 'منفی', 'خنثی', 'ترکیبی'];

export function computeEvaluationReport(
  docs: AnalyzedDocument[],
  annotations: Record<string, HumanAnnotation>
): EvaluationReport {
  const docMap = new Map(docs.map((d) => [d.id, d]));

  const matrix: number[][] = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  let sentimentCorrect = 0;
  let sentimentTotal = 0;

  let emotionCorrect = 0;
  let emotionTotal = 0;

  let aspTP = 0;
  let aspFP = 0;
  let aspFN = 0;
  let aspSentCorrect = 0;
  let aspSentTotal = 0;
  let absaLabeledCount = 0;

  for (const ann of Object.values(annotations)) {
    const doc = docMap.get(ann.docId);
    if (!doc) continue;

    if (ann.sentiment) {
      const trueIdx = SENTIMENT_CLASSES.indexOf(ann.sentiment);
      const predIdx = SENTIMENT_CLASSES.indexOf(doc.sentiment.label);
      if (trueIdx >= 0 && predIdx >= 0) {
        matrix[trueIdx][predIdx]++;
        sentimentTotal++;
        if (trueIdx === predIdx) sentimentCorrect++;
      }
    }

    if (ann.primaryEmotion) {
      emotionTotal++;
      if (doc.emotions.some((e) => e.emotion === ann.primaryEmotion)) {
        emotionCorrect++;
      }
    }

    if (ann.aspects && ann.aspects.length > 0) {
      absaLabeledCount++;
      const goldMap = new Map(ann.aspects.map((a) => [a.aspect, a.sentiment]));
      const predMap = new Map(doc.aspects.map((a) => [a.aspect, a.sentiment]));

      for (const [aspName, goldSent] of goldMap.entries()) {
        const predSent = predMap.get(aspName);
        if (predSent) {
          aspTP++;
          aspSentTotal++;
          if (predSent === goldSent) aspSentCorrect++;
        } else {
          aspFN++;
        }
      }
      for (const predName of predMap.keys()) {
        if (!goldMap.has(predName)) aspFP++;
      }
    }
  }

  const perClass: ClassMetricRow[] = SENTIMENT_CLASSES.map((label, cIdx) => {
    const tp = matrix[cIdx][cIdx];
    let fp = 0;
    let fn = 0;
    let support = 0;
    for (let i = 0; i < 4; i++) {
      support += matrix[cIdx][i];
      if (i !== cIdx) {
        fp += matrix[i][cIdx];
        fn += matrix[cIdx][i];
      }
    }
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return {
      label,
      precision: Number((precision * 100).toFixed(1)),
      recall: Number((recall * 100).toFixed(1)),
      f1: Number((f1 * 100).toFixed(1)),
      support,
    };
  });

  const activeClasses = perClass.filter((r) => r.support > 0);
  const denom = activeClasses.length || 1;
  const macroPrecision = Number((activeClasses.reduce((s, r) => s + r.precision, 0) / denom).toFixed(1));
  const macroRecall = Number((activeClasses.reduce((s, r) => s + r.recall, 0) / denom).toFixed(1));
  const macroF1 = Number((activeClasses.reduce((s, r) => s + r.f1, 0) / denom).toFixed(1));
  const accuracy = sentimentTotal > 0 ? Number(((sentimentCorrect / sentimentTotal) * 100).toFixed(1)) : 0;

  const aspPrec = aspTP + aspFP > 0 ? (aspTP / (aspTP + aspFP)) * 100 : 0;
  const aspRec = aspTP + aspFN > 0 ? (aspTP / (aspTP + aspFN)) * 100 : 0;
  const aspF1 = aspPrec + aspRec > 0 ? (2 * aspPrec * aspRec) / (aspPrec + aspRec) : 0;

  const disagreementCount = docs.filter((d) => d.sentiment.modelDisagreement).length;
  const lowConfidenceCount = docs.filter((d) => d.sentiment.isLowConfidence).length;

  return {
    labeledCount: sentimentTotal,
    accuracy,
    macroPrecision,
    macroRecall,
    macroF1,
    perClass,
    confusionMatrix: matrix,
    emotionLabeledCount: emotionTotal,
    emotionAccuracy: emotionTotal > 0 ? Number(((emotionCorrect / emotionTotal) * 100).toFixed(1)) : 0,
    absaLabeledCount,
    absaAspectPrecision: Number(aspPrec.toFixed(1)),
    absaAspectRecall: Number(aspRec.toFixed(1)),
    absaAspectF1: Number(aspF1.toFixed(1)),
    absaSentimentAccuracy: aspSentTotal > 0 ? Number(((aspSentCorrect / aspSentTotal) * 100).toFixed(1)) : 0,
    disagreementCount,
    lowConfidenceCount,
  };
}
