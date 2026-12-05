import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  Link2,
  Loader2,
  Play,
  Radar,
  RefreshCw,
  Save,
  Square,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { OPEN_DATASET_SPECS } from '../data/sourceRegistry';
import type {
  BatchLevel,
  Department,
  ExamCategory,
  QuestionItem,
  QuestionStats,
  QuestionType,
} from '../types/question';
import {
  BATCH_LEVELS,
  BOARDS_AND_INSTITUTIONS,
  DEPARTMENTS,
  EXAM_CATEGORIES,
  EXAM_YEARS,
  SUBJECTS_BY_CATEGORY,
} from '../types/question';
import { QuestionCard } from './QuestionCard';
import type { ScraperLaunchIntent } from './SourceDirectoryView';

interface ScraperViewProps {
  initialCategory?: ExamCategory;
  launchIntent?: ScraperLaunchIntent | null;
  stats: QuestionStats | null;
  onQuestionsSaved: () => Promise<void>;
  onViewRecords: () => void;
  onOpenSources: () => void;
}

type ScraperTab = 'bulk_bd' | 'feed' | 'site_crawl' | 'deep_crawl' | 'raw';

interface CrawlLogItem {
  id: string;
  type: 'status' | 'page_done' | 'page_error' | 'complete' | 'error' | 'links_discovered';
  message: string;
  url?: string;
  savedCount?: number;
}

const KNOWN_BD_SOURCES: Array<{
  name: string;
  url: string;
  scope: string;
  category: ExamCategory;
  pages: number;
}> = [
  {
    name: 'OurSchool BD (Full Sitemap)',
    url: 'https://ourschool.bd/explore',
    scope: '789 SSC, HSC, BUET & Varsity pages',
    category: 'HSC',
    pages: 25,
  },
  {
    name: 'Obhyash (HSC Board Bank)',
    url: 'https://obhyash.com/question-bank/hsc',
    scope: '180+ HSC Board chapters + tips',
    category: 'HSC',
    pages: 25,
  },
  {
    name: 'Obhyash (SSC Board Bank)',
    url: 'https://obhyash.com/question-bank/ssc',
    scope: '180+ SSC Board chapters + tips',
    category: 'SSC',
    pages: 25,
  },
  {
    name: 'Satt Academy (Medical MAT)',
    url: 'https://sattacademy.com/ques-bank/mat/mcq',
    scope: '3,724+ MBBS MCQs (?page=1..N)',
    category: 'Medical',
    pages: 20,
  },
  {
    name: 'Satt Academy (Dhaka Uni)',
    url: 'https://sattacademy.com/ques-bank/dhaka-university/mcq',
    scope: 'DU past admission MCQs (?page=1..N)',
    category: 'DU',
    pages: 20,
  },
  {
    name: 'Satt Academy (BUET / Eng)',
    url: 'https://sattacademy.com/ques-bank/buet/mcq',
    scope: 'BUET & Engineering cluster MCQs',
    category: 'Engineering',
    pages: 15,
  },
  {
    name: 'Satt Academy (RU / CU / GST)',
    url: 'https://sattacademy.com/ques-bank/rajshahi-university/mcq',
    scope: 'RU, CU & GST paginated archive',
    category: 'RU_CU',
    pages: 15,
  },
  {
    name: 'Proborton (BUET 2024)',
    url: 'https://proborton.org/question-bank/buet/2024',
    scope: 'BUET / CKRUET / Medical / DU-A',
    category: 'Engineering',
    pages: 10,
  },
];

export function ScraperView({
  initialCategory,
  launchIntent,
  stats,
  onQuestionsSaved,
  onViewRecords,
  onOpenSources,
}: ScraperViewProps) {
  const [activeTab, setActiveTab] = useState<ScraperTab>('bulk_bd');

  // Tab 1: 1-Click Mega Harvest (5,000 - 15,000+ organized unique questions)
  const [selectedBatches, setSelectedBatches] = useState<BatchLevel[]>(['HSC', 'SSC']);
  const [selectedDepts, setSelectedDepts] = useState<Department[]>([
    'Science',
    'Arts',
    'Commerce',
    'Common',
  ]);
  const [megaPreset, setMegaPreset] = useState<'standard_5k' | 'deep_10k' | 'max_15k'>(
    'standard_5k'
  );
  const [deduping, setDeduping] = useState(false);
  const streamAbortRef = useRef<AbortController | null>(null);

  // Tab 2: Open Datasets Bulk & Custom JSON/CSV Feed
  const [selectedPresetId, setSelectedPresetId] = useState<string>(OPEN_DATASET_SPECS[0].id);
  const [datasetBatches, setDatasetBatches] = useState<number>(10);
  const [feedUrl, setFeedUrl] = useState('');
  const [feedRaw, setFeedRaw] = useState('');
  const [feedCategory, setFeedCategory] = useState<ExamCategory>('HSC');
  const [feedSubject, setFeedSubject] = useState('Physics (পদার্থবিজ্ঞান)');

  // Tab 3: Multi-Page Site Crawler state
  const [siteUrl, setSiteUrl] = useState('https://ourschool.bd/explore');
  const [maxPages, setMaxPages] = useState<number>(20);
  const [siteHintLevel, setSiteHintLevel] = useState<ExamCategory | 'AUTO'>('AUTO');
  const [siteHintSubject, setSiteHintSubject] = useState('');
  const [singlePreviewMode, setSinglePreviewMode] = useState(false);

  // Tab 4: Multi-Source Deep Web Crawl state
  const [crawlCategory, setCrawlCategory] = useState<ExamCategory>(initialCategory || 'HSC');
  const [crawlBoard, setCrawlBoard] = useState<string>(
    BOARDS_AND_INSTITUTIONS[initialCategory || 'HSC'][0]
  );
  const [crawlSubject, setCrawlSubject] = useState<string>(
    SUBJECTS_BY_CATEGORY[initialCategory || 'HSC'][0]
  );
  const [crawlYear, setCrawlYear] = useState<number>(2024);
  const [crawlType, setCrawlType] = useState<QuestionType | 'BOTH'>('BOTH');
  const [customQuery, setCustomQuery] = useState('');
  const [maxSites, setMaxSites] = useState<number>(5);

  // Tab 5: Paste Text / Image OCR state
  const [rawText, setRawText] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('');
  const [rawHintLevel, setRawHintLevel] = useState<ExamCategory | 'AUTO'>('AUTO');
  const [rawHintSubject, setRawHintSubject] = useState('');

  // Shared Streaming & Draft state
  const [streaming, setStreaming] = useState(false);
  const [crawlLogs, setCrawlLogs] = useState<CrawlLogItem[]>([]);
  const [progress, setProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Array<Omit<QuestionItem, 'id' | 'createdAt'>>>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialCategory) {
      setSelectedBatches(initialCategory === 'SSC' ? ['SSC'] : ['HSC']);
      setCrawlCategory(initialCategory);
      setCrawlBoard(BOARDS_AND_INSTITUTIONS[initialCategory][0]);
      setCrawlSubject(SUBJECTS_BY_CATEGORY[initialCategory][0]);
    }
  }, [initialCategory]);

  useEffect(() => {
    if (!launchIntent) return;
    setActiveTab(launchIntent.tab);
    if (launchIntent.tab === 'site_crawl' && launchIntent.url) {
      setSiteUrl(launchIntent.url);
      if (launchIntent.pages) setMaxPages(launchIntent.pages);
      setSiteHintLevel('AUTO');
    }
    if (launchIntent.tab === 'feed' && launchIntent.datasetPresetId) {
      setSelectedPresetId(launchIntent.datasetPresetId);
    }
  }, [launchIntent]);

  const handleCategorySwitch = (cat: ExamCategory) => {
    setCrawlCategory(cat);
    setCrawlBoard(BOARDS_AND_INSTITUTIONS[cat][0]);
    setCrawlSubject(SUBJECTS_BY_CATEGORY[cat][0]);
  };

  const toggleBatchSelection = (b: BatchLevel) => {
    setSelectedBatches((prev) =>
      prev.includes(b) ? prev.filter((item) => item !== b) : [...prev, b]
    );
  };

  const toggleDeptSelection = (d: Department) => {
    setSelectedDepts((prev) =>
      prev.includes(d) ? prev.filter((item) => item !== d) : [...prev, d]
    );
  };

  const appendLog = (item: Omit<CrawlLogItem, 'id'>) => {
    setCrawlLogs((prev) => [
      ...prev,
      { ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` },
    ]);
  };

  const stopActiveStream = () => {
    streamAbortRef.current?.abort();
  };

  const readSseEndpoint = async (endpoint: string, payload: unknown) => {
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setStreaming(true);
    setError(null);
    setStatusMsg(null);
    setCrawlLogs([]);
    setProgress({ current: 0, total: 0 });

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const text = await res.text();
        throw new Error(text || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          const line = chunk.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;

          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.totalPages) {
              setProgress({
                current: ev.pageIndex ?? 0,
                total: ev.totalPages,
              });
            }
            if (ev.type === 'error') {
              setError(ev.message);
            } else if (ev.type === 'complete') {
              setStatusMsg(ev.message);
            }
            appendLog({
              type: ev.type,
              message: ev.message,
              url: ev.url,
              savedCount: ev.savedCount,
            });
          } catch {
            // ignore partial JSON chunk
          }
        }
      }

      await onQuestionsSaved();
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setStatusMsg('Harvest stopped. All extracted questions up to this point are safely saved.');
        await onQuestionsSaved();
      } else {
        setError(err instanceof Error ? err.message : 'Crawl stream failed');
      }
    } finally {
      setStreaming(false);
      streamAbortRef.current = null;
    }
  };

  const runMegaHarvest = () => {
    if (selectedBatches.length === 0 || selectedDepts.length === 0) {
      setError('Select at least one Batch and one Department.');
      return;
    }
    readSseEndpoint('/api/mega-harvest', {
      targetPreset: megaPreset,
      batches: selectedBatches,
      departments: selectedDepts,
    });
  };

  const runDedupeBank = async () => {
    setDeduping(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/questions/dedupe', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Deduplication failed');
      await onQuestionsSaved();
      setStatusMsg(
        `Bank verified & organized: ${data.afterCount} unique questions (${data.removedDuplicates} duplicates purged, ${data.normalizedCount} rows standardized by Batch / Dept / Subject / Year).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deduplication failed');
    } finally {
      setDeduping(false);
    }
  };

  const runOpenDatasetBulk = () => {
    readSseEndpoint('/api/import-dataset-bulk', {
      presetId: selectedPresetId,
      batches: datasetBatches,
    });
  };

  const runDeepWebCrawl = () => {
    readSseEndpoint('/api/deep-crawl', {
      level: crawlCategory,
      board: crawlBoard,
      subject: crawlSubject,
      year: crawlYear,
      type: crawlType,
      customQuery: customQuery.trim() || undefined,
      maxSites,
    });
  };

  const runSiteCrawl = async () => {
    if (!siteUrl.trim()) {
      setError('Enter a starting website URL.');
      return;
    }

    if (singlePreviewMode) {
      setBusy(true);
      setError(null);
      setStatusMsg(null);
      try {
        const res = await fetch('/api/scrape-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: siteUrl.trim(),
            hints: {
              level: siteHintLevel,
              subject: siteHintSubject.trim() || 'AUTO',
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Scrape failed');
        const items = Array.isArray(data.questions) ? data.questions : [];
        setDrafts(items);
        setStatusMsg(
          `Extracted ${items.length} questions from "${data.pageTitle}". Review below and save.`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Scrape failed');
      } finally {
        setBusy(false);
      }
      return;
    }

    readSseEndpoint('/api/crawl-site', {
      startUrl: siteUrl.trim(),
      maxPages,
      hints: {
        level: siteHintLevel,
        subject: siteHintSubject.trim() || 'AUTO',
      },
    });
  };

  const runFeedImport = async () => {
    if (!feedUrl.trim() && !feedRaw.trim()) {
      setError('Enter a JSON/JSONL/CSV URL or upload a dataset file.');
      return;
    }
    setBusy(true);
    setError(null);
    setStatusMsg(null);

    try {
      const res = await fetch('/api/import-feed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          feedUrl: feedUrl.trim() || undefined,
          rawContent: feedRaw.trim() || undefined,
          defaultCategory: feedCategory,
          defaultSubject: feedSubject,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Dataset import failed');

      await onQuestionsSaved();
      setStatusMsg(
        `Imported ${data.savedCount} new questions (${data.parsedCount} parsed, ${data.skippedCount} duplicates skipped).`
      );
      setFeedRaw('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset import failed');
    } finally {
      setBusy(false);
    }
  };

  const runRawParse = async () => {
    if (!rawText.trim() && !imagePreview) {
      setError('Paste raw question text/HTML or upload a question paper image.');
      return;
    }
    setBusy(true);
    setError(null);
    setStatusMsg(null);

    try {
      const res = await fetch('/api/parse-raw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: rawText.trim() || undefined,
          imageBase64: imagePreview || undefined,
          mimeType: imageMimeType || undefined,
          hints: {
            level: rawHintLevel,
            subject: rawHintSubject.trim() || 'AUTO',
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Parsing failed');

      const items = Array.isArray(data.questions) ? data.questions : [];
      setDrafts(items);
      setStatusMsg(`Parsed ${items.length} structured questions. Review below and save.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse input');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDrafts = async () => {
    if (drafts.length === 0) return;
    setSaving(true);
    setError(null);

    try {
      const res = await fetch('/api/questions/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: drafts }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');

      await onQuestionsSaved();
      const added = data.added?.length ?? 0;
      const skipped = data.skippedDuplicates ?? 0;
      setStatusMsg(
        `Saved ${added} new questions to Spreadsheet${
          skipped > 0 ? ` (${skipped} duplicates skipped)` : ''
        }.`
      );
      setDrafts([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save questions');
    } finally {
      setSaving(false);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageMimeType(file.type || 'image/png');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImagePreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleDatasetFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setFeedRaw(reader.result);
    };
    reader.readAsText(file, 'utf-8');
  };

  const activeSpec = OPEN_DATASET_SPECS.find((s) => s.id === selectedPresetId);

  return (
    <div className="space-y-6">
      {/* Spreadsheet & Export Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-semibold text-slate-900">Collected Bank:</span>
          <span className="font-mono tabular-nums font-bold text-emerald-700">
            {stats?.total ?? 0} questions
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <button
            type="button"
            onClick={onViewRecords}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline underline-offset-4"
          >
            Open Spreadsheet Table
          </button>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <button
            type="button"
            onClick={onOpenSources}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Browse All Source Links</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/export?format=xlsx"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel (.xlsx)</span>
          </a>
          <a
            href="/api/export?format=csv"
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </a>
          <a
            href="/api/export?format=json"
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON</span>
          </a>
          <a
            href="/api/export?format=sql"
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>SQL</span>
          </a>
          <a
            href="/api/export?format=ts"
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>TS</span>
          </a>
        </div>
      </div>

      {/* Main Scraper Engine Workspace */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              High-Speed Multi-Source Scraper & Dataset Harvester
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              5x concurrent sitemaps, auto-pagination, and bulk Hugging Face / GitHub CSV loaders
              organized straight into Excel & JSON.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('bulk_bd')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'bulk_bd'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Mega Harvest (5k–15k+)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'feed'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Open Datasets Bulk</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('site_crawl')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'site_crawl'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Site Crawler</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('deep_crawl')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'deep_crawl'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Radar className="w-3.5 h-3.5" />
              <span>Web Search</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('raw')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'raw'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Paste / OCR</span>
            </button>
          </div>
        </div>

        {/* TAB 1: Single 1-Click Mega Harvest (5,000 - 15,000+ Unique Questions) */}
        {activeTab === 'bulk_bd' && (
          <div className="space-y-5">
            <p className="text-sm text-slate-600">
              Collects <span className="font-semibold text-slate-900">5,000 to 15,000+</span>{' '}
              unique real questions in one run across{' '}
              <span className="font-mono text-xs text-slate-800">BEnQA</span>,{' '}
              <span className="font-mono text-xs text-slate-800">BanglaMedQA</span>,{' '}
              <span className="font-mono text-xs text-slate-800">Obhyash</span>,{' '}
              <span className="font-mono text-xs text-slate-800">OurSchool</span>,{' '}
              <span className="font-mono text-xs text-slate-800">LessonKits</span>,{' '}
              <span className="font-mono text-xs text-slate-800">Satt Academy</span> &{' '}
              <span className="font-mono text-xs text-slate-800">Proborton</span> — auto-sorted by{' '}
              <span className="font-semibold text-slate-800">Batch → Dept → Subject → Year (20xx)</span>{' '}
              with strict duplicate blocking.
            </p>

            {/* Batch & Department Selectors */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-4 space-y-2">
                <div className="text-xs font-semibold text-slate-700">1. Select Batch</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                  {BATCH_LEVELS.map((b) => {
                    const checked = selectedBatches.includes(b.id);
                    const count = stats?.byBatch?.[b.id] ?? 0;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        disabled={streaming}
                        onClick={() => toggleBatchSelection(b.id)}
                        className={`text-left px-3.5 py-3 rounded-xl border transition-colors flex items-center justify-between gap-2.5 ${
                          checked
                            ? 'border-emerald-600 bg-emerald-50/40'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-semibold text-slate-900">{b.label}</div>
                          <div className="text-xs font-mono tabular-nums text-emerald-700">
                            {count} stored
                          </div>
                        </div>
                        <div
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-8 space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  2. Select Department (Science, Arts, Commerce, Common)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DEPARTMENTS.map((dept) => {
                    const checked = selectedDepts.includes(dept.id);
                    const count = stats?.byDepartment?.[dept.id] ?? 0;
                    return (
                      <button
                        key={dept.id}
                        type="button"
                        disabled={streaming}
                        onClick={() => toggleDeptSelection(dept.id)}
                        className={`text-left px-3.5 py-3 rounded-xl border transition-colors flex items-center justify-between gap-2.5 ${
                          checked
                            ? 'border-emerald-600 bg-emerald-50/40'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {dept.label}
                          </div>
                          <div className="text-xs font-mono tabular-nums text-emerald-700">
                            {count} stored
                          </div>
                        </div>
                        <div
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Scale Target + Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-medium text-slate-600">Target Volume:</label>
                <select
                  value={megaPreset}
                  disabled={streaming}
                  onChange={(e) =>
                    setMegaPreset(e.target.value as 'standard_5k' | 'deep_10k' | 'max_15k')
                  }
                  className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                >
                  <option value="standard_5k">Standard · 5,000+ New Questions</option>
                  <option value="deep_10k">Deep · 10,000+ New Questions</option>
                  <option value="max_15k">Max Full Bank · 15,000+ New Questions</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={streaming || deduping}
                  onClick={runDedupeBank}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {deduping ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{deduping ? 'Organizing...' : 'Dedupe & Reorganize Bank'}</span>
                </button>

                {streaming && (
                  <button
                    type="button"
                    onClick={stopActiveStream}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={
                    streaming || selectedBatches.length === 0 || selectedDepts.length === 0
                  }
                  onClick={runMegaHarvest}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {streaming ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  <span>
                    {streaming
                      ? 'Mega Harvest Running...'
                      : 'Run 1-Click Mega Harvest'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: Open Datasets Multi-Batch Harvester + Custom Feed */}
        {activeTab === 'feed' && (
          <div className="space-y-6">
            {/* Multi-Batch Open Datasets */}
            <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Bulk Open Dataset Harvester (Hugging Face & GitHub)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pull 500 to 3,000+ questions per run directly into your organized spreadsheet.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {OPEN_DATASET_SPECS.map((spec) => (
                  <button
                    key={spec.id}
                    type="button"
                    disabled={streaming}
                    onClick={() => setSelectedPresetId(spec.id)}
                    className={`text-left p-3 rounded-lg border transition-colors ${
                      selectedPresetId === spec.id
                        ? 'border-emerald-600 bg-white ring-1 ring-emerald-600/20'
                        : 'border-slate-200 bg-white/70 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase font-semibold text-emerald-700">
                        {spec.provider}
                      </span>
                      <span className="text-[11px] font-mono text-slate-600">
                        {spec.totalRowsLabel}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 mt-1">{spec.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                      {spec.description}
                    </div>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200/80">
                <div className="flex items-center gap-3">
                  {activeSpec?.type === 'hf_paginated' ? (
                    <>
                      <label className="text-xs font-medium text-slate-600">
                        Rows to Fetch (100/batch):
                      </label>
                      <select
                        value={datasetBatches}
                        disabled={streaming}
                        onChange={(e) => setDatasetBatches(Number(e.target.value))}
                        className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                      >
                        <option value={5}>500 rows (5 batches)</option>
                        <option value={10}>1,000 rows (10 batches)</option>
                        <option value={20}>2,000 rows (20 batches)</option>
                        <option value={30}>3,000 rows / Full BanglaMedQA (30 batches)</option>
                      </select>
                    </>
                  ) : activeSpec?.type === 'direct_url_list' ? (
                    <span className="text-xs text-slate-600">
                      Downloads full direct CDN dataset file(s) with zero API rate limits.
                    </span>
                  ) : (
                    <span className="text-xs text-slate-600">
                      Imports all 13 SSC & HSC Science CSV files (12,086 MCQs) automatically.
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={streaming}
                  onClick={runOpenDatasetBulk}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {streaming ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Database className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {streaming
                      ? 'Importing Batches...'
                      : `Bulk Import ${activeSpec?.name.split('(')[0].trim()}`}
                  </span>
                </button>
              </div>
            </div>

            {/* Single Custom Feed URL or File Upload */}
            <div className="space-y-3 pt-1">
              <div className="text-xs font-semibold text-slate-700">
                Or Import Custom JSON / JSONL / CSV URL or Local File
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                <div className="lg:col-span-2">
                  <input
                    type="url"
                    value={feedUrl}
                    onChange={(e) => setFeedUrl(e.target.value)}
                    placeholder="https://raw.githubusercontent.com/.../questions.csv"
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={feedCategory}
                    onChange={(e) => setFeedCategory(e.target.value as ExamCategory)}
                    className="w-full px-2.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  >
                    {EXAM_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortLabel}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={feedSubject}
                    onChange={(e) => setFeedSubject(e.target.value)}
                    placeholder="Default Subject"
                    className="w-full px-2.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                  <textarea
                    rows={3}
                    value={feedRaw}
                    onChange={(e) => setFeedRaw(e.target.value)}
                    placeholder='Paste JSON, JSONL, or CSV rows here...'
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <label className="flex flex-col items-center justify-center h-[78px] border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors p-3 text-center">
                  <Upload className="w-4 h-4 text-slate-400 mb-1" />
                  <span className="text-xs font-medium text-slate-700">
                    Upload .json, .jsonl, or .csv
                  </span>
                  <input
                    type="file"
                    accept=".json,.jsonl,.csv,.txt"
                    onChange={handleDatasetFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={runFeedImport}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-60 transition-colors"
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Database className="w-3.5 h-3.5" />
                  )}
                  <span>{busy ? 'Importing...' : 'Import Custom Feed'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Multi-Page Domain Crawler (up to 100 pages) */}
        {activeTab === 'site_crawl' && (
          <div className="space-y-4">
            <div>
              <div className="text-xs font-medium text-slate-600 mb-2">
                Verified BD Sitemaps & Paginated Archives (Click to Load)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {KNOWN_BD_SOURCES.map((src) => (
                  <button
                    key={src.url}
                    type="button"
                    onClick={() => {
                      setSiteUrl(src.url);
                      setSiteHintLevel(src.category);
                      setMaxPages(src.pages);
                    }}
                    className={`text-left p-3 rounded-lg border transition-colors ${
                      siteUrl === src.url
                        ? 'border-emerald-600 bg-emerald-50/50'
                        : 'border-slate-200 bg-slate-50/40 hover:bg-slate-100/70'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900">{src.name}</div>
                    <div className="text-[11px] font-mono text-emerald-700 truncate">{src.url}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">{src.scope}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-2">
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Target Website / Sitemap / Paginated URL
                </label>
                <input
                  type="url"
                  value={siteUrl}
                  onChange={(e) => setSiteUrl(e.target.value)}
                  placeholder="https://ourschool.bd/explore"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Exam Category Hint
                </label>
                <select
                  value={siteHintLevel}
                  onChange={(e) => setSiteHintLevel(e.target.value as ExamCategory | 'AUTO')}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                >
                  <option value="AUTO">Auto-Detect</option>
                  {EXAM_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Max Pages (1–100)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={singlePreviewMode}
                  value={maxPages}
                  onChange={(e) => setMaxPages(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:opacity-50"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={singlePreviewMode}
                    onChange={(e) => setSinglePreviewMode(e.target.checked)}
                    className="w-4 h-4 accent-emerald-700 rounded"
                  />
                  <span>Single page preview before saving</span>
                </label>
                <input
                  type="text"
                  value={siteHintSubject}
                  onChange={(e) => setSiteHintSubject(e.target.value)}
                  placeholder="Subject hint (optional)"
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>

              <button
                type="button"
                disabled={streaming || busy}
                onClick={runSiteCrawl}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {streaming || busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Globe className="w-4 h-4" />
                )}
                <span>
                  {singlePreviewMode
                    ? busy
                      ? 'Scraping URL...'
                      : 'Scrape Single Page'
                    : streaming
                      ? 'Crawling with 5x Workers...'
                      : `Crawl & Auto-Save (${maxPages} Pages)`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 4: Web Search & Scrape */}
        {activeTab === 'deep_crawl' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {EXAM_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  disabled={streaming}
                  onClick={() => handleCategorySwitch(cat.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    crawlCategory === cat.id
                      ? 'bg-emerald-700 border-emerald-700 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Board / University / Unit
                </label>
                <select
                  value={crawlBoard}
                  onChange={(e) => setCrawlBoard(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                >
                  {BOARDS_AND_INSTITUTIONS[crawlCategory].map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Subject</label>
                <select
                  value={crawlSubject}
                  onChange={(e) => setCrawlSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                >
                  {SUBJECTS_BY_CATEGORY[crawlCategory].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Year</label>
                <select
                  value={crawlYear}
                  onChange={(e) => setCrawlYear(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                >
                  {EXAM_YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  External Sites to Scrape
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maxSites}
                  onChange={(e) => setMaxSites(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Custom Search Query Override (Optional)
                </label>
                <input
                  type="text"
                  value={customQuery}
                  onChange={(e) => setCustomQuery(e.target.value)}
                  placeholder="e.g., HSC Physics Dhaka Board 2024 CQ MCQ solution"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Format</label>
                <select
                  value={crawlType}
                  onChange={(e) => setCrawlType(e.target.value as QuestionType | 'BOTH')}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                >
                  <option value="BOTH">All Formats (MCQ/CQ/Written)</option>
                  <option value="MCQ">MCQ Only</option>
                  <option value="CQ">CQ Only</option>
                  <option value="Written">Written Only</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={streaming}
                onClick={runDeepWebCrawl}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {streaming ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Radar className="w-4 h-4" />
                )}
                <span>{streaming ? 'Crawling External Sites...' : 'Discover & Scrape Websites'}</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 5: Paste Text / Scan Paper Image */}
        {activeTab === 'raw' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Category Hint
                </label>
                <select
                  value={rawHintLevel}
                  onChange={(e) => setRawHintLevel(e.target.value as ExamCategory | 'AUTO')}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                >
                  <option value="AUTO">Auto-Detect</option>
                  {EXAM_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Subject Hint (Optional)
                </label>
                <input
                  type="text"
                  value={rawHintSubject}
                  onChange={(e) => setRawHintSubject(e.target.value)}
                  placeholder="e.g., Chemistry 2nd Paper"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Paste Raw Questions, Chorcha/PDF Copy, or HTML Snippet
                </label>
                <textarea
                  rows={6}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="১। নিচের কোনটি ভেক্টর রাশি? (ক) কাজ (খ) ক্ষমতা (গ) বেগ (ঘ) শক্তি..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Or Upload Question Paper Photo
                </label>
                <label className="flex flex-col items-center justify-center h-[146px] border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors p-4 text-center">
                  {imagePreview ? (
                    <div className="space-y-1.5">
                      <img
                        src={imagePreview}
                        alt="Question paper preview"
                        className="max-h-20 mx-auto rounded border border-slate-200 object-contain"
                      />
                      <span className="text-xs text-emerald-700 font-medium block">
                        Image ready · Click to replace
                      </span>
                    </div>
                  ) : (
                    <>
                      <Upload className="w-5 h-5 text-slate-400 mb-2" />
                      <span className="text-xs font-medium text-slate-700">
                        Upload JPG / PNG / WebP
                      </span>
                      <span className="text-xs text-slate-400 mt-0.5">
                        Extracts Bangla & English OCR
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={runRawParse}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                <span>{busy ? 'Parsing Content...' : 'Parse & Extract Questions'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Live Crawl Progress & Log */}
        {(streaming || crawlLogs.length > 0) && (
          <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                {streaming ? 'Concurrent Harvester Running' : 'Harvest Log'}
              </span>
              {progress.total > 0 && (
                <span className="font-mono tabular-nums text-slate-600">
                  {progress.current} / {progress.total} batches
                </span>
              )}
            </div>

            {progress.total > 0 && (
              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.round((progress.current / progress.total) * 100))}%`,
                  }}
                />
              </div>
            )}

            <div className="max-h-60 overflow-y-auto divide-y divide-slate-200/70 text-xs">
              {crawlLogs.map((log) => (
                <div key={log.id} className="py-2 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    {log.type === 'page_done' || log.type === 'complete' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                    ) : log.type === 'page_error' || log.type === 'error' ? (
                      <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-slate-800 break-words">{log.message}</div>
                      {log.url && (
                        <a
                          href={log.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-[11px] text-emerald-700 hover:underline truncate block"
                        >
                          {log.url}
                        </a>
                      )}
                    </div>
                  </div>
                  {typeof log.savedCount === 'number' && (
                    <span className="font-mono tabular-nums font-semibold text-emerald-700 shrink-0">
                      +{log.savedCount}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Feedback Banner */}
        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}
        {statusMsg && !error && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Extracted Drafts Staging Area */}
      {drafts.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl px-5 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Extracted Question Preview ({drafts.length})
              </h3>
              <p className="text-xs text-slate-500">
                Inspect extracted questions and save them permanently to your Spreadsheet Bank.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDrafts([])}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
              >
                Discard All
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveDrafts}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save {drafts.length} to Spreadsheet</span>
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {drafts.map((draft, idx) => (
              <div key={idx} className="relative">
                <QuestionCard
                  question={{
                    ...draft,
                    id: `draft-${idx}`,
                    createdAt: new Date().toISOString(),
                  }}
                  index={idx}
                  compact
                />
                <button
                  type="button"
                  onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute top-4 right-4 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-red-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
