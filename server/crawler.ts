import { GoogleGenAI } from '@google/genai';
import * as cheerio from 'cheerio';
import { OPEN_DATASET_SPECS } from '../src/data/sourceRegistry.ts';
import type {
  BatchLevel,
  Department,
  ExamCategory,
  QuestionItem,
  QuestionType,
} from '../src/types/question.ts';
import { scrapeUrlQuestions, validatePublicUrl, type ScrapeHints } from './scraper.ts';
import { getQuestionStats, saveQuestions } from './store.ts';
import { inferDepartment } from './taxonomy.ts';

export interface CrawlEvent {
  type: 'status' | 'links_discovered' | 'page_done' | 'page_error' | 'complete' | 'error';
  message: string;
  url?: string;
  pageIndex?: number;
  totalPages?: number;
  extractedCount?: number;
  savedCount?: number;
  skippedCount?: number;
  totalBankCount?: number;
  urls?: string[];
}

type DraftQuestion = Omit<QuestionItem, 'id' | 'createdAt'>;

const EXAM_LINK_KEYWORDS = [
  'question',
  'mcq',
  'cq',
  'board',
  'hsc',
  'ssc',
  'medical',
  'mbbs',
  'buet',
  'engineering',
  'ckruet',
  'dhaka',
  'du-',
  'rajshahi',
  'chattogram',
  'agri',
  'gst',
  'admission',
  'physics',
  'chemistry',
  'biology',
  'math',
  'ict',
  'bangla',
  'english',
  'page=',
  'chapter',
  'model-test',
  'bank',
  'প্রশ্ন',
  'বোর্ড',
  'সৃজনশীল',
];

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  options?: { signal?: AbortSignal; shouldStop?: () => boolean }
): Promise<void> {
  let cursor = 0;
  const workerCount = Math.min(Math.max(concurrency, 1), items.length || 1);
  const runners = Array.from({ length: workerCount }, async () => {
    while (cursor < items.length) {
      if (options?.signal?.aborted || options?.shouldStop?.()) return;
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

function scoreLinkRelevance(urlStr: string, anchorText: string): number {
  const hay = `${urlStr} ${anchorText}`.toLowerCase();
  if (
    /\.(jpg|jpeg|png|gif|webp|svg|css|js|ico|woff|woff2|mp4|mp3|zip)(\?|$)/i.test(urlStr) ||
    hay.includes('login') ||
    hay.includes('register') ||
    hay.includes('signup') ||
    hay.includes('privacy') ||
    hay.includes('terms') ||
    hay.includes('contact')
  ) {
    return -10;
  }
  let score = 0;
  for (const kw of EXAM_LINK_KEYWORDS) {
    if (hay.includes(kw)) score += 2;
  }
  return score;
}

async function fetchTextSafe(url: string, timeoutMs = 12000): Promise<{ text: string; finalUrl: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'bn-BD,bn;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    return { text, finalUrl: res.url || url };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchSitemapLocs(origin: string): Promise<string[]> {
  try {
    const { text } = await fetchTextSafe(`${origin}/sitemap.xml`, 10000);
    return [...text.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].trim());
  } catch {
    return [];
  }
}

function discoverChildUrls(startUrl: URL, html: string, maxPages: number): string[] {
  const $ = cheerio.load(html);
  const candidates = new Map<string, number>();

  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (!href) return;
    try {
      const resolved = new URL(href, startUrl.toString());
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
      if (resolved.hostname !== startUrl.hostname) return;
      resolved.hash = '';
      const normalized = resolved.toString();
      if (normalized === startUrl.toString()) return;

      const anchorText = $(el).text().trim();
      const score = scoreLinkRelevance(normalized, anchorText);
      if (score >= 0) {
        const existing = candidates.get(normalized) ?? -1;
        if (score > existing) candidates.set(normalized, score);
      }
    } catch {
      // ignore malformed href
    }
  });

  return Array.from(candidates.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, Math.max(0, maxPages - 1))
    .map(([u]) => u);
}

export async function crawlSiteMultiPage(
  params: {
    startUrl: string;
    maxPages?: number;
    hints?: ScrapeHints;
  },
  onEvent: (ev: CrawlEvent) => void
): Promise<void> {
  const start = validatePublicUrl(params.startUrl);
  const maxPages = Math.min(Math.max(params.maxPages ?? 10, 1), 100);

  onEvent({
    type: 'status',
    message: `Discovering pages & sitemaps on ${start.hostname}...`,
    url: start.toString(),
  });

  const queue: string[] = [];
  const pushUnique = (u: string) => {
    if (queue.length < maxPages && !queue.includes(u)) queue.push(u);
  };

  const host = start.hostname.toLowerCase();

  // Domain-smart discovery for maximum yield
  if (maxPages > 1 && host.includes('sattacademy.com') && start.pathname.includes('/ques-bank/')) {
    const base = `${start.origin}${start.pathname}`;
    for (let p = 1; p <= maxPages; p++) {
      pushUnique(p === 1 ? base : `${base}?page=${p}`);
    }
  } else if (maxPages > 1 && host.includes('ourschool.bd')) {
    const locs = await fetchSitemapLocs(start.origin);
    const decodedStart = decodeURIComponent(start.pathname);
    const trackSeg = decodedStart.split('/').filter(Boolean)[1]; // e.g. "HSC Exams", "SSC Exams", "Varsity Ka"
    const matching = locs.filter((u) => {
      if (!u.includes('/explore/')) return false;
      const segs = new URL(u).pathname.split('/').filter(Boolean);
      if (segs.length < 4) return false;
      if (trackSeg && decodedStart !== '/explore') {
        return decodeURIComponent(u).includes(`/${trackSeg}/`);
      }
      return true;
    });
    if (start.pathname.split('/').filter(Boolean).length >= 4) {
      pushUnique(start.toString());
    }
    for (const u of matching) pushUnique(u);
  } else if (maxPages > 1 && host.includes('obhyash.com')) {
    const locs = await fetchSitemapLocs(start.origin);
    const isSsc = start.pathname.includes('/ssc');
    const isHsc = start.pathname.includes('/hsc');
    const matching = locs.filter((u) => {
      const segs = new URL(u).pathname.split('/').filter(Boolean);
      if (segs[0] !== 'question-bank' || segs.length < 4) return false;
      if (isSsc) return segs[1] === 'ssc';
      if (isHsc) return segs[1] === 'hsc';
      return true;
    });
    if (start.pathname.split('/').filter(Boolean).length >= 4) {
      pushUnique(start.toString());
    }
    for (const u of matching) pushUnique(u);
  } else if (maxPages > 1 && host.includes('lessonkits.com')) {
    const locs = await fetchSitemapLocs(start.origin);
    const isSsc = start.pathname.includes('/ssc');
    const isHsc = start.pathname.includes('/hsc');
    const matching = locs.filter((u) => {
      if (!u.includes('/blog/post/')) return false;
      if (isSsc) return /\/ssc-/i.test(u);
      if (isHsc) return /\/hsc-/i.test(u);
      return /\/(hsc|ssc)-/i.test(u);
    });
    for (const u of matching) pushUnique(u);
  }

  // Fallback HTML link + sitemap discovery for general / Proborton URLs
  if (queue.length === 0) {
    pushUnique(start.toString());
    if (maxPages > 1) {
      try {
        const { text: html } = await fetchTextSafe(start.toString());
        const children = discoverChildUrls(start, html, maxPages);
        for (const c of children) pushUnique(c);
      } catch {
        // ignore HTML discovery error
      }
    }
  }

  onEvent({
    type: 'links_discovered',
    message: `Queued ${queue.length} target page${queue.length > 1 ? 's' : ''} (scraping with 5x concurrency)...`,
    urls: queue,
    totalPages: queue.length,
  });

  let completedCount = 0;
  let totalExtracted = 0;
  let totalSaved = 0;
  let totalSkipped = 0;

  await runWithConcurrency(queue, 5, async (pageUrl) => {
    try {
      const result = await scrapeUrlQuestions(pageUrl, params.hints);
      let savedCount = 0;
      let skippedCount = 0;

      if (result.questions.length > 0) {
        const saved = saveQuestions(result.questions);
        savedCount = saved.added.length;
        skippedCount = saved.skippedDuplicates;
      }

      totalExtracted += result.questions.length;
      totalSaved += savedCount;
      totalSkipped += skippedCount;
      completedCount += 1;

      onEvent({
        type: 'page_done',
        message: `${result.pageTitle}: extracted ${result.questions.length} (+${savedCount} new)`,
        url: pageUrl,
        pageIndex: completedCount,
        totalPages: queue.length,
        extractedCount: result.questions.length,
        savedCount,
        skippedCount,
      });
    } catch (err) {
      completedCount += 1;
      onEvent({
        type: 'page_error',
        message: err instanceof Error ? err.message : 'Failed to scrape page',
        url: pageUrl,
        pageIndex: completedCount,
        totalPages: queue.length,
      });
    }
  });

  onEvent({
    type: 'complete',
    message: `Finished! Saved +${totalSaved} new questions (${totalExtracted} extracted, ${totalSkipped} duplicates skipped).`,
    extractedCount: totalExtracted,
    savedCount: totalSaved,
    skippedCount: totalSkipped,
  });
}

async function resolveRedirectUrl(rawUrl: string): Promise<string | null> {
  try {
    const parsed = validatePublicUrl(rawUrl);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        },
      });
      const resolved = res.url || parsed.toString();
      validatePublicUrl(resolved);
      return resolved;
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return null;
  }
}

export async function deepCrawlWebSources(
  params: {
    level: ExamCategory;
    subject: string;
    board?: string;
    year?: number;
    type?: QuestionType | 'BOTH';
    customQuery?: string;
    maxSites?: number;
  },
  onEvent: (ev: CrawlEvent) => void
): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const maxSites = Math.min(Math.max(params.maxSites ?? 5, 1), 10);
  const queryText =
    params.customQuery?.trim() ||
    `Bangladesh ${params.level} ${params.subject} ${params.board || ''} ${params.year || ''} question bank MCQ CQ with solution`;

  onEvent({
    type: 'status',
    message: `Searching the web for public question bank pages (${queryText})...`,
  });

  const searchRes = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Find real, publicly accessible Bangladeshi educational web pages that list actual past exam questions and answers for: ${queryText}. List the specific question pages and topics found.`,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const chunks = searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const rawUris: string[] = [];
  for (const chunk of chunks) {
    const uri = (chunk as { web?: { uri?: string } }).web?.uri;
    if (uri && !rawUris.includes(uri)) {
      rawUris.push(uri);
    }
  }

  if (rawUris.length === 0) {
    throw new Error('No external web sources were returned for that query. Try a broader subject or category.');
  }

  onEvent({
    type: 'status',
    message: `Found ${rawUris.length} web citations. Resolving direct source URLs...`,
  });

  const targetUrls: string[] = [];
  for (const uri of rawUris.slice(0, maxSites + 3)) {
    if (targetUrls.length >= maxSites) break;
    const resolved = await resolveRedirectUrl(uri);
    if (resolved && !targetUrls.includes(resolved)) {
      targetUrls.push(resolved);
    }
  }

  if (targetUrls.length === 0) {
    throw new Error('Could not resolve accessible source URLs from search results.');
  }

  onEvent({
    type: 'links_discovered',
    message: `Scraping ${targetUrls.length} external website${targetUrls.length > 1 ? 's' : ''}...`,
    urls: targetUrls,
    totalPages: targetUrls.length,
  });

  let completed = 0;
  let totalExtracted = 0;
  let totalSaved = 0;
  let totalSkipped = 0;

  await runWithConcurrency(targetUrls, 3, async (siteUrl) => {
    try {
      const scraped = await scrapeUrlQuestions(siteUrl, {
        level: params.level,
        subject: params.subject,
        board: params.board,
        year: params.year,
        type: params.type,
      });

      let savedCount = 0;
      let skippedCount = 0;
      if (scraped.questions.length > 0) {
        const saved = saveQuestions(scraped.questions);
        savedCount = saved.added.length;
        skippedCount = saved.skippedDuplicates;
      }

      totalExtracted += scraped.questions.length;
      totalSaved += savedCount;
      totalSkipped += skippedCount;
      completed += 1;

      onEvent({
        type: 'page_done',
        message: `${scraped.pageTitle}: extracted ${scraped.questions.length} (+${savedCount} saved)`,
        url: siteUrl,
        pageIndex: completed,
        totalPages: targetUrls.length,
        extractedCount: scraped.questions.length,
        savedCount,
        skippedCount,
      });
    } catch (err) {
      completed += 1;
      onEvent({
        type: 'page_error',
        message: err instanceof Error ? err.message : 'Source blocked or unreadable',
        url: siteUrl,
        pageIndex: completed,
        totalPages: targetUrls.length,
      });
    }
  });

  onEvent({
    type: 'complete',
    message: `Multi-source web crawl complete: +${totalSaved} new questions added from external websites.`,
    extractedCount: totalExtracted,
    savedCount: totalSaved,
    skippedCount: totalSkipped,
  });
}

function parseCsvRows(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === '"') {
      if (inQuotes && content[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(cell.trim());
      cell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && content[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

function mapExternalRecord(
  rawInput: Record<string, unknown>,
  defaultCategory: ExamCategory,
  defaultSubject: string,
  sourceUrl?: string
): DraftQuestion | null {
  const raw =
    rawInput.row && typeof rawInput.row === 'object' && !Array.isArray(rawInput.row)
      ? (rawInput.row as Record<string, unknown>)
      : rawInput;

  const questionText = String(
    raw.questionText ??
      raw.question ??
      raw['Bengali Question'] ??
      raw['English Question'] ??
      raw.prompt ??
      raw.ques ??
      raw.title ??
      ''
  ).trim();
  const stem = String(raw.stem ?? raw.uddipok ?? raw.passage ?? '').trim();

  let options: string[] = [];
  if (Array.isArray(raw.options)) {
    options = raw.options.map((o) => String(o ?? '').trim()).filter(Boolean);
  } else if (Array.isArray(raw.choices)) {
    options = raw.choices.map((o) => String(o ?? '').trim()).filter(Boolean);
  } else {
    const keys = [
      ['options/A', 'options/B', 'options/C', 'options/D'],
      ['A Bn', 'B Bn', 'C Bn', 'D Bn'],
      ['A', 'B', 'C', 'D'],
      ['opa', 'opb', 'opc', 'opd'],
      ['optionA', 'optionB', 'optionC', 'optionD'],
      ['option_a', 'option_b', 'option_c', 'option_d'],
      ['a', 'b', 'c', 'd'],
      ['opt1', 'opt2', 'opt3', 'opt4'],
    ];
    for (const group of keys) {
      const vals = group.map((k) => String(raw[k] ?? '').trim()).filter(Boolean);
      if (vals.length >= 2) {
        options = vals;
        break;
      }
    }
  }

  const levelRaw = String(
    raw.level ?? raw.category ?? raw.exam ?? raw.exam_name ?? defaultCategory
  ).toUpperCase();
  let level: ExamCategory = defaultCategory;
  if (
    levelRaw.includes('MED') ||
    levelRaw.includes('MBBS') ||
    levelRaw.includes('MAT') ||
    levelRaw.includes('DAT') ||
    levelRaw.includes('AFMC')
  )
    level = 'Medical';
  else if (levelRaw.includes('ENG') || levelRaw.includes('BUET') || levelRaw.includes('CKRUET'))
    level = 'Engineering';
  else if (levelRaw === 'DU' || levelRaw.includes('DHAKA UNI')) level = 'DU';
  else if (levelRaw.includes('RU') || levelRaw.includes('CU')) level = 'RU_CU';
  else if (levelRaw.includes('AGRI')) level = 'Agri';
  else if (levelRaw.includes('GST')) level = 'GST';
  else if (levelRaw.includes('SSC') || levelRaw.includes('10TH')) level = 'SSC';
  else if (levelRaw.includes('HSC') || levelRaw.includes('12TH')) level = 'HSC';

  const subject = String(raw.subject ?? raw.sub ?? defaultSubject).trim() || defaultSubject;
  const board = String(raw.board ?? raw.exam_name ?? raw.institution ?? raw.unit ?? 'All Boards').trim();
  const chapter = String(raw.chapter ?? raw.context ?? raw.topic ?? 'Imported Dataset').trim();
  const yearMatch = `${raw.year ?? ''} ${raw.exam_name ?? ''}`.match(/\b(19\d\d|20\d\d)\b/);
  const year = Number(raw.year) || (yearMatch ? Number(yearMatch[1]) : 2024);

  if (questionText && options.length >= 2) {
    while (options.length < 4) options.push('উপরের কোনোটিই নয়');
    const ansRaw =
      raw.correctOptionIndex ??
      raw.cop ??
      raw.answer ??
      raw['Correct Answer'] ??
      raw.correct ??
      0;
    let correctOptionIndex = 0;
    if (typeof ansRaw === 'number' && ansRaw >= 0 && ansRaw <= 3) {
      correctOptionIndex = ansRaw;
    } else {
      const s = String(ansRaw).trim().toLowerCase();
      if (s === '1' || s === 'a' || s === 'ক' || s === 'opa') correctOptionIndex = 0;
      else if (s === '2' || s === 'b' || s === 'খ' || s === 'opb') correctOptionIndex = 1;
      else if (s === '3' || s === 'c' || s === 'গ' || s === 'opc') correctOptionIndex = 2;
      else if (s === '4' || s === 'd' || s === 'ঘ' || s === 'opd') correctOptionIndex = 3;
      else {
        const matchIdx = options.findIndex((o) => o.toLowerCase() === s);
        if (matchIdx >= 0) correctOptionIndex = matchIdx;
      }
    }

    return {
      level,
      type: 'MCQ',
      subject,
      chapter,
      board,
      year,
      questionText,
      options: options.slice(0, 4),
      correctOptionIndex,
      explanation: String(raw.explanation ?? raw.exp ?? raw.solution ?? '').trim() || undefined,
      sourceType: 'url_scrape',
      sourceUrl,
      sourceTitle: sourceUrl ? new URL(sourceUrl).hostname : 'External Dataset Import',
      verified: false,
    };
  }

  if (stem && Array.isArray(raw.subQuestions)) {
    return {
      level,
      type: 'CQ',
      subject,
      chapter,
      board,
      year,
      stem,
      subQuestions: raw.subQuestions as QuestionItem['subQuestions'],
      sourceType: 'url_scrape',
      sourceUrl,
      sourceTitle: sourceUrl ? new URL(sourceUrl).hostname : 'External Dataset Import',
      verified: false,
    };
  }

  const instruction = String(
    raw.instruction ?? raw.writtenPrompt ?? raw.question ?? raw.prompt ?? ''
  ).trim();
  const response = String(
    raw.response ?? raw.writtenAnswer ?? raw.output ?? raw.answer ?? ''
  ).trim();
  if (instruction && response) {
    return {
      level,
      type: 'Written',
      subject,
      chapter,
      board,
      year,
      writtenPrompt: instruction,
      writtenAnswer: response,
      writtenMarks: Number(raw.writtenMarks) || 5,
      sourceType: 'url_scrape',
      sourceUrl,
      sourceTitle: sourceUrl ? new URL(sourceUrl).hostname : 'External Dataset Import',
      verified: false,
    };
  }

  return null;
}

export async function importDatasetFeed(params: {
  feedUrl?: string;
  rawContent?: string;
  defaultCategory: ExamCategory;
  defaultSubject: string;
}): Promise<{
  parsedCount: number;
  savedCount: number;
  skippedCount: number;
}> {
  let content = params.rawContent?.trim() ?? '';
  let sourceUrl: string | undefined;

  if (params.feedUrl?.trim()) {
    const valid = validatePublicUrl(params.feedUrl.trim());
    sourceUrl = valid.toString();

    let lastStatus = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const res = await fetch(sourceUrl, {
          signal: controller.signal,
          redirect: 'follow',
          headers: { 'User-Agent': 'BoardBankBD/2.0' },
        });
        lastStatus = res.status;
        if (res.status === 429 && attempt === 0) {
          clearTimeout(timeout);
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status} fetching dataset`);
        content = await res.text();
        break;
      } finally {
        clearTimeout(timeout);
      }
    }
    if (!content && lastStatus === 429) {
      throw new Error('HTTP 429 rate-limited by upstream API. Try again in a moment.');
    }
  }

  if (!content) {
    throw new Error('Dataset content is empty.');
  }

  let records: Record<string, unknown>[] = [];
  const trimmed = content.trimStart();

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        records = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const arr = obj.questions ?? obj.data ?? obj.items ?? obj.rows;
        if (Array.isArray(arr)) records = arr;
      }
    } catch {
      records = trimmed
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.startsWith('{'))
        .map((line) => {
          try {
            return JSON.parse(line) as Record<string, unknown>;
          } catch {
            return null;
          }
        })
        .filter((x): x is Record<string, unknown> => x !== null);
    }
  } else if (trimmed.includes('\n') && trimmed.includes(',')) {
    const parsedRows = parseCsvRows(trimmed);
    if (parsedRows.length >= 2) {
      const headers = parsedRows[0];
      for (let i = 1; i < parsedRows.length; i++) {
        const vals = parsedRows[i];
        const row: Record<string, unknown> = {};
        headers.forEach((h, idx) => {
          row[h] = vals[idx] ?? '';
        });
        records.push(row);
      }
    }
  }

  const drafts: DraftQuestion[] = [];
  for (const r of records) {
    const mapped = mapExternalRecord(
      r,
      params.defaultCategory,
      params.defaultSubject,
      sourceUrl
    );
    if (mapped) drafts.push(mapped);
  }

  if (drafts.length === 0) {
    throw new Error(
      'No compatible question rows found. Ensure JSON/JSONL/CSV contains question & options fields.'
    );
  }

  const saved = saveQuestions(drafts);
  return {
    parsedCount: drafts.length,
    savedCount: saved.added.length,
    skippedCount: saved.skippedDuplicates,
  };
}

export async function importOpenDatasetBulk(
  params: {
    presetId: string;
    batches?: number;
  },
  onEvent: (ev: CrawlEvent) => void
): Promise<void> {
  const spec = OPEN_DATASET_SPECS.find((s) => s.id === params.presetId);
  if (!spec) {
    throw new Error(`Unknown dataset preset: ${params.presetId}`);
  }

  const jobs: Array<{ label: string; url: string; category: ExamCategory; subject: string }> = [];

  if ((spec.type === 'github_csv_list' || spec.type === 'direct_url_list') && spec.csvUrls) {
    for (const csv of spec.csvUrls) {
      jobs.push({
        label: csv.label,
        url: csv.url,
        category: csv.category,
        subject: csv.subject,
      });
    }
  } else if (spec.type === 'hf_paginated' && spec.datasetId) {
    const totalBatches = Math.min(Math.max(params.batches ?? 5, 1), 30);
    const split = spec.split || 'train';
    for (let b = 0; b < totalBatches; b++) {
      const offset = b * 100;
      if (spec.maxRowsAvailable && offset >= spec.maxRowsAvailable) break;
      const url = `https://datasets-server.huggingface.co/rows?dataset=${encodeURIComponent(
        spec.datasetId
      )}&config=default&split=${split}&offset=${offset}&length=100`;
      jobs.push({
        label: `${spec.name} (rows ${offset + 1}–${offset + 100})`,
        url,
        category: spec.category,
        subject: spec.subject,
      });
    }
  }

  onEvent({
    type: 'links_discovered',
    message: `Importing ${jobs.length} dataset file/batch${jobs.length > 1 ? 'es' : ''} from ${spec.name}...`,
    urls: jobs.map((j) => j.url),
    totalPages: jobs.length,
  });

  let completed = 0;
  let totalParsed = 0;
  let totalSaved = 0;
  let totalSkipped = 0;

  // Polite concurrency 1 for HF datasets-server API, 3 for CDN CSV/JSONL files
  const concurrency = spec.type === 'hf_paginated' ? 1 : 3;

  await runWithConcurrency(jobs, concurrency, async (job) => {
    try {
      const res = await importDatasetFeed({
        feedUrl: job.url,
        defaultCategory: job.category,
        defaultSubject: job.subject,
      });
      totalParsed += res.parsedCount;
      totalSaved += res.savedCount;
      totalSkipped += res.skippedCount;
      completed += 1;

      onEvent({
        type: 'page_done',
        message: `${job.label}: parsed ${res.parsedCount} (+${res.savedCount} saved)`,
        url: job.url,
        pageIndex: completed,
        totalPages: jobs.length,
        extractedCount: res.parsedCount,
        savedCount: res.savedCount,
        skippedCount: res.skippedCount,
      });
      if (spec.type === 'hf_paginated') {
        await new Promise((r) => setTimeout(r, 900));
      }
    } catch (err) {
      completed += 1;
      onEvent({
        type: 'page_error',
        message: `${job.label}: ${err instanceof Error ? err.message : 'Import error'}`,
        url: job.url,
        pageIndex: completed,
        totalPages: jobs.length,
      });
    }
  });

  onEvent({
    type: 'complete',
    message: `Dataset import finished: +${totalSaved} new questions saved (${totalParsed} parsed, ${totalSkipped} duplicates skipped).`,
    extractedCount: totalParsed,
    savedCount: totalSaved,
    skippedCount: totalSkipped,
  });
}

interface ScrapeJob {
  category: ExamCategory;
  board: string;
  url: string;
  label: string;
}

export async function collectAllVerifiedSources(
  params: {
    categories?: ExamCategory[];
    pagesPerTrack?: number;
    includeOpenDatasets?: boolean;
  },
  onEvent: (ev: CrawlEvent) => void
): Promise<void> {
  const pagesPerTrack = Math.min(Math.max(params.pagesPerTrack ?? 4, 1), 25);
  const selectedCats = new Set<ExamCategory>(
    params.categories && params.categories.length > 0
      ? params.categories
      : ['SSC', 'HSC', 'Medical', 'Engineering', 'DU', 'RU_CU', 'Agri', 'GST']
  );

  onEvent({
    type: 'status',
    message: 'Discovering live chapter sitemaps from OurSchool, Obhyash, Satt Academy & Proborton...',
  });

  // Fetch sitemaps concurrently so we never hardcode brittle dead chapter URLs
  const [ourSchoolLocs, obhyashLocs] = await Promise.all([
    fetchSitemapLocs('https://ourschool.bd'),
    fetchSitemapLocs('https://obhyash.com'),
  ]);

  const ourSchoolByPrefix = (prefix: string) =>
    ourSchoolLocs.filter((u) => {
      const dec = decodeURIComponent(u);
      return dec.includes(`/explore/${prefix}/`) && dec.split('/').filter(Boolean).length >= 4;
    });

  const obhyashByLevel = (lvl: 'ssc' | 'hsc') =>
    obhyashLocs.filter((u) => {
      const segs = new URL(u).pathname.split('/').filter(Boolean);
      return segs[0] === 'question-bank' && segs[1] === lvl && segs.length >= 4;
    });

  const jobs: ScrapeJob[] = [];

  if (selectedCats.has('Medical')) {
    for (let p = 1; p <= pagesPerTrack; p++) {
      jobs.push({
        category: 'Medical',
        board: 'MBBS National Admission',
        url: p === 1 ? 'https://sattacademy.com/ques-bank/mat/mcq' : `https://sattacademy.com/ques-bank/mat/mcq?page=${p}`,
        label: `Satt Academy Medical MAT (p${p})`,
      });
    }
    jobs.push({
      category: 'Medical',
      board: 'BDS Dental Admission',
      url: 'https://sattacademy.com/ques-bank/dat/mcq',
      label: 'Satt Academy Dental DAT',
    });
    jobs.push({
      category: 'Medical',
      board: 'MBBS National Admission',
      url: 'https://proborton.org/question-bank/medical',
      label: 'Proborton Medical',
    });
  }

  if (selectedCats.has('Engineering')) {
    for (let p = 1; p <= Math.min(pagesPerTrack, 10); p++) {
      jobs.push({
        category: 'Engineering',
        board: 'BUET',
        url: p === 1 ? 'https://sattacademy.com/ques-bank/buet/mcq' : `https://sattacademy.com/ques-bank/buet/mcq?page=${p}`,
        label: `Satt Academy BUET (p${p})`,
      });
    }
    jobs.push({
      category: 'Engineering',
      board: 'CKRUET (CUET-KUET-RUET)',
      url: 'https://sattacademy.com/ques-bank/engineering-cluster-admission-test/mcq',
      label: 'Satt Academy CKRUET',
    });
    for (const u of ourSchoolByPrefix('BUET - KUET - CUET - RUET').slice(0, pagesPerTrack)) {
      jobs.push({
        category: 'Engineering',
        board: 'BUET / CKRUET',
        url: u,
        label: 'OurSchool Engineering',
      });
    }
    for (const exam of ['buet/2024', 'buet/2023', 'ckruet/2023'].slice(0, Math.min(pagesPerTrack, 3))) {
      jobs.push({
        category: 'Engineering',
        board: exam.startsWith('buet') ? 'BUET' : 'CKRUET (CUET-KUET-RUET)',
        url: `https://proborton.org/question-bank/${exam}`,
        label: `Proborton ${exam.toUpperCase()}`,
      });
    }
  }

  if (selectedCats.has('DU')) {
    for (let p = 1; p <= pagesPerTrack; p++) {
      jobs.push({
        category: 'DU',
        board: 'DU Ka (Science Unit)',
        url: p === 1 ? 'https://sattacademy.com/ques-bank/dhaka-university/mcq' : `https://sattacademy.com/ques-bank/dhaka-university/mcq?page=${p}`,
        label: `Satt Academy DU (p${p})`,
      });
    }
    for (const u of ourSchoolByPrefix('Varsity Ka').slice(0, pagesPerTrack)) {
      jobs.push({
        category: 'DU',
        board: 'DU Ka (Science Unit)',
        url: u,
        label: 'OurSchool Varsity Ka',
      });
    }
    jobs.push({
      category: 'DU',
      board: 'DU Ka (Science Unit)',
      url: 'https://proborton.org/question-bank/du-a-unit',
      label: 'Proborton DU A-Unit',
    });
  }

  if (selectedCats.has('RU_CU')) {
    for (let p = 1; p <= Math.ceil(pagesPerTrack / 2); p++) {
      jobs.push({
        category: 'RU_CU',
        board: 'Rajshahi University (RU)',
        url: p === 1 ? 'https://sattacademy.com/ques-bank/rajshahi-university/mcq' : `https://sattacademy.com/ques-bank/rajshahi-university/mcq?page=${p}`,
        label: `Satt Academy RU (p${p})`,
      });
      jobs.push({
        category: 'RU_CU',
        board: 'Chattogram University (CU)',
        url: p === 1 ? 'https://sattacademy.com/ques-bank/chittagong-university/mcq' : `https://sattacademy.com/ques-bank/chittagong-university/mcq?page=${p}`,
        label: `Satt Academy CU (p${p})`,
      });
    }
  }

  if (selectedCats.has('Agri')) {
    for (let p = 1; p <= Math.min(pagesPerTrack, 8); p++) {
      jobs.push({
        category: 'Agri',
        board: 'Agri Cluster (Combined)',
        url: p === 1 ? 'https://sattacademy.com/ques-bank/agriculture-cluster-admission-test/mcq' : `https://sattacademy.com/ques-bank/agriculture-cluster-admission-test/mcq?page=${p}`,
        label: `Satt Academy Agri (p${p})`,
      });
    }
    jobs.push({
      category: 'Agri',
      board: 'Agri Cluster (Combined)',
      url: 'https://proborton.org/question-bank/agri-cluster',
      label: 'Proborton Agri Cluster',
    });
  }

  if (selectedCats.has('GST')) {
    for (let p = 1; p <= Math.min(pagesPerTrack, 8); p++) {
      jobs.push({
        category: 'GST',
        board: 'GST Science (A Unit)',
        url: p === 1 ? 'https://sattacademy.com/ques-bank/gucch-biswbidzalygst/mcq' : `https://sattacademy.com/ques-bank/gucch-biswbidzalygst/mcq?page=${p}`,
        label: `Satt Academy GST (p${p})`,
      });
    }
    jobs.push({
      category: 'GST',
      board: 'GST Science (A Unit)',
      url: 'https://proborton.org/question-bank/gst',
      label: 'Proborton GST',
    });
  }

  if (selectedCats.has('HSC')) {
    for (const u of ourSchoolByPrefix('HSC Exams').slice(0, pagesPerTrack)) {
      jobs.push({ category: 'HSC', board: 'All Boards', url: u, label: 'OurSchool HSC Chapter' });
    }
    for (const u of obhyashByLevel('hsc').slice(0, pagesPerTrack)) {
      jobs.push({ category: 'HSC', board: 'All Boards', url: u, label: 'Obhyash HSC Chapter' });
    }
    jobs.push({
      category: 'HSC',
      board: 'All Boards',
      url: 'https://lessonkits.com/blog/post/hsc-chemistry-1st-paper-creative-questions-cq/',
      label: 'LessonKits HSC Chemistry CQ',
    });
  }

  if (selectedCats.has('SSC')) {
    for (const u of ourSchoolByPrefix('SSC Exams').slice(0, pagesPerTrack)) {
      jobs.push({ category: 'SSC', board: 'All Boards', url: u, label: 'OurSchool SSC Chapter' });
    }
    for (const u of obhyashByLevel('ssc').slice(0, pagesPerTrack)) {
      jobs.push({ category: 'SSC', board: 'All Boards', url: u, label: 'Obhyash SSC Chapter' });
    }
    jobs.push({
      category: 'SSC',
      board: 'All Boards',
      url: 'https://lessonkits.com/blog/post/ssc-physics-cq-question-full-set/',
      label: 'LessonKits SSC Physics CQ',
    });
  }

  const totalSteps = jobs.length + (params.includeOpenDatasets ? 3 : 0);

  onEvent({
    type: 'links_discovered',
    message: `Scraping ${jobs.length} live BD source pages${
      params.includeOpenDatasets ? ' + 3 open dataset feeds' : ''
    } with 5x concurrency...`,
    urls: jobs.map((j) => j.url),
    totalPages: totalSteps,
  });

  let completed = 0;
  let totalExtracted = 0;
  let totalSaved = 0;
  let totalSkipped = 0;

  await runWithConcurrency(jobs, 5, async (job) => {
    try {
      const scraped = await scrapeUrlQuestions(job.url, {
        level: job.category,
        board: job.board,
      });

      let savedCount = 0;
      let skippedCount = 0;
      if (scraped.questions.length > 0) {
        const saved = saveQuestions(scraped.questions);
        savedCount = saved.added.length;
        skippedCount = saved.skippedDuplicates;
      }

      totalExtracted += scraped.questions.length;
      totalSaved += savedCount;
      totalSkipped += skippedCount;
      completed += 1;

      onEvent({
        type: 'page_done',
        message: `${job.label}: extracted ${scraped.questions.length} (+${savedCount} saved)`,
        url: job.url,
        pageIndex: completed,
        totalPages: totalSteps,
        extractedCount: scraped.questions.length,
        savedCount,
        skippedCount,
      });
    } catch (err) {
      completed += 1;
      onEvent({
        type: 'page_error',
        message: `${job.label}: ${err instanceof Error ? err.message : 'Failed'}`,
        url: job.url,
        pageIndex: completed,
        totalPages: totalSteps,
      });
    }
  });

  if (params.includeOpenDatasets) {
    const quickFeeds: Array<{ label: string; url: string; category: ExamCategory; subject: string }> = [
      {
        label: 'BanglaMedQA Direct CSV (Medical)',
        url: 'https://huggingface.co/datasets/ajwad-abrar/BanglaMedQA/resolve/main/bangla-med-qa.csv',
        category: 'Medical',
        subject: 'Biology & Medical Science',
      },
      {
        label: 'BEnQA HSC Physics I CSV',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/12th-Physics-I.csv',
        category: 'HSC',
        subject: 'Physics 1st Paper (পদার্থবিজ্ঞান ১ম)',
      },
      {
        label: 'BEnQA SSC Physics CSV',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/10th-Physics.csv',
        category: 'SSC',
        subject: 'Physics (পদার্থবিজ্ঞান)',
      },
    ];

    await runWithConcurrency(quickFeeds, 3, async (feed) => {
      try {
        const res = await importDatasetFeed({
          feedUrl: feed.url,
          defaultCategory: feed.category,
          defaultSubject: feed.subject,
        });
        totalExtracted += res.parsedCount;
        totalSaved += res.savedCount;
        totalSkipped += res.skippedCount;
        completed += 1;
        onEvent({
          type: 'page_done',
          message: `${feed.label}: parsed ${res.parsedCount} (+${res.savedCount} saved)`,
          url: feed.url,
          pageIndex: completed,
          totalPages: totalSteps,
          extractedCount: res.parsedCount,
          savedCount: res.savedCount,
          skippedCount: res.skippedCount,
        });
      } catch (err) {
        completed += 1;
        onEvent({
          type: 'page_error',
          message: `${feed.label}: ${err instanceof Error ? err.message : 'Failed'}`,
          url: feed.url,
          pageIndex: completed,
          totalPages: totalSteps,
        });
      }
    });
  }

  onEvent({
    type: 'complete',
    message: `Turbo scrape complete! Collected +${totalSaved} new real questions (${totalExtracted} extracted, ${totalSkipped} duplicates skipped).`,
    extractedCount: totalExtracted,
    savedCount: totalSaved,
    skippedCount: totalSkipped,
  });
}

export type MegaHarvestPreset = 'standard_5k' | 'deep_10k' | 'max_15k';

const OBHYASH_SLUG_META: Record<string, { subject: string; department: Department }> = {
  physics: { subject: 'Physics (পদার্থবিজ্ঞান)', department: 'Science' },
  'physics-1st': { subject: 'Physics 1st Paper (পদার্থবিজ্ঞান ১ম)', department: 'Science' },
  'physics-2nd': { subject: 'Physics 2nd Paper (পদার্থবিজ্ঞান ২য়)', department: 'Science' },
  chemistry: { subject: 'Chemistry (রসায়ন)', department: 'Science' },
  'chemistry-1st': { subject: 'Chemistry 1st Paper (রসায়ন ১ম)', department: 'Science' },
  'chemistry-2nd': { subject: 'Chemistry 2nd Paper (রসায়ন ২য়)', department: 'Science' },
  biology: { subject: 'Biology (জীববিজ্ঞান)', department: 'Science' },
  'biology-1st': { subject: 'Biology 1st Paper (উদ্ভিদবিজ্ঞান)', department: 'Science' },
  'biology-2nd': { subject: 'Biology 2nd Paper (প্রাণিবিজ্ঞান)', department: 'Science' },
  'higher-math': { subject: 'Higher Math (উচ্চতর গণিত)', department: 'Science' },
  'higher-math-1st': { subject: 'Higher Math 1st Paper (উচ্চতর গণিত ১ম)', department: 'Science' },
  'higher-math-2nd': { subject: 'Higher Math 2nd Paper (উচ্চতর গণিত ২য়)', department: 'Science' },
  'general-math': { subject: 'General Math (সাধারণ গণিত)', department: 'Common' },
  'general-science': { subject: 'General Science (সাধারণ বিজ্ঞান)', department: 'Common' },
  ict: { subject: 'ICT (তথ্য ও যোগাযোগ প্রযুক্তি)', department: 'Common' },
  'bangla-1st': { subject: 'Bangla 1st Paper (বাংলা ১ম পত্র)', department: 'Common' },
  'bangla-2nd': { subject: 'Bangla 2nd Paper (বাংলা ২য় পত্র)', department: 'Common' },
  'english-1st': { subject: 'English 1st Paper', department: 'Common' },
  'english-2nd': { subject: 'English 2nd Paper', department: 'Common' },
  religion: { subject: 'Religion & Moral Studies (ধর্ম ও নৈতিক শিক্ষা)', department: 'Common' },
  accounting: { subject: 'Accounting (হিসাববিজ্ঞান)', department: 'Commerce' },
  'finance-banking': { subject: 'Finance & Banking (ফিন্যান্স ও ব্যাংকিং)', department: 'Commerce' },
  'business-entrepreneurship': {
    subject: 'Business Organization & Management (ব্যবসায় সংগঠন)',
    department: 'Commerce',
  },
  economics: { subject: 'Economics (অর্থনীতি)', department: 'Arts' },
  civics: { subject: 'Civics & Good Governance (পৌরনীতি ও সুশাসন)', department: 'Arts' },
  history: { subject: 'History (ইতিহাস)', department: 'Arts' },
  geography: { subject: 'Geography (ভূগোল)', department: 'Arts' },
  bgs: { subject: 'Bangladesh & Global Studies (বাওবি)', department: 'Arts' },
};

function classifyObhyashChapter(urlStr: string): {
  batch: BatchLevel;
  department: Department;
  level: ExamCategory;
  subject: string;
} | null {
  try {
    const segs = new URL(urlStr).pathname.split('/').filter(Boolean);
    if (segs[0] !== 'question-bank' || segs.length < 4) return null;
    const batch: BatchLevel = segs[1] === 'ssc' ? 'SSC' : 'HSC';
    const level: ExamCategory = batch === 'SSC' ? 'SSC' : 'HSC';
    const slug = segs[2].toLowerCase();
    const mapped = OBHYASH_SLUG_META[slug];
    if (mapped) {
      return { batch, level, department: mapped.department, subject: mapped.subject };
    }
    const prettySubject = slug.replace(/-/g, ' ');
    return {
      batch,
      level,
      department: inferDepartment(prettySubject, level),
      subject: prettySubject,
    };
  } catch {
    return null;
  }
}

function classifyLessonKitsSlug(urlStr: string): {
  batch: BatchLevel;
  department: Department;
  level: ExamCategory;
} | null {
  const low = urlStr.toLowerCase();
  if (!low.includes('/blog/post/')) return null;
  const isSsc = /\/ssc-/i.test(low);
  const isHsc = /\/hsc-/i.test(low);
  if (!isSsc && !isHsc) return null;

  const batch: BatchLevel = isSsc ? 'SSC' : 'HSC';
  const level: ExamCategory = batch === 'SSC' ? 'SSC' : 'HSC';
  const department = inferDepartment(low.replace(/-/g, ' '), level);
  return { batch, department, level };
}

export async function megaHarvestAllSources(
  params: {
    targetPreset?: MegaHarvestPreset;
    batches?: BatchLevel[];
    departments?: Department[];
  },
  onEvent: (ev: CrawlEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const preset: MegaHarvestPreset = params.targetPreset || 'standard_5k';
  const selectedBatches = new Set<BatchLevel>(
    params.batches && params.batches.length > 0 ? params.batches : ['HSC', 'SSC']
  );
  const selectedDepts = new Set<Department>(
    params.departments && params.departments.length > 0
      ? params.departments
      : ['Science', 'Arts', 'Commerce', 'Common']
  );

  const targetNewCap =
    preset === 'max_15k' ? 22000 : preset === 'deep_10k' ? 12000 : 6500;
  const obhyashCap = preset === 'max_15k' ? 360 : preset === 'deep_10k' ? 150 : 75;
  const ourSchoolCap = preset === 'max_15k' ? 180 : preset === 'deep_10k' ? 90 : 40;
  const sattPagesPerTrack = preset === 'max_15k' ? 25 : preset === 'deep_10k' ? 14 : 6;
  const lessonKitsCap = preset === 'max_15k' ? 30 : preset === 'deep_10k' ? 20 : 12;

  onEvent({
    type: 'status',
    message:
      'Discovering live sitemaps (Obhyash, OurSchool, LessonKits) & preparing direct CDN feeds...',
  });

  const [obhyashLocs, ourSchoolLocs, lessonKitsLocs] = await Promise.all([
    fetchSitemapLocs('https://obhyash.com'),
    fetchSitemapLocs('https://ourschool.bd'),
    fetchSitemapLocs('https://lessonkits.com'),
  ]);

  type MegaTask =
    | {
        kind: 'dataset';
        label: string;
        url: string;
        category: ExamCategory;
        subject: string;
        batch: BatchLevel;
        department: Department;
      }
    | {
        kind: 'scrape';
        label: string;
        url: string;
        category: ExamCategory;
        board: string;
        subjectHint?: string;
        batch: BatchLevel;
        department: Department;
      };

  const tasks: MegaTask[] = [];
  const seenUrls = new Set<string>();
  const pushTask = (task: MegaTask) => {
    if (!selectedBatches.has(task.batch) || !selectedDepts.has(task.department)) return;
    if (seenUrls.has(task.url)) return;
    seenUrls.add(task.url);
    tasks.push(task);
  };

  // 1. Direct High-Yield Open Datasets (BEnQA 13 CSVs + BanglaMMedBench + HSC Bio JSONL)
  const benqaSpec = OPEN_DATASET_SPECS.find((s) => s.id === 'gh-benqa-all');
  if (benqaSpec?.csvUrls) {
    for (const csv of benqaSpec.csvUrls) {
      const batch: BatchLevel = csv.category === 'SSC' ? 'SSC' : 'HSC';
      const department = inferDepartment(csv.subject, csv.category);
      pushTask({
        kind: 'dataset',
        label: `BEnQA · ${csv.label}`,
        url: csv.url,
        category: csv.category,
        subject: csv.subject,
        batch,
        department,
      });
    }
  }

  pushTask({
    kind: 'dataset',
    label: 'BanglaMMedBench Full CSV (~2,999 Medical MCQs)',
    url: 'https://huggingface.co/datasets/ajwad-abrar/BanglaMedQA/resolve/main/BanglaMMedBench.csv',
    category: 'Medical',
    subject: 'Biology (জীববিজ্ঞান)',
    batch: 'HSC',
    department: 'Science',
  });

  if (preset !== 'standard_5k') {
    pushTask({
      kind: 'dataset',
      label: 'HSC Biology Full JSONL (10,000 Q&A)',
      url: 'https://huggingface.co/datasets/3amthoughts/hsc-biology-bangla-dataset/resolve/main/dataset.jsonl',
      category: 'HSC',
      subject: 'Biology (জীববিজ্ঞান)',
      batch: 'HSC',
      department: 'Science',
    });
  }

  // 2. Obhyash Chapters (Prioritize Arts, Commerce, Common first so non-Science tracks fill cleanly!)
  const obhyashPriority: Record<Department, number> = {
    Arts: 0,
    Commerce: 1,
    Common: 2,
    Science: 3,
  };
  const obhyashCandidates = obhyashLocs
    .map((u) => ({ url: u, meta: classifyObhyashChapter(u) }))
    .filter((x): x is { url: string; meta: NonNullable<ReturnType<typeof classifyObhyashChapter>> } =>
      x.meta !== null &&
      selectedBatches.has(x.meta.batch) &&
      selectedDepts.has(x.meta.department)
    )
    .sort((a, b) => obhyashPriority[a.meta.department] - obhyashPriority[b.meta.department])
    .slice(0, obhyashCap);

  for (const item of obhyashCandidates) {
    pushTask({
      kind: 'scrape',
      label: `Obhyash · ${item.meta.batch} ${item.meta.department} (${item.meta.subject})`,
      url: item.url,
      category: item.meta.level,
      board: 'All Boards',
      subjectHint: item.meta.subject,
      batch: item.meta.batch,
      department: item.meta.department,
    });
  }

  // 3. LessonKits CQ Sets (Creative Questions across Arts, Commerce, Science, Common)
  const lkCandidates = lessonKitsLocs
    .map((u) => ({ url: u, meta: classifyLessonKitsSlug(u) }))
    .filter((x): x is { url: string; meta: NonNullable<ReturnType<typeof classifyLessonKitsSlug>> } =>
      x.meta !== null &&
      selectedBatches.has(x.meta.batch) &&
      selectedDepts.has(x.meta.department)
    )
    .sort((a, b) => obhyashPriority[a.meta.department] - obhyashPriority[b.meta.department])
    .slice(0, lessonKitsCap);

  for (const item of lkCandidates) {
    pushTask({
      kind: 'scrape',
      label: `LessonKits CQ · ${item.meta.batch} ${item.meta.department}`,
      url: item.url,
      category: item.meta.level,
      board: 'All Boards',
      batch: item.meta.batch,
      department: item.meta.department,
    });
  }

  // 4. OurSchool.bd Sitemap Chapters
  const ourSchoolFiltered = ourSchoolLocs
    .filter((u) => {
      const dec = decodeURIComponent(u);
      return dec.includes('/explore/') && dec.split('/').filter(Boolean).length >= 4;
    })
    .slice(0, ourSchoolCap);

  for (const u of ourSchoolFiltered) {
    const dec = decodeURIComponent(u);
    let category: ExamCategory = 'HSC';
    let batch: BatchLevel = 'HSC';
    if (dec.includes('/SSC Exams/')) {
      category = 'SSC';
      batch = 'SSC';
    } else if (dec.includes('/BUET')) {
      category = 'Engineering';
    } else if (dec.includes('/Varsity Ka/')) {
      category = 'DU';
    }
    const department: Department = /Bangla|English|ICT/i.test(dec) ? 'Common' : 'Science';
    pushTask({
      kind: 'scrape',
      label: `OurSchool · ${batch} ${category}`,
      url: u,
      category,
      board: category === 'DU' ? 'DU Ka (Science Unit)' : category === 'Engineering' ? 'BUET / CKRUET' : 'All Boards',
      batch,
      department,
    });
  }

  // 5. Satt Academy Paginated Admission Archives (HSC Science)
  const sattConfigs: Array<{
    path: string;
    category: ExamCategory;
    board: string;
    label: string;
  }> = [
    { path: '/ques-bank/mat/mcq', category: 'Medical', board: 'MBBS National Admission', label: 'Medical MAT' },
    { path: '/ques-bank/dat/mcq', category: 'Medical', board: 'BDS Dental Admission', label: 'Dental DAT' },
    { path: '/ques-bank/buet/mcq', category: 'Engineering', board: 'BUET', label: 'BUET' },
    {
      path: '/ques-bank/engineering-cluster-admission-test/mcq',
      category: 'Engineering',
      board: 'CKRUET (CUET-KUET-RUET)',
      label: 'CKRUET',
    },
    { path: '/ques-bank/dhaka-university/mcq', category: 'DU', board: 'DU Ka (Science Unit)', label: 'DU' },
    {
      path: '/ques-bank/rajshahi-university/mcq',
      category: 'RU_CU',
      board: 'Rajshahi University (RU)',
      label: 'RU',
    },
    {
      path: '/ques-bank/chittagong-university/mcq',
      category: 'RU_CU',
      board: 'Chattogram University (CU)',
      label: 'CU',
    },
    {
      path: '/ques-bank/agriculture-cluster-admission-test/mcq',
      category: 'Agri',
      board: 'Agri Cluster (Combined)',
      label: 'Agri',
    },
    {
      path: '/ques-bank/gucch-biswbidzalygst/mcq',
      category: 'GST',
      board: 'GST Science (A Unit)',
      label: 'GST',
    },
  ];

  for (let p = 1; p <= sattPagesPerTrack; p++) {
    for (const cfg of sattConfigs) {
      const url = p === 1 ? `https://sattacademy.com${cfg.path}` : `https://sattacademy.com${cfg.path}?page=${p}`;
      pushTask({
        kind: 'scrape',
        label: `Satt Academy · ${cfg.label} (p${p})`,
        url,
        category: cfg.category,
        board: cfg.board,
        batch: 'HSC',
        department: 'Science',
      });
    }
  }

  // 6. Proborton.org Exam Pages
  const probortonConfigs: Array<{ slug: string; category: ExamCategory; board: string }> = [
    { slug: 'buet/2024', category: 'Engineering', board: 'BUET' },
    { slug: 'buet/2023', category: 'Engineering', board: 'BUET' },
    { slug: 'ckruet/2023', category: 'Engineering', board: 'CKRUET (CUET-KUET-RUET)' },
    { slug: 'medical', category: 'Medical', board: 'MBBS National Admission' },
    { slug: 'du-a-unit', category: 'DU', board: 'DU Ka (Science Unit)' },
    { slug: 'agri-cluster', category: 'Agri', board: 'Agri Cluster (Combined)' },
    { slug: 'gst', category: 'GST', board: 'GST Science (A Unit)' },
  ];
  for (const pr of probortonConfigs) {
    pushTask({
      kind: 'scrape',
      label: `Proborton · ${pr.slug.toUpperCase()}`,
      url: `https://proborton.org/question-bank/${pr.slug}`,
      category: pr.category,
      board: pr.board,
      batch: 'HSC',
      department: 'Science',
    });
  }

  if (tasks.length === 0) {
    onEvent({
      type: 'complete',
      message: 'No sources matched your Batch/Department selection.',
      extractedCount: 0,
      savedCount: 0,
      skippedCount: 0,
      totalBankCount: getQuestionStats().total,
    });
    return;
  }

  onEvent({
    type: 'links_discovered',
    message: `Mega Harvest queued ${tasks.length} live sources/feeds across ${Array.from(selectedBatches).join(' & ')} (${Array.from(selectedDepts).join(', ')})...`,
    urls: tasks.slice(0, 40).map((t) => t.url),
    totalPages: tasks.length,
  });

  let completed = 0;
  let totalExtracted = 0;
  let totalSaved = 0;
  let totalSkipped = 0;

  await runWithConcurrency(
    tasks,
    5,
    async (task) => {
      if (signal?.aborted || totalSaved >= targetNewCap) return;
      try {
        let extracted = 0;
        let savedCount = 0;
        let skippedCount = 0;

        if (task.kind === 'dataset') {
          const res = await importDatasetFeed({
            feedUrl: task.url,
            defaultCategory: task.category,
            defaultSubject: task.subject,
          });
          extracted = res.parsedCount;
          savedCount = res.savedCount;
          skippedCount = res.skippedCount;
        } else {
          const scraped = await scrapeUrlQuestions(task.url, {
            level: task.category,
            board: task.board,
            subject: task.subjectHint,
          });
          extracted = scraped.questions.length;
          if (scraped.questions.length > 0) {
            const saved = saveQuestions(scraped.questions);
            savedCount = saved.added.length;
            skippedCount = saved.skippedDuplicates;
          }
        }

        totalExtracted += extracted;
        totalSaved += savedCount;
        totalSkipped += skippedCount;
        completed += 1;

        onEvent({
          type: 'page_done',
          message: `${task.label}: ${extracted} parsed (+${savedCount} new, ${skippedCount} dupes skipped)`,
          url: task.url,
          pageIndex: completed,
          totalPages: tasks.length,
          extractedCount: extracted,
          savedCount,
          skippedCount,
        });
      } catch (err) {
        completed += 1;
        onEvent({
          type: 'page_error',
          message: `${task.label}: ${err instanceof Error ? err.message : 'Failed'}`,
          url: task.url,
          pageIndex: completed,
          totalPages: tasks.length,
        });
      }
    },
    {
      signal,
      shouldStop: () => totalSaved >= targetNewCap,
    }
  );

  const finalStats = getQuestionStats();
  const stopReason = signal?.aborted
    ? 'Mega Harvest stopped by user.'
    : `Mega Harvest complete! Added +${totalSaved} new unique questions (${totalExtracted} parsed, ${totalSkipped} duplicates skipped). Bank total: ${finalStats.total}.`;

  onEvent({
    type: 'complete',
    message: stopReason,
    extractedCount: totalExtracted,
    savedCount: totalSaved,
    skippedCount: totalSkipped,
    totalBankCount: finalStats.total,
  });
}

