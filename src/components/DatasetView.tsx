import { useState } from 'react';
import { Check, Copy, Download, FileSpreadsheet, Plus } from 'lucide-react';
import type { ExamCategory, QuestionItem, QuestionStats } from '../types/question';
import { BATCH_LEVELS, DEPARTMENTS, EXAM_CATEGORIES } from '../types/question';

interface DatasetViewProps {
  stats: QuestionStats | null;
  questions: QuestionItem[];
  onGoToScraper: (category: ExamCategory) => void;
}

export function DatasetView({ stats, questions, onGoToScraper }: DatasetViewProps) {
  const [copied, setCopied] = useState(false);

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(questions, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-6">
      {/* Ready-to-Use Exports for Spreadsheet & App */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Export Organized Question Bank & Spreadsheets
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Multi-sheet Excel (.xlsx) workbook grouped by Batch + Department (HSC/SSC x Science,
              Arts, Commerce, Common), plus CSV, JSON, SQL, and TypeScript.
            </p>
          </div>

          <button
            type="button"
            onClick={copyJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copied ? 'Copied Full JSON' : `Copy All ${questions.length} JSON`}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <a
            href="/api/export?format=xlsx"
            className="p-4 rounded-xl border-2 border-emerald-600 bg-emerald-50/40 hover:bg-emerald-50 transition-colors block"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-emerald-900">Excel (.xlsx)</span>
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="text-xs text-emerald-800/80 mt-1">
              Multi-tab sheets by Batch + Dept + All Source Links
            </p>
          </a>

          <a
            href="/api/export?format=csv"
            className="p-4 rounded-xl border border-slate-200 hover:border-emerald-600 bg-slate-50/50 hover:bg-emerald-50/30 transition-colors block"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">CSV Sheet</span>
              <Download className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Sorted by Batch · Dept · Subject · Year (20xx)
            </p>
          </a>

          <a
            href="/api/export?format=json"
            className="p-4 rounded-xl border border-slate-200 hover:border-emerald-600 bg-slate-50/50 hover:bg-emerald-50/30 transition-colors block"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">JSON Dataset</span>
              <Download className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="text-xs text-slate-500 mt-1">
              For MongoDB, Firebase, Node.js, or React state
            </p>
          </a>

          <a
            href="/api/export?format=sql"
            className="p-4 rounded-xl border border-slate-200 hover:border-emerald-600 bg-slate-50/50 hover:bg-emerald-50/30 transition-colors block"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">SQL Inserts</span>
              <Download className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Includes batch, department, subject & exam_year columns
            </p>
          </a>

          <a
            href="/api/export?format=ts"
            className="p-4 rounded-xl border border-slate-200 hover:border-emerald-600 bg-slate-50/50 hover:bg-emerald-50/30 transition-colors block"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">TypeScript</span>
              <Download className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Typed export const QUESTION_BANK for Next.js / Vite
            </p>
          </a>
        </div>
      </div>

      {/* Organized by Batch & Department */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">By Batch (HSC & SSC)</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {stats?.total ?? questions.length} total
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {BATCH_LEVELS.map((b) => {
              const count = stats?.byBatch?.[b.id] ?? 0;
              return (
                <div
                  key={b.id}
                  className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{b.label}</div>
                    <div className="text-xs font-mono tabular-nums text-slate-500">{count} rows</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/export?format=xlsx&batch=${b.id}`}
                      className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors"
                    >
                      XLSX
                    </a>
                    <a
                      href={`/api/export?format=csv&batch=${b.id}`}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                    >
                      CSV
                    </a>
                    <a
                      href={`/api/export?format=json&batch=${b.id}`}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                    >
                      JSON
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              By Department (Science / Arts / Commerce)
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {stats?.total ?? questions.length} total
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {DEPARTMENTS.map((d) => {
              const count = stats?.byDepartment?.[d.id] ?? 0;
              return (
                <div
                  key={d.id}
                  className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{d.label}</div>
                    <div className="text-xs font-mono tabular-nums text-slate-500">{count} rows</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/export?format=xlsx&department=${d.id}`}
                      className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors"
                    >
                      XLSX
                    </a>
                    <a
                      href={`/api/export?format=csv&department=${d.id}`}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                    >
                      CSV
                    </a>
                    <a
                      href={`/api/export?format=json&department=${d.id}`}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                    >
                      JSON
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Coverage Matrix & Per-Category Export */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Collected Coverage by Exam Track
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Download per-track Excel/JSON/SQL files or scrape more pages for any category.
            </p>
          </div>
          <span className="text-sm font-mono tabular-nums font-semibold text-slate-800">
            Total: {stats?.total ?? questions.length} questions
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {EXAM_CATEGORIES.map((cat) => {
            const count = stats?.byCategory?.[cat.id] ?? 0;
            return (
              <div
                key={cat.id}
                className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">{cat.label}</div>
                  <div className="text-xs text-slate-500">{cat.description}</div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 mr-2">
                    {count} rows
                  </span>
                  <a
                    href={`/api/export?format=xlsx&level=${cat.id}`}
                    className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors"
                  >
                    XLSX
                  </a>
                  <a
                    href={`/api/export?format=json&level=${cat.id}`}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                  >
                    JSON
                  </a>
                  <a
                    href={`/api/export?format=sql&level=${cat.id}`}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                  >
                    SQL
                  </a>
                  <button
                    type="button"
                    onClick={() => onGoToScraper(cat.id)}
                    className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Scrape More</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live REST API Reference */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h3 className="text-base font-semibold text-slate-900">Direct API Endpoints</h3>
        <p className="text-xs text-slate-500">
          Fetch JSON/Excel directly from your external app or trigger automated harvests:
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-emerald-700 font-semibold">GET</span> /api/export?format=xlsx&batch=HSC&department=Science
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-emerald-700 font-semibold">GET</span> /api/questions?batch=SSC&department=Arts
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-slate-700 font-semibold">POST</span> /api/mega-harvest (1-Click 5k–15k+ SSE)
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-slate-700 font-semibold">POST</span> /api/questions/dedupe (Zero-Duplicate Sync)
          </div>
        </div>
      </div>
    </div>
  );
}
