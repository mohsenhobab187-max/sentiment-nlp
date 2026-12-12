import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Cpu,
  FileDown,
  FlaskConical,
  FolderPlus,
  HeartPulse,
  Layers,
  MessageSquareText,
  Network,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { AspectPage } from './components/AspectPage';
import { DashboardPage } from './components/DashboardPage';
import { EmotionPage } from './components/EmotionPage';
import { EvaluationPage } from './components/EvaluationPage';
import { ImportDataPage } from './components/ImportDataPage';
import { ReportPage } from './components/ReportPage';
import { SandboxPage } from './components/SandboxPage';
import { SentimentPage } from './components/SentimentPage';
import { SettingsPage } from './components/SettingsPage';
import { TopicPage } from './components/TopicPage';
import { SAMPLE_ANNOTATIONS, SAMPLE_FARSI_ROWS } from './data/sampleDataset';
import { DEFAULT_ASPECT_DEFINITIONS } from './engines/aspect';
import { computeEvaluationReport } from './engines/evaluation';
import { computeIntegratedInsights } from './engines/integrated';
import {
  executeSmartOrLightPipeline,
  getDefaultEngineSettings,
  PipelineProgress,
  runAnalysisPipeline,
} from './engines/pipeline';
import { loadAllProjects, saveProjectRecord } from './services/projectStorage';
import {
  CustomAspectDef,
  CustomLexiconEntry,
  EngineSettings,
  ModelsStatusResponse,
  ProjectRecord,
  RawInputRow,
  SentimentLabel,
  SmartModelId,
} from './types/farsiInsight';

type NavTab =
  | 'dashboard'
  | 'sandbox'
  | 'import'
  | 'sentiment'
  | 'emotion'
  | 'aspect'
  | 'topic'
  | 'evaluation'
  | 'report'
  | 'settings';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof BarChart3 }> = [
  { id: 'dashboard', label: 'داشبورد یکپارچه', icon: BarChart3 },
  { id: 'sandbox', label: 'آزمایشگر فوری متن', icon: FlaskConical },
  { id: 'import', label: 'ورود داده و مدل‌ها', icon: UploadCloud },
  { id: 'sentiment', label: 'تحلیل احساسات', icon: MessageSquareText },
  { id: 'emotion', label: 'تشخیص هیجان‌ها', icon: HeartPulse },
  { id: 'aspect', label: 'تحلیل جنبه‌ها (ABSA)', icon: Layers },
  { id: 'topic', label: 'مدل‌سازی موضوعات', icon: Network },
  { id: 'evaluation', label: 'دقت و مقایسه موتورها', icon: ShieldCheck },
  { id: 'report', label: 'خروجی و گزارش', icon: FileDown },
  { id: 'settings', label: 'تنظیمات و واژه‌نامه', icon: Settings },
];

function createDefaultSampleProject(): ProjectRecord {
  const settings = getDefaultEngineSettings();
  const res = runAnalysisPipeline({
    rawRows: SAMPLE_FARSI_ROWS,
    settings,
    customAspects: DEFAULT_ASPECT_DEFINITIONS,
    customLexicon: [],
    annotations: SAMPLE_ANNOTATIONS,
  });

  const now = new Date().toISOString();
  return {
    id: 'proj_sample_voc',
    name: 'پروژه نمونه تحلیل بازخورد مشتریان',
    description: '۳۲ نظر واقعی فارسی با برچسب‌های طلایی برای ارزیابی دقیق',
    createdAt: now,
    updatedAt: now,
    settings,
    documents: res.documents,
    topics: res.topics,
    customAspects: DEFAULT_ASPECT_DEFINITIONS,
    customLexicon: [],
    annotations: SAMPLE_ANNOTATIONS,
    metrics: res.metrics,
  };
}

export default function App() {
  const [projects, setProjects] = useState<ProjectRecord[]>(() => [createDefaultSampleProject()]);
  const [activeProjectId, setActiveProjectId] = useState<string>('proj_sample_voc');
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sentimentSearch, setSentimentSearch] = useState('');

  const [modelsStatus, setModelsStatus] = useState<ModelsStatusResponse | null>(null);
  const [isWarmingModel, setIsWarmingModel] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState<PipelineProgress | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const fetchModelsStatus = async () => {
    try {
      const res = await fetch('/api/models/status');
      if (res.ok) {
        const data = (await res.json()) as ModelsStatusResponse;
        setModelsStatus(data);
      }
    } catch {
      // Offline / local fallback
    }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      const stored = await loadAllProjects();
      if (mounted && stored.length > 0) {
        setProjects(stored);
        setActiveProjectId(stored[0].id);
      }
      await fetchModelsStatus();
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const insights = useMemo(
    () => computeIntegratedInsights(activeProject.documents, activeProject.topics),
    [activeProject.documents, activeProject.topics]
  );

  const evaluation = useMemo(
    () => computeEvaluationReport(activeProject.documents, activeProject.annotations),
    [activeProject.documents, activeProject.annotations]
  );

  const commitProjectUpdate = (updated: ProjectRecord) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    void saveProjectRecord(updated);
  };

  const runPipelineForProject = async (
    baseProject: ProjectRecord,
    rawRows?: RawInputRow[],
    forceReanalyze = true
  ) => {
    setErrorBanner(null);
    setIsAnalyzing(true);
    setProgress(
      baseProject.settings.engineTier === 'smart'
        ? { stage: 'در حال آماده‌سازی مدل فارسی...', completed: 0, total: 100, percent: 5 }
        : null
    );
    try {
      const res = await executeSmartOrLightPipeline(
        {
          rawRows,
          existingDocs: rawRows ? undefined : baseProject.documents,
          settings: baseProject.settings,
          customAspects: baseProject.customAspects,
          customLexicon: baseProject.customLexicon,
          annotations: baseProject.annotations,
          forceReanalyze,
        },
        (p) => setProgress(p)
      );

      const updated: ProjectRecord = {
        ...baseProject,
        updatedAt: new Date().toISOString(),
        documents: res.documents,
        topics: res.topics,
        metrics: res.metrics,
      };
      commitProjectUpdate(updated);
      await fetchModelsStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطای ناشناخته در اجرای موتور تحلیل';
      setErrorBanner(msg);
    } finally {
      setIsAnalyzing(false);
      setTimeout(() => setProgress(null), 600);
    }
  };

  const handleEngineSwitch = async (
    tier: EngineSettings['engineTier'],
    smartModelId?: SmartModelId
  ) => {
    const nextSettings: EngineSettings = {
      ...activeProject.settings,
      engineTier: tier,
      smartModelId: smartModelId || activeProject.settings.smartModelId,
    };
    const nextProj: ProjectRecord = { ...activeProject, settings: nextSettings };
    commitProjectUpdate(nextProj);
    await runPipelineForProject(nextProj, undefined, true);
  };

  const handleWarmupModel = async (target: SmartModelId | 'all') => {
    setIsWarmingModel(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/models/warmup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ smartModelId: target }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'خطا در دانلود یا کش مدل');
      }
      setModelsStatus(data as ModelsStatusResponse);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'خطا در آماده‌سازی مدل');
    } finally {
      setIsWarmingModel(false);
    }
  };

  const handleClearModelCache = async () => {
    setIsWarmingModel(true);
    try {
      const resp = await fetch('/api/models/clear-cache', { method: 'POST' });
      const data = await resp.json();
      setModelsStatus(data as ModelsStatusResponse);
    } finally {
      setIsWarmingModel(false);
    }
  };

  const handleCreateProject = () => {
    const now = new Date().toISOString();
    const id = `proj_${Date.now()}`;
    const blank: ProjectRecord = {
      id,
      name: `پروژه جدید ${projects.length + 1}`,
      description: 'پروژه تحلیل متون فارسی',
      createdAt: now,
      updatedAt: now,
      settings: getDefaultEngineSettings(),
      documents: [],
      topics: [],
      customAspects: DEFAULT_ASPECT_DEFINITIONS,
      customLexicon: [],
      annotations: {},
      metrics: null,
    };
    setProjects((prev) => [blank, ...prev]);
    setActiveProjectId(id);
    setActiveTab('import');
    void saveProjectRecord(blank);
  };

  const handleImportRows = (rows: RawInputRow[], replaceExisting: boolean) => {
    const existingAsRows: RawInputRow[] = replaceExisting
      ? []
      : activeProject.documents.map((d) => ({
          id: d.id,
          text: d.originalText,
          source: d.source,
          date: d.date,
        }));
    const merged = [...existingAsRows, ...rows];
    void runPipelineForProject(activeProject, merged, true);
    setActiveTab('dashboard');
  };

  const handleLoadSampleDataset = () => {
    const nextProj: ProjectRecord = {
      ...activeProject,
      annotations: { ...activeProject.annotations, ...SAMPLE_ANNOTATIONS },
    };
    void runPipelineForProject(nextProj, SAMPLE_FARSI_ROWS, true);
    setActiveTab('dashboard');
  };

  const handleSaveAnnotation = (docId: string, sentiment: SentimentLabel) => {
    const nextAnns = {
      ...activeProject.annotations,
      [docId]: {
        ...(activeProject.annotations[docId] || { docId }),
        sentiment,
        updatedAt: new Date().toISOString(),
      },
    };
    commitProjectUpdate({ ...activeProject, annotations: nextAnns });
  };

  const handleUpdateAspects = (nextAspects: CustomAspectDef[]) => {
    const nextProj = { ...activeProject, customAspects: nextAspects };
    commitProjectUpdate(nextProj);
    void runPipelineForProject(nextProj, undefined, true);
  };

  const handleUpdateLexicon = (nextLex: CustomLexiconEntry[]) => {
    const nextProj = { ...activeProject, customLexicon: nextLex };
    commitProjectUpdate(nextProj);
  };

  const activeModelTitle =
    activeProject.settings.engineTier === 'light'
      ? 'موتور سبک فارسی (قواعد + NMF)'
      : activeProject.settings.smartModelId === 'parsbert_mlm'
        ? 'ParsBERT Base ONNX'
        : 'Persian Sentiment BERT';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-72 bg-white border-b lg:border-b-0 lg:border-l border-slate-200 flex flex-col shrink-0 no-print">
        <div className="p-5 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-base font-bold text-slate-900 tracking-tight">Farsi Insight</div>
              <div className="text-[11px] text-slate-500">سامانه تحلیل هوشمند متون فارسی</div>
            </div>
            <button
              type="button"
              onClick={handleCreateProject}
              title="ایجاد پروژه جدید"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
            >
              <FolderPlus className="w-4 h-4" />
            </button>
          </div>

          <select
            value={activeProject.id}
            onChange={(e) => setActiveProjectId(e.target.value)}
            className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-800"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Navigation */}
        <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-900 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Engine Mode Switcher */}
        <div className="p-4 border-t border-slate-200 space-y-2.5 bg-slate-50/60">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="flex items-center gap-1 font-medium text-slate-700">
              <Cpu className="w-3.5 h-3.5 text-blue-700" />
              <span>موتور تحلیل فعال</span>
            </span>
            {modelsStatus?.offlineReady && (
              <span className="flex items-center gap-1 text-emerald-700 font-medium">
                <CheckCircle2 className="w-3 h-3" />
                <span>آفلاین آماده</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1 bg-slate-200/70 p-1 rounded-lg">
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => void handleEngineSwitch('light')}
              className={`py-1.5 rounded-md text-[11px] font-medium transition-colors ${
                activeProject.settings.engineTier === 'light'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              سبک فوری
            </button>
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => void handleEngineSwitch('smart')}
              className={`py-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
                activeProject.settings.engineTier === 'smart'
                  ? 'bg-blue-800 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>هوشمند BERT</span>
            </button>
          </div>

          {activeProject.settings.engineTier === 'smart' && (
            <div className="grid grid-cols-2 gap-1 bg-slate-200/70 p-1 rounded-lg">
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => void handleEngineSwitch('smart', 'cinesense_persian_bert')}
                className={`py-1 rounded text-[11px] truncate px-1 ${
                  activeProject.settings.smartModelId === 'cinesense_persian_bert'
                    ? 'bg-white text-blue-900 font-semibold shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Persian BERT
              </button>
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => void handleEngineSwitch('smart', 'parsbert_mlm')}
                className={`py-1 rounded text-[11px] truncate px-1 ${
                  activeProject.settings.smartModelId === 'parsbert_mlm'
                    ? 'bg-white text-blue-900 font-semibold shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                ParsBERT Base
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-6 no-print">
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-slate-900 truncate">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </h1>
            <div className="text-xs text-slate-500 mt-0.5 truncate">
              {activeProject.name} · {activeModelTitle}
            </div>
          </div>

          <button
            type="button"
            disabled={isAnalyzing || activeProject.documents.length === 0}
            onClick={() => void runPipelineForProject(activeProject, undefined, true)}
            className="px-4 py-2 bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-white text-xs font-medium rounded-lg flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
            <span>{isAnalyzing ? 'در حال تحلیل...' : 'بازتحلیل پروژه'}</span>
          </button>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-5">
          {progress && (
            <div className="bg-white border border-blue-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-blue-950">{progress.stage}</span>
                <span className="font-mono-num text-blue-800">{progress.percent}٪</span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-all duration-300"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {errorBanner && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-4">
              <span>خطا در پردازش: {errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-rose-700 hover:underline shrink-0"
              >
                بستن
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardPage
              insights={insights}
              topics={activeProject.topics}
              documents={activeProject.documents}
              metrics={activeProject.metrics}
              evaluation={evaluation}
              onNavigateTab={(t) => setActiveTab(t)}
              onSelectKeywordFilter={(w) => setSentimentSearch(w)}
            />
          )}

          {activeTab === 'sandbox' && (
            <SandboxPage
              customAspects={activeProject.customAspects}
              customLexicon={activeProject.customLexicon}
              defaultSmartModelId={activeProject.settings.smartModelId}
            />
          )}

          {activeTab === 'import' && (
            <ImportDataPage
              onImportRows={handleImportRows}
              onLoadSampleDataset={handleLoadSampleDataset}
              modelsStatus={modelsStatus}
              activeSmartModelId={activeProject.settings.smartModelId}
              onWarmupModel={handleWarmupModel}
              onClearModelCache={handleClearModelCache}
              isWarmingModel={isWarmingModel}
            />
          )}

          {activeTab === 'sentiment' && (
            <SentimentPage documents={activeProject.documents} initialSearch={sentimentSearch} />
          )}

          {activeTab === 'emotion' && <EmotionPage documents={activeProject.documents} />}

          {activeTab === 'aspect' && (
            <AspectPage
              documents={activeProject.documents}
              customAspects={activeProject.customAspects}
              onUpdateAspects={handleUpdateAspects}
            />
          )}

          {activeTab === 'topic' && (
            <TopicPage topics={activeProject.topics} documents={activeProject.documents} />
          )}

          {activeTab === 'evaluation' && (
            <EvaluationPage
              documents={activeProject.documents}
              annotations={activeProject.annotations}
              evaluation={evaluation}
              settings={activeProject.settings}
              customAspects={activeProject.customAspects}
              customLexicon={activeProject.customLexicon}
              onSaveAnnotation={handleSaveAnnotation}
            />
          )}

          {activeTab === 'report' && (
            <ReportPage
              project={activeProject}
              documents={activeProject.documents}
              topics={activeProject.topics}
              insights={insights}
              evaluation={evaluation}
              settings={activeProject.settings}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              settings={activeProject.settings}
              customLexicon={activeProject.customLexicon}
              onUpdateSettings={(next) => commitProjectUpdate({ ...activeProject, settings: next })}
              onUpdateLexicon={handleUpdateLexicon}
              onReanalyzeAll={() => void runPipelineForProject(activeProject, undefined, true)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
