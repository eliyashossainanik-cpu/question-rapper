import { useCallback, useEffect, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import type {
  CoverageMatrix,
  ExamCategory,
  QuestionItem,
  QuestionStats,
} from './types/question';
import { QuestionBankView } from './components/QuestionBankView';
import { ScraperView } from './components/ScraperView';
import { DatasetView } from './components/DatasetView';
import { SourceDirectoryView, type ScraperLaunchIntent } from './components/SourceDirectoryView';
import { exportQuestionsDownload } from './utils/exportClient';

type AppView = 'collector' | 'sources' | 'records' | 'export';

export default function App() {
  const [view, setView] = useState<AppView>('collector');
  const [scraperPreset, setScraperPreset] = useState<ExamCategory | undefined>(undefined);
  const [launchIntent, setLaunchIntent] = useState<ScraperLaunchIntent | null>(null);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [stats, setStats] = useState<QuestionStats | null>(null);
  const [coverageMatrix, setCoverageMatrix] = useState<CoverageMatrix | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [qRes, sRes, cRes] = await Promise.all([
        fetch('/api/questions?limit=2500'),
        fetch('/api/stats'),
        fetch('/api/coverage-matrix'),
      ]);
      if (qRes.ok) {
        const qData = await qRes.json();
        setQuestions(Array.isArray(qData.questions) ? qData.questions : []);
      }
      if (sRes.ok) {
        const sData = await sRes.json();
        setStats(sData);
      }
      if (cRes.ok) {
        const cData = await cRes.json();
        setCoverageMatrix(cData);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/questions/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await loadData();
    }
  };

  const handleToggleVerify = async (id: string, verified: boolean) => {
    const res = await fetch(`/api/questions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verified }),
    });
    if (res.ok) {
      await loadData();
    }
  };

  const goToCollector = (preset?: ExamCategory) => {
    setScraperPreset(preset);
    setView('collector');
  };

  const handleLaunchFromDirectory = (intent: Omit<ScraperLaunchIntent, 'nonce'>) => {
    setLaunchIntent({ ...intent, nonce: Date.now() });
    setView('collector');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setView('collector')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            BoardBank BD
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
            <button
              type="button"
              onClick={() => setView('collector')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                view === 'collector'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Scraper Engine
            </button>
            <button
              type="button"
              onClick={() => setView('sources')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                view === 'sources'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              All Source Links
            </button>
            <button
              type="button"
              onClick={() => setView('records')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                view === 'records'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Spreadsheet ({stats?.total ?? questions.length})
            </button>
            <button
              type="button"
              onClick={() => setView('export')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                view === 'export'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Coverage & Export
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0 hidden sm:block">
            <button
              type="button"
              onClick={() => void exportQuestionsDownload('xlsx', { useServer: true })}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download .xlsx</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {view === 'collector' && (
          <ScraperView
            initialCategory={scraperPreset}
            launchIntent={launchIntent}
            stats={stats}
            questions={questions}
            onQuestionsSaved={loadData}
            onViewRecords={() => setView('records')}
            onOpenSources={() => setView('sources')}
          />
        )}

        {view === 'sources' && (
          <SourceDirectoryView onLaunchScrape={handleLaunchFromDirectory} />
        )}

        {view === 'records' && (
          <QuestionBankView
            questions={questions}
            stats={stats}
            loading={loading}
            onDelete={handleDelete}
            onToggleVerify={handleToggleVerify}
            onGoToScraper={goToCollector}
          />
        )}

        {view === 'export' && (
          <DatasetView
            stats={stats}
            coverageMatrix={coverageMatrix}
            questions={questions}
            onGoToScraper={goToCollector}
          />
        )}
      </main>
    </div>
  );
}
