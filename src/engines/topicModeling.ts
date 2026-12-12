import { AnalyzedDocument, ProcessingMode, TopicInfo } from '../types/farsiInsight';
import { isPersianStopWord, preprocessPersianText } from './preprocessing';

function buildVocabulary(docs: AnalyzedDocument[], maxFeatures: number): string[] {
  const df = new Map<string, number>();
  for (const d of docs) {
    if (d.isInvalid) continue;
    const prep = preprocessPersianText(d.originalText);
    const seen = new Set<string>();
    for (const tok of prep.tokens) {
      if (tok.length < 3 || isPersianStopWord(tok)) continue;
      if (!seen.has(tok)) {
        seen.add(tok);
        df.set(tok, (df.get(tok) ?? 0) + 1);
      }
    }
  }
  return Array.from(df.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxFeatures)
    .map(([term]) => term);
}

export function buildTopicsSummary(
  docs: AnalyzedDocument[],
  topicMeta: Map<string, { name: string; keywords: string[] }>
): TopicInfo[] {
  const buckets = new Map<string, AnalyzedDocument[]>();
  for (const d of docs) {
    if (!d.topicId) continue;
    const arr = buckets.get(d.topicId) || [];
    arr.push(d);
    buckets.set(d.topicId, arr);
  }

  const topics: TopicInfo[] = [];
  for (const [id, members] of buckets.entries()) {
    const meta = topicMeta.get(id) || { name: id, keywords: [] };
    const total = members.length || 1;
    const pos = members.filter((m) => m.sentiment.label === 'مثبت').length;
    const neg = members.filter((m) => m.sentiment.label === 'منفی').length;
    const neu = members.filter((m) => m.sentiment.label === 'خنثی').length;
    const mix = members.filter((m) => m.sentiment.label === 'ترکیبی').length;
    const avgConf = members.reduce((s, m) => s + (m.topicConfidence || 0.7), 0) / total;

    topics.push({
      id,
      name: meta.name,
      keywords: meta.keywords,
      docCount: members.length,
      positiveShare: Math.round((pos / total) * 100),
      negativeShare: Math.round((neg / total) * 100),
      neutralShare: Math.round((neu / total) * 100),
      mixedShare: Math.round((mix / total) * 100),
      avgConfidence: Number(avgConf.toFixed(2)),
      sampleDocIds: members.slice(0, 5).map((m) => m.id),
    });
  }

  return topics.sort((a, b) => b.docCount - a.docCount);
}

export function runTopicModeling(
  docs: AnalyzedDocument[],
  options: { topicCount: number | 'auto'; mode: ProcessingMode }
): { updatedDocs: AnalyzedDocument[]; topics: TopicInfo[] } {
  const validDocs = docs.filter((d) => !d.isInvalid && !d.isDuplicate);
  if (validDocs.length === 0) {
    return { updatedDocs: docs, topics: [] };
  }

  const k =
    options.topicCount === 'auto'
      ? Math.min(6, Math.max(2, Math.round(Math.sqrt(validDocs.length / 2))))
      : Math.max(1, Math.min(options.topicCount, validDocs.length));

  const vocab = buildVocabulary(validDocs, options.mode === 'accurate' ? 160 : 90);
  const termToIdx = new Map(vocab.map((t, i) => [t, i]));
  const N = validDocs.length;
  const V = vocab.length || 1;

  // Build TF-IDF vectors
  const docFreq = new Float64Array(V);
  const docTokensList = validDocs.map((d) => {
    const prep = preprocessPersianText(d.originalText);
    const toks = prep.tokens.filter((t) => termToIdx.has(t));
    for (const u of new Set(toks)) {
      const idx = termToIdx.get(u)!;
      docFreq[idx]++;
    }
    return toks;
  });

  const vectors = docTokensList.map((toks) => {
    const vec = new Float64Array(V);
    const tf = new Map<number, number>();
    for (const t of toks) {
      const idx = termToIdx.get(t)!;
      tf.set(idx, (tf.get(idx) ?? 0) + 1);
    }
    let norm = 0;
    for (const [idx, count] of tf.entries()) {
      const idf = Math.log((N + 1) / (docFreq[idx] + 1)) + 1;
      const w = count * idf;
      vec[idx] = w;
      norm += w * w;
    }
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < V; i++) vec[i] /= norm;
    return vec;
  });

  // Spherical K-Means clustering
  const centroids: Float64Array[] = [vectors[0].slice()];
  for (let c = 1; c < k; c++) {
    let bestIdx = c % vectors.length;
    let minSim = Infinity;
    for (let i = 0; i < vectors.length; i++) {
      let maxS = -Infinity;
      for (const cent of centroids) {
        let dot = 0;
        for (let j = 0; j < V; j++) dot += vectors[i][j] * cent[j];
        if (dot > maxS) maxS = dot;
      }
      if (maxS < minSim) {
        minSim = maxS;
        bestIdx = i;
      }
    }
    centroids.push(vectors[bestIdx].slice());
  }

  const assignments = new Int32Array(N);
  const confs = new Float64Array(N);

  for (let iter = 0; iter < 10; iter++) {
    for (let i = 0; i < N; i++) {
      let bestC = 0;
      let bestS = -Infinity;
      for (let c = 0; c < k; c++) {
        let dot = 0;
        for (let j = 0; j < V; j++) dot += vectors[i][j] * centroids[c][j];
        if (dot > bestS) {
          bestS = dot;
          bestC = c;
        }
      }
      assignments[i] = bestC;
      confs[i] = Math.max(0.4, Math.min(0.96, 0.45 + bestS * 0.6));
    }

    for (let c = 0; c < k; c++) centroids[c].fill(0);
    for (let i = 0; i < N; i++) {
      const c = assignments[i];
      for (let j = 0; j < V; j++) centroids[c][j] += vectors[i][j];
    }
    for (let c = 0; c < k; c++) {
      let norm = 0;
      for (let j = 0; j < V; j++) norm += centroids[c][j] * centroids[c][j];
      norm = Math.sqrt(norm) || 1;
      for (let j = 0; j < V; j++) centroids[c][j] /= norm;
    }
  }

  const topicMeta = new Map<string, { name: string; keywords: string[] }>();
  for (let c = 0; c < k; c++) {
    const scoredTerms = vocab
      .map((term, idx) => ({ term, weight: centroids[c][idx] }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 6)
      .map((x) => x.term);
    const id = `topic_${c + 1}`;
    topicMeta.set(id, {
      name: scoredTerms.slice(0, 2).join(' و ') || `خوشه موضوعی ${c + 1}`,
      keywords: scoredTerms,
    });
  }

  const assignedMap = new Map<string, { topicId: string; topicName: string; conf: number }>();
  validDocs.forEach((doc, i) => {
    const id = `topic_${assignments[i] + 1}`;
    assignedMap.set(doc.id, {
      topicId: id,
      topicName: topicMeta.get(id)?.name ?? id,
      conf: Number(confs[i].toFixed(2)),
    });
  });

  const updatedDocs = docs.map((d) => {
    const direct = assignedMap.get(d.id);
    if (direct) {
      return { ...d, topicId: direct.topicId, topicName: direct.topicName, topicConfidence: direct.conf };
    }
    if (d.isDuplicate && d.duplicateOfId) {
      const orig = assignedMap.get(d.duplicateOfId);
      if (orig) {
        return { ...d, topicId: orig.topicId, topicName: orig.topicName, topicConfidence: orig.conf };
      }
    }
    return d;
  });

  const topics = buildTopicsSummary(updatedDocs, topicMeta);
  return { updatedDocs, topics };
}
