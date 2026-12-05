import { GoogleGenAI, Type } from '@google/genai';
import * as cheerio from 'cheerio';
import net from 'net';
import type { ExamCategory, QuestionItem, QuestionType, SourceType } from '../src/types/question.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIPv4(lower)) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  if (net.isIPv6(lower)) {
    if (lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

export function validatePublicUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format. Please enter a full URL starting with https://');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    throw new Error('Access to private or local network URLs is not allowed.');
  }
  return parsed;
}

const VALID_CATEGORIES: ExamCategory[] = [
  'SSC',
  'HSC',
  'Medical',
  'Engineering',
  'DU',
  'RU_CU',
  'Agri',
  'GST',
];

const QUESTION_LIST_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      level: {
        type: Type.STRING,
        description:
          'One of: "SSC", "HSC", "Medical", "Engineering", "DU", "RU_CU", "Agri", "GST"',
      },
      type: {
        type: Type.STRING,
        description: 'One of: "MCQ", "CQ", or "Written" (for BUET/DU written problems)',
      },
      subject: {
        type: Type.STRING,
        description:
          'Subject name with Bangla in parentheses if applicable, e.g., "Physics (পদার্থবিজ্ঞান)" or "Biology (জীববিজ্ঞান)"',
      },
      chapter: { type: Type.STRING, description: 'Chapter title or topic name' },
      board: {
        type: Type.STRING,
        description:
          'Board or University/Unit name, e.g. "Dhaka Board", "BUET", "MBBS National Admission", "DU Ka (Science Unit)", "Rajshahi University (RU)", "GST Science (A Unit)", "Agri Cluster (Combined)"',
      },
      year: { type: Type.INTEGER, description: 'Exam year such as 2024 or 2023' },
      questionText: { type: Type.STRING, description: 'For MCQ only: the question prompt' },
      options: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: 'For MCQ only: exactly 4 answer choices without ক/খ/গ/ঘ prefixes',
      },
      correctOptionIndex: {
        type: Type.INTEGER,
        description: 'For MCQ only: 0-based index (0, 1, 2, or 3) of the correct option',
      },
      explanation: {
        type: Type.STRING,
        description: 'For MCQ only: concise step-by-step solution/explanation in Bangla or English',
      },
      stem: {
        type: Type.STRING,
        description: 'For CQ (সৃজনশীল) only: the stimulus / উদ্দীপক passage',
      },
      subQuestions: {
        type: Type.ARRAY,
        description: 'For CQ only: 4 sub-questions ক (1 mark), খ (2 marks), গ (3 marks), ঘ (4 marks)',
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING, description: 'One of ক, খ, গ, ঘ' },
            marks: { type: Type.INTEGER, description: '1, 2, 3, or 4' },
            prompt: { type: Type.STRING, description: 'Sub-question prompt' },
            answer: { type: Type.STRING, description: 'Model solution / answer key' },
          },
          required: ['label', 'marks', 'prompt', 'answer'],
        },
      },
      writtenPrompt: {
        type: Type.STRING,
        description: 'For Written (BUET / DU Ka / Engineering) only: full analytical or mathematical problem statement',
      },
      writtenAnswer: {
        type: Type.STRING,
        description: 'For Written only: step-by-step worked solution',
      },
      writtenMarks: {
        type: Type.NUMBER,
        description: 'For Written only: marks weight (e.g. 2.5, 5, or 10)',
      },
    },
    required: ['level', 'type', 'subject', 'chapter', 'board', 'year'],
  },
};

export interface ScrapeHints {
  level?: ExamCategory | 'AUTO';
  subject?: string;
  board?: string;
  year?: number;
  type?: QuestionType | 'BOTH';
}

type DraftQuestion = Omit<QuestionItem, 'id' | 'createdAt'>;

function resolveCategory(raw: unknown, fallback?: ExamCategory | 'AUTO'): ExamCategory {
  const str = String(raw ?? '').trim();
  const matched = VALID_CATEGORIES.find((c) => c.toLowerCase() === str.toLowerCase());
  if (matched) return matched;

  const upper = str.toUpperCase();
  if (upper.includes('MED') || upper.includes('MBBS') || upper.includes('BDS')) return 'Medical';
  if (upper.includes('ENG') || upper.includes('BUET') || upper.includes('CKRUET')) return 'Engineering';
  if (upper === 'DU' || upper.includes('DHAKA UNI')) return 'DU';
  if (upper.includes('RU') || upper.includes('CU') || upper.includes('RAJSHAHI UNI')) return 'RU_CU';
  if (upper.includes('AGRI')) return 'Agri';
  if (upper.includes('GST')) return 'GST';
  if (upper.includes('SSC')) return 'SSC';
  if (upper.includes('HSC')) return 'HSC';

  if (fallback && fallback !== 'AUTO') return fallback;
  return 'HSC';
}

function sanitizeExtractedQuestions(
  rawList: unknown[],
  sourceType: SourceType,
  sourceUrl?: string,
  sourceTitle?: string,
  hints?: ScrapeHints
): DraftQuestion[] {
  const results: DraftQuestion[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;

    const level = resolveCategory(obj.level, hints?.level);
    const rawType = String(obj.type ?? '').toUpperCase();

    let type: QuestionType = 'MCQ';
    if (rawType === 'CQ' || (obj.stem && Array.isArray(obj.subQuestions) && obj.subQuestions.length > 0)) {
      type = 'CQ';
    } else if (rawType === 'WRITTEN' || (obj.writtenPrompt && !obj.options)) {
      type = 'Written';
    }

    const subject =
      String(obj.subject ?? '').trim() ||
      (hints?.subject && hints.subject !== 'AUTO' ? hints.subject : 'General');
    const chapter = String(obj.chapter ?? '').trim() || 'Exam Archive';
    const board =
      String(obj.board ?? '').trim() ||
      (hints?.board && hints.board !== 'AUTO' ? hints.board : 'All Boards');
    const yearNum = Number(obj.year) || hints?.year || 2024;

    if (type === 'MCQ') {
      const questionText = String(obj.questionText ?? '').trim();
      const rawOptions = Array.isArray(obj.options)
        ? obj.options.map((o) => String(o ?? '').trim()).filter(Boolean)
        : [];
      if (!questionText || rawOptions.length < 2) continue;

      const options = rawOptions.slice(0, 4);
      while (options.length < 4) options.push('উপরের কোনোটিই নয়');

      let correctIdx = Number(obj.correctOptionIndex);
      if (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx > 3) {
        correctIdx = 0;
      }

      results.push({
        level,
        type: 'MCQ',
        subject,
        chapter,
        board,
        year: yearNum,
        questionText,
        options,
        correctOptionIndex: correctIdx,
        explanation: String(obj.explanation ?? '').trim() || 'সঠিক উত্তর ও ব্যাখ্যা সংযুক্ত।',
        sourceType,
        sourceUrl,
        sourceTitle,
        verified: sourceType === 'url_scrape',
      });
    } else if (type === 'CQ') {
      const stem = String(obj.stem ?? '').trim();
      const rawSubs = Array.isArray(obj.subQuestions) ? obj.subQuestions : [];
      if (!stem || rawSubs.length === 0) continue;

      const labels: Array<'ক' | 'খ' | 'গ' | 'ঘ'> = ['ক', 'খ', 'গ', 'ঘ'];
      const marksMap = [1, 2, 3, 4];

      const subQuestions = rawSubs.slice(0, 4).map((sub, idx) => {
        const s = (sub ?? {}) as Record<string, unknown>;
        const lbl = String(s.label ?? labels[idx]).trim();
        const validLbl: 'ক' | 'খ' | 'গ' | 'ঘ' =
          lbl === 'ক' || lbl === 'খ' || lbl === 'গ' || lbl === 'ঘ' ? lbl : labels[idx];
        return {
          label: validLbl,
          marks: Number(s.marks) || marksMap[idx],
          prompt: String(s.prompt ?? '').trim(),
          answer: String(s.answer ?? '').trim() || 'উত্তর যুক্ত করা হয়নি।',
        };
      });

      results.push({
        level,
        type: 'CQ',
        subject,
        chapter,
        board,
        year: yearNum,
        stem,
        subQuestions,
        sourceType,
        sourceUrl,
        sourceTitle,
        verified: sourceType === 'url_scrape',
      });
    } else {
      const writtenPrompt = String(obj.writtenPrompt ?? obj.questionText ?? '').trim();
      if (!writtenPrompt) continue;
      results.push({
        level,
        type: 'Written',
        subject,
        chapter,
        board,
        year: yearNum,
        writtenPrompt,
        writtenAnswer: String(obj.writtenAnswer ?? obj.explanation ?? '').trim() || 'সমাধান সংযুক্ত।',
        writtenMarks: Number(obj.writtenMarks) || 10,
        sourceType,
        sourceUrl,
        sourceTitle,
        verified: sourceType === 'url_scrape',
      });
    }
  }

  return results;
}

function detectCategoryFromUrlOrTags(urlStr: string, tags: string[]): ExamCategory {
  const hay = `${urlStr} ${tags.join(' ')}`.toLowerCase();
  if (
    hay.includes('/mat/') ||
    hay.includes('/dat/') ||
    hay.includes('/medical') ||
    hay.includes('mbbs') ||
    hay.includes('মেডিকেল')
  )
    return 'Medical';
  if (
    hay.includes('buet') ||
    hay.includes('kuet') ||
    hay.includes('cuet') ||
    hay.includes('ruet') ||
    hay.includes('iut') ||
    hay.includes('butex') ||
    hay.includes('mist') ||
    hay.includes('engineering')
  )
    return 'Engineering';
  if (hay.includes('dhaka-university') || hay.includes('ঢাকা বিশ্ববিদ্যালয়') || hay.includes('du-'))
    return 'DU';
  if (
    hay.includes('rajshahi-university') ||
    hay.includes('chittagong-university') ||
    hay.includes('jahangirnagar') ||
    hay.includes('রাজশাহী') ||
    hay.includes('চট্টগ্রাম')
  )
    return 'RU_CU';
  if (hay.includes('agricultural') || hay.includes('agri') || hay.includes('কৃষি'))
    return 'Agri';
  if (hay.includes('gucch') || hay.includes('gst') || hay.includes('sust') || hay.includes('গুচ্ছ'))
    return 'GST';
  if (hay.includes('ssc') || hay.includes('এসএসসি')) return 'SSC';
  return 'HSC';
}

function detectBoardFromUrlOrTags(urlStr: string, tags: string[], category: ExamCategory): string {
  const hay = `${urlStr} ${tags.join(' ')}`.toLowerCase();
  if (hay.includes('buet')) return 'BUET';
  if (hay.includes('ckruet') || hay.includes('engineering-cluster')) return 'CKRUET (CUET-KUET-RUET)';
  if (hay.includes('iut')) return 'IUT';
  if (hay.includes('butex')) return 'BUTEX';
  if (hay.includes('mist')) return 'MIST';
  if (hay.includes('dhaka-university') || hay.includes('du-a-unit')) return 'DU Ka (Science Unit)';
  if (hay.includes('rajshahi-university')) return 'Rajshahi University (RU)';
  if (hay.includes('chittagong-university')) return 'Chattogram University (CU)';
  if (hay.includes('/mat/') || hay.includes('/medical')) return 'MBBS National Admission';
  if (hay.includes('/dat/')) return 'BDS Dental Admission';
  if (hay.includes('agri')) return 'Agri Cluster (Combined)';
  if (hay.includes('gucch') || hay.includes('gst') || hay.includes('sust'))
    return 'GST Science (A Unit)';
  const firstTag = tags[0]?.trim();
  if (firstTag) return firstTag;
  return category === 'HSC' || category === 'SSC' ? 'All Boards' : category;
}

function extractSattAcademyCards(html: string, urlStr: string, hints: ScrapeHints): DraftQuestion[] {
  const $ = cheerio.load(html);
  const items: DraftQuestion[] = [];

  $('.card').each((_, cardEl) => {
    const $card = $(cardEl);
    const qText = $card.find('.question-span').first().text().replace(/\s+/g, ' ').trim();
    if (!qText || qText.length < 4) return;

    const options: string[] = [];
    $card.find('.test-mode-data .click-option').each((__, optEl) => {
      const txt = $(optEl).text().replace(/\s+/g, ' ').trim();
      if (txt) options.push(txt);
    });

    if (options.length < 2) {
      $card.find('.reading-mode-data label').each((__, lblEl) => {
        const txt = $(lblEl).text().replace(/\s+/g, ' ').trim();
        if (txt) options.push(txt);
      });
    }

    if (options.length < 2) return;
    while (options.length < 4) options.push('উপরের কোনোটিই নয়');

    const rawAns = Number($card.find('input[name="answer"]').first().val());
    let correctIdx = Number.isInteger(rawAns) && rawAns >= 1 && rawAns <= 4 ? rawAns - 1 : -1;
    if (correctIdx === -1) {
      $card.find('.reading-mode-data .col-md-6').each((idx, colEl) => {
        if ($(colEl).find('.fa-check-circle').length > 0 && idx < 4) {
          correctIdx = idx;
        }
      });
    }
    if (correctIdx < 0 || correctIdx > 3) correctIdx = 0;

    const tags: string[] = [];
    $card.find('.tag-div a span').each((__, tEl) => {
      const t = $(tEl).text().replace(/\s+/g, ' ').trim();
      if (t) tags.push(t);
    });

    const yearMatch = tags.join(' ').match(/\b(201\d|202\d)\b/);
    const year = yearMatch ? Number(yearMatch[1]) : hints.year || 2024;

    const level: ExamCategory =
      hints.level && hints.level !== 'AUTO'
        ? hints.level
        : detectCategoryFromUrlOrTags(urlStr, tags);

    const board =
      hints.board && hints.board !== 'AUTO'
        ? hints.board
        : detectBoardFromUrlOrTags(urlStr, tags, level);

    const subjectTag = tags.find((t) =>
      /পদার্থ|রসায়ন|জীববিজ্ঞান|গণিত|ইংরেজি|বাংলা|সাধারণ জ্ঞান|তথ্য|physics|chemistry|biology|math|english|ict/i.test(
        t
      )
    );
    const subject =
      (hints.subject && hints.subject !== 'AUTO' ? hints.subject : subjectTag) || 'General';

    items.push({
      level,
      type: 'MCQ',
      subject,
      chapter: tags[2] || 'Question Bank Archive',
      board,
      year,
      questionText: qText,
      options: options.slice(0, 4),
      correctOptionIndex: correctIdx,
      explanation: tags.length > 0 ? `Tags: ${tags.slice(0, 3).join(' · ')}` : undefined,
      sourceType: 'url_scrape',
      sourceUrl: urlStr,
      sourceTitle: 'Satt Academy Archive',
      verified: true,
    });
  });

  return items;
}

const OURSCHOOL_BOARD_MAP: Record<string, string> = {
  DB: 'Dhaka Board',
  RB: 'Rajshahi Board',
  CB: 'Cumilla Board',
  CtgB: 'Chattogram Board',
  SB: 'Sylhet Board',
  JB: 'Jashore Board',
  BB: 'Barishal Board',
  DinB: 'Dinajpur Board',
  MSB: 'Mymensingh Board',
  MB: 'Madrasah Board',
  DU: 'DU Ka (Science Unit)',
  RU: 'Rajshahi University (RU)',
  CU: 'Chattogram University (CU)',
  JU: 'Jahangirnagar University (JU)',
  GST: 'GST Science (A Unit)',
  BUET: 'BUET',
  CKRUET: 'CKRUET (CUET-KUET-RUET)',
};

function extractOurSchoolCards(html: string, urlStr: string, hints: ScrapeHints): DraftQuestion[] {
  const $ = cheerio.load(html);
  const items: DraftQuestion[] = [];

  let urlCategory: ExamCategory = 'HSC';
  let urlSubject = 'General';
  let urlChapter = 'Chapter Archive';

  try {
    const decodedPath = decodeURIComponent(new URL(urlStr).pathname);
    const parts = decodedPath.split('/').filter(Boolean);
    // /explore/{Category}/{Subject}/{Chapter}
    if (parts[0] === 'explore' && parts.length >= 2) {
      const catRaw = parts[1].toLowerCase();
      if (catRaw.includes('ssc')) urlCategory = 'SSC';
      else if (catRaw.includes('hsc')) urlCategory = 'HSC';
      else if (catRaw.includes('buet') || catRaw.includes('kuet')) urlCategory = 'Engineering';
      else if (catRaw.includes('varsity')) urlCategory = 'DU';
      if (parts[2]) urlSubject = parts[2];
      if (parts[3]) urlChapter = parts[3];
    }
  } catch {
    // ignore URL parse issues
  }

  $('div.rounded-xl, div.border.border-gray-200, div.shadow-sm').each((_, cardEl) => {
    const $card = $(cardEl);
    const $h2 = $card.find('h2.no-copy-content').first();
    if ($h2.length === 0) return;

    const qText = $h2.find('span.whitespace-pre-wrap').first().text().replace(/\s+/g, ' ').trim();
    if (!qText || qText.length < 3) return;

    const options: string[] = [];
    $card.find('button p span.whitespace-pre-wrap').each((__, optEl) => {
      const txt = $(optEl).text().replace(/\s+/g, ' ').trim();
      if (txt) options.push(txt);
    });

    if (options.length < 2) return;
    while (options.length < 4) options.push('উপরের কোনোটিই নয়');

    const badges: string[] = [];
    $card.find('span.bg-indigo-100').each((__, bEl) => {
      const b = $(bEl).text().replace(/\s+/g, ' ').trim();
      if (b) badges.push(b);
    });

    const yearBadge = badges.find((b) => /^(19|20)\d{2}$/.test(b));
    const boardBadge = badges.find((b) => !/^(19|20)\d{2}$/.test(b));
    const mappedBoard =
      (boardBadge && OURSCHOOL_BOARD_MAP[boardBadge]) ||
      boardBadge ||
      (hints.board && hints.board !== 'AUTO' ? hints.board : 'All Boards');

    const year = yearBadge ? Number(yearBadge) : hints.year || 2024;

    const answerLine = $card.find('details div p').first().text().replace(/\s+/g, ' ').trim();
    const letterMatch = answerLine.match(/\(([A-D])\)/i);
    let correctIdx = 0;
    if (letterMatch) {
      const ch = letterMatch[1].toUpperCase();
      correctIdx = ch === 'A' ? 0 : ch === 'B' ? 1 : ch === 'C' ? 2 : 3;
    }

    const explanation = $card.find('details p.text-blue-800').first().text().replace(/\s+/g, ' ').trim();

    const level: ExamCategory =
      hints.level && hints.level !== 'AUTO' ? hints.level : urlCategory;
    const subject =
      hints.subject && hints.subject !== 'AUTO' ? hints.subject : urlSubject;

    items.push({
      level,
      type: 'MCQ',
      subject,
      chapter: urlChapter,
      board: mappedBoard,
      year,
      questionText: qText,
      options: options.slice(0, 4),
      correctOptionIndex: correctIdx,
      explanation: explanation || undefined,
      sourceType: 'url_scrape',
      sourceUrl: urlStr,
      sourceTitle: 'OurSchool BD Archive',
      verified: true,
    });
  });

  return items;
}

const BANGLA_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function toAsciiDigits(str: string): string {
  return str.replace(/[০-৯]/g, (d) => BANGLA_DIGITS[d] ?? d);
}

const OBHYASH_SUBJECT_MAP: Record<string, string> = {
  'physics-1st': 'Physics 1st Paper (পদার্থবিজ্ঞান ১ম)',
  'physics-2nd': 'Physics 2nd Paper (পদার্থবিজ্ঞান ২য়)',
  physics: 'Physics (পদার্থবিজ্ঞান)',
  'chemistry-1st': 'Chemistry 1st Paper (রসায়ন ১ম)',
  'chemistry-2nd': 'Chemistry 2nd Paper (রসায়ন ২য়)',
  chemistry: 'Chemistry (রসায়ন)',
  'biology-1st': 'Biology 1st Paper (উদ্ভিদবিজ্ঞান)',
  'biology-2nd': 'Biology 2nd Paper (প্রাণিবিজ্ঞান)',
  biology: 'Biology (জীববিজ্ঞান)',
  'higher-math-1st': 'Higher Math 1st Paper (উচ্চতর গণিত ১ম)',
  'higher-math-2nd': 'Higher Math 2nd Paper (উচ্চতর গণিত ২য়)',
  'higher-math': 'Higher Math (উচ্চতর গণিত)',
  'general-math': 'General Math (সাধারণ গণিত)',
  'general-science': 'General Science (সাধারণ বিজ্ঞান)',
  bgs: 'Bangladesh & Global Studies (বাওবি)',
  ict: 'ICT (তথ্য ও যোগাযোগ প্রযুক্তি)',
  religion: 'Religion & Moral Studies (ধর্ম ও নৈতিক শিক্ষা)',
  'bangla-1st': 'Bangla 1st Paper (বাংলা ১ম পত্র)',
  'bangla-2nd': 'Bangla 2nd Paper (বাংলা ২য় পত্র)',
  'english-1st': 'English 1st Paper',
  'english-2nd': 'English 2nd Paper',
  accounting: 'Accounting (হিসাববিজ্ঞান)',
  'finance-banking': 'Finance & Banking (ফিন্যান্স ও ব্যাংকিং)',
  'business-entrepreneurship': 'Business Organization & Management (ব্যবসায় সংগঠন)',
  economics: 'Economics (অর্থনীতি)',
  civics: 'Civics & Good Governance (পৌরনীতি ও সুশাসন)',
  history: 'History (ইতিহাস)',
  geography: 'Geography (ভূগোল)',
};

function extractObhyashCards(html: string, urlStr: string, hints: ScrapeHints): DraftQuestion[] {
  const $ = cheerio.load(html);
  const items: DraftQuestion[] = [];

  let urlCategory: ExamCategory = 'HSC';
  let urlSubject = 'General';
  let urlChapter = 'Chapter Archive';

  try {
    const parts = new URL(urlStr).pathname.split('/').filter(Boolean);
    // /question-bank/{ssc|hsc}/{subject}/{chapter}
    if (parts[0] === 'question-bank') {
      if (parts[1]?.toLowerCase() === 'ssc') urlCategory = 'SSC';
      else if (parts[1]?.toLowerCase() === 'hsc') urlCategory = 'HSC';
      if (parts[2]) {
        urlSubject = OBHYASH_SUBJECT_MAP[parts[2].toLowerCase()] || parts[2];
      }
      if (parts[3]) {
        urlChapter = parts[3].replace(/^ch\d+-/i, '').replace(/-/g, ' ');
      }
    }
  } catch {
    // ignore URL parse errors
  }

  $('h2').each((_, h2El) => {
    const $h2 = $(h2El);
    const $card = $h2.parent();
    const headerText = $h2.prev().text().replace(/\s+/g, ' ').trim();
    if (!headerText.includes('প্রশ্ন')) return;

    const qText = $h2.text().replace(/\s+/g, ' ').trim();
    if (!qText || qText.length < 4) return;

    const options: string[] = [];
    $card.find('ul > li button').each((__, btnEl) => {
      const spans = $(btnEl).find('span');
      const optText =
        spans.length >= 2
          ? spans.last().text().replace(/\s+/g, ' ').trim()
          : $(btnEl).text().replace(/\s+/g, ' ').trim();
      if (optText) options.push(optText);
    });

    if (options.length < 2) return;
    while (options.length < 4) options.push('উপরের কোনোটিই নয়');

    const badgeRaw = $h2.prev().find('span').last().text().replace(/\s+/g, ' ').trim();
    const asciiBadge = toAsciiDigits(badgeRaw);
    const yearMatch = asciiBadge.match(/\b(19\d\d|20\d\d)\b/);
    const year = yearMatch ? Number(yearMatch[1]) : hints.year || 2024;
    const board =
      badgeRaw.replace(/[০-৯0-9]{4}/g, '').trim() ||
      (hints.board && hints.board !== 'AUTO' ? hints.board : 'All Boards');

    const ansHeader = $card.find('div.hidden p.text-emerald-800, p.text-emerald-800').first().text().trim();
    const ansMatch = ansHeader.match(/\(([কখগঘA-D])\)/i);
    let correctIdx = 0;
    if (ansMatch) {
      const ch = ansMatch[1].toUpperCase();
      if (ch === 'খ' || ch === 'B') correctIdx = 1;
      else if (ch === 'গ' || ch === 'C') correctIdx = 2;
      else if (ch === 'ঘ' || ch === 'D') correctIdx = 3;
    }

    const expParts: string[] = [];
    $card.find('div.hidden p, div.hidden span').each((__, el) => {
      const t = $(el).text().replace(/\s+/g, ' ').trim();
      if (t && !t.startsWith('সঠিক উত্তর:') && !expParts.includes(t)) {
        expParts.push(t);
      }
    });
    const explanation = expParts.join(' ').slice(0, 600) || undefined;

    items.push({
      level: hints.level && hints.level !== 'AUTO' ? hints.level : urlCategory,
      type: 'MCQ',
      subject: hints.subject && hints.subject !== 'AUTO' ? hints.subject : urlSubject,
      chapter: urlChapter,
      board,
      year,
      questionText: qText,
      options: options.slice(0, 4),
      correctOptionIndex: correctIdx,
      explanation,
      sourceType: 'url_scrape',
      sourceUrl: urlStr,
      sourceTitle: 'Obhyash Archive',
      verified: true,
    });
  });

  return items;
}

function extractProbortonCards(html: string, urlStr: string, hints: ScrapeHints): DraftQuestion[] {
  const $ = cheerio.load(html);
  const items: DraftQuestion[] = [];

  $('.pyqb-question-card').each((_, cardEl) => {
    const $card = $(cardEl);
    const qText = $card
      .find('.pyqb-question-text')
      .first()
      .text()
      .replace(/^\d+\.\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!qText || qText.length < 4) return;

    const options: string[] = [];
    $card.find('.pyqb-options .pyqb-option .pyqb-option-text').each((__, optEl) => {
      const txt = $(optEl).text().replace(/\s+/g, ' ').trim();
      if (txt) options.push(txt);
    });

    if (options.length < 2) return;
    while (options.length < 4) options.push('উপরের কোনোটিই নয়');

    const badges: string[] = [];
    $card.find('.pyqb-question-meta .pyqb-badge').each((__, bEl) => {
      const b = $(bEl).text().replace(/\s+/g, ' ').trim();
      if (b) badges.push(b);
    });

    const metaCombined = badges.join(' ');
    const yearMatch = metaCombined.match(/\b(19\d\d|20\d\d)\b/);
    const year = yearMatch ? Number(yearMatch[1]) : hints.year || 2024;

    const level: ExamCategory =
      hints.level && hints.level !== 'AUTO'
        ? hints.level
        : detectCategoryFromUrlOrTags(urlStr, badges);

    const board =
      badges[0] ||
      (hints.board && hints.board !== 'AUTO'
        ? hints.board
        : detectBoardFromUrlOrTags(urlStr, badges, level));

    const subject =
      (hints.subject && hints.subject !== 'AUTO' ? hints.subject : badges[1]) || 'General';
    const chapter = badges[2] && !/^\d{4}$/.test(badges[2]) ? badges[2] : 'Question Bank Archive';

    const solWrapText = $card.find('.pyqb-seo-solution-wrap').text().replace(/\s+/g, ' ').trim();
    const ansMatch = solWrapText.match(/সঠিক উত্তর:\s*([A-Dকখগঘ])/i);
    let correctIdx = 0;
    if (ansMatch) {
      const ch = ansMatch[1].toUpperCase();
      if (ch === 'B' || ch === 'খ') correctIdx = 1;
      else if (ch === 'C' || ch === 'গ') correctIdx = 2;
      else if (ch === 'D' || ch === 'ঘ') correctIdx = 3;
    }

    const explanation = $card.find('.pyqb-explanation').first().text().replace(/\s+/g, ' ').trim() || undefined;

    items.push({
      level,
      type: 'MCQ',
      subject,
      chapter,
      board,
      year,
      questionText: qText,
      options: options.slice(0, 4),
      correctOptionIndex: correctIdx,
      explanation,
      sourceType: 'url_scrape',
      sourceUrl: urlStr,
      sourceTitle: 'Proborton Archive',
      verified: true,
    });
  });

  return items;
}

function extractLessonKitsCards(html: string, urlStr: string, hints: ScrapeHints): DraftQuestion[] {
  const $ = cheerio.load(html);
  const items: DraftQuestion[] = [];

  const lowerUrl = urlStr.toLowerCase();
  const level: ExamCategory =
    hints.level && hints.level !== 'AUTO'
      ? hints.level
      : lowerUrl.includes('/ssc') || lowerUrl.includes('ssc-')
        ? 'SSC'
        : 'HSC';

  const pageH1 = $('h1').first().text().replace(/\s+/g, ' ').trim();
  const inferredSubject =
    hints.subject && hints.subject !== 'AUTO'
      ? hints.subject
      : pageH1.replace(/সৃজনশীল প্রশ্ন.*$/i, '').replace(/CQ.*$/i, '').trim() || 'General';

  $('section.q-card').each((_, cardEl) => {
    const $card = $(cardEl);
    const title = $card.find('.q-title').first().text().replace(/\s+/g, ' ').trim();
    const stem = $card.find('.q-stimulus').first().text().replace(/\s+/g, ' ').trim();
    if (!stem || stem.length < 10) return;

    const labels: Array<'ক' | 'খ' | 'গ' | 'ঘ'> = ['ক', 'খ', 'গ', 'ঘ'];
    const defaultMarks = [1, 2, 3, 4];
    const subQuestions: Array<{
      label: 'ক' | 'খ' | 'গ' | 'ঘ';
      marks: number;
      prompt: string;
      answer: string;
    }> = [];

    $card.find('ol.q-parts > li').each((idx, liEl) => {
      if (idx > 3) return;
      const prompt = $(liEl).find('.q-text').first().text().replace(/\s+/g, ' ').trim();
      const rawMarks = toAsciiDigits($(liEl).find('.q-marks').first().text().trim());
      const marks = Number(rawMarks) || defaultMarks[idx];
      const answerEl = $(liEl).find('.q-answer, .answer').first().text().replace(/\s+/g, ' ').trim();
      if (prompt) {
        subQuestions.push({
          label: labels[idx],
          marks,
          prompt,
          answer: answerEl || 'এনসিটিবি পাঠ্যবই ও সৃজনশীল নিয়ম অনুযায়ী সমাধানযোগ্য।',
        });
      }
    });

    if (subQuestions.length === 0) return;

    items.push({
      level,
      type: 'CQ',
      subject: inferredSubject,
      chapter: title || 'Model Test Full Set',
      board: hints.board && hints.board !== 'AUTO' ? hints.board : 'All Boards',
      year: hints.year || 2025,
      stem,
      subQuestions,
      sourceType: 'url_scrape',
      sourceUrl: urlStr,
      sourceTitle: 'LessonKits CQ Archive',
      verified: true,
    });
  });

  return items;
}

async function fetchCleanWebpage(url: string): Promise<{ text: string; title: string; rawHtml: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);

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

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const html = await res.text();
    const $ = cheerio.load(html);
    const title = $('title').first().text().replace(/\s+/g, ' ').trim() || new URL(url).hostname;

    $('script, style, noscript, nav, footer, header, iframe, svg, .advertisement, .ads').remove();

    const blocks: string[] = [];
    $('h1, h2, h3, h4, p, li, tr, blockquote, pre, div.question, article').each((_, el) => {
      const txt = $(el).text().replace(/\s+/g, ' ').trim();
      if (txt.length > 8) {
        blocks.push(txt);
      }
    });

    const dedupedText = Array.from(new Set(blocks)).join('\n').slice(0, 32000);
    return { text: dedupedText, title, rawHtml: html };
  } finally {
    clearTimeout(timeout);
  }
}

export async function scrapeUrlQuestions(
  rawUrl: string,
  hints: ScrapeHints = {}
): Promise<{
  questions: DraftQuestion[];
  pageTitle: string;
  method: 'cheerio_direct' | 'cheerio_fetch' | 'gemini_url_context';
  extractedCharacters: number;
}> {
  const validUrl = validatePublicUrl(rawUrl);

  let pageText = '';
  let rawHtml = '';
  let pageTitle = validUrl.hostname;
  let method: 'cheerio_direct' | 'cheerio_fetch' | 'gemini_url_context' = 'cheerio_fetch';

  const isDeterministicHost =
    validUrl.hostname.includes('sattacademy.com') ||
    validUrl.hostname.includes('ourschool.bd') ||
    validUrl.hostname.includes('obhyash.com') ||
    validUrl.hostname.includes('proborton.org') ||
    validUrl.hostname.includes('lessonkits.com');

  try {
    const fetched = await fetchCleanWebpage(validUrl.toString());
    pageText = fetched.text;
    rawHtml = fetched.rawHtml;
    pageTitle = fetched.title;
  } catch (err) {
    if (isDeterministicHost) {
      throw err instanceof Error ? err : new Error('Failed to fetch portal page');
    }
    pageText = '';
  }

  // Fast zero-LLM deterministic extraction for Satt Academy structured cards
  if (rawHtml && validUrl.hostname.includes('sattacademy.com')) {
    const directCards = extractSattAcademyCards(rawHtml, validUrl.toString(), hints);
    return {
      questions: directCards,
      pageTitle,
      method: 'cheerio_direct',
      extractedCharacters: rawHtml.length,
    };
  }

  // Fast zero-LLM deterministic extraction for OurSchool BD structured cards
  if (rawHtml && validUrl.hostname.includes('ourschool.bd')) {
    const ourSchoolCards = extractOurSchoolCards(rawHtml, validUrl.toString(), hints);
    return {
      questions: ourSchoolCards,
      pageTitle,
      method: 'cheerio_direct',
      extractedCharacters: rawHtml.length,
    };
  }

  // Fast zero-LLM deterministic extraction for Obhyash structured cards
  if (rawHtml && validUrl.hostname.includes('obhyash.com')) {
    const obhyashCards = extractObhyashCards(rawHtml, validUrl.toString(), hints);
    return {
      questions: obhyashCards,
      pageTitle,
      method: 'cheerio_direct',
      extractedCharacters: rawHtml.length,
    };
  }

  // Fast zero-LLM deterministic extraction for Proborton structured cards
  if (rawHtml && validUrl.hostname.includes('proborton.org')) {
    const probortonCards = extractProbortonCards(rawHtml, validUrl.toString(), hints);
    return {
      questions: probortonCards,
      pageTitle,
      method: 'cheerio_direct',
      extractedCharacters: rawHtml.length,
    };
  }

  // Fast zero-LLM deterministic extraction for LessonKits CQ cards
  if (rawHtml && validUrl.hostname.includes('lessonkits.com')) {
    const lkCards = extractLessonKitsCards(rawHtml, validUrl.toString(), hints);
    return {
      questions: lkCards,
      pageTitle,
      method: 'cheerio_direct',
      extractedCharacters: rawHtml.length,
    };
  }

  const ai = getAiClient();

  const hintLines = [
    hints.level && hints.level !== 'AUTO' ? `Target Exam Category: ${hints.level}` : '',
    hints.subject && hints.subject !== 'AUTO' ? `Target Subject: ${hints.subject}` : '',
    hints.board && hints.board !== 'AUTO' ? `Target Board/University: ${hints.board}` : '',
    hints.year ? `Target Year: ${hints.year}` : '',
    hints.type && hints.type !== 'BOTH' ? `Preferred Question Type: ${hints.type}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (pageText.length < 250) {
    method = 'gemini_url_context';
    const contextRes = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Read the webpage at ${validUrl.toString()} and transcribe all Bangladesh SSC, HSC Board, Medical, Engineering (BUET/CKRUET), Dhaka University (DU), RU/CU, Agri, or GST exam questions found on the page in full detail. Preserve original Bangla or English text accurately.\n${hintLines}`,
      config: {
        tools: [{ urlContext: {} }],
      },
    });
    pageText = (contextRes.text ?? '').trim();
    if (!pageText || pageText.length < 60) {
      throw new Error(
        'Could not extract readable content from that URL. Try pasting the page text or HTML directly.'
      );
    }
  }

  const structuredRes = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Extract all Bangladesh exam questions (MCQ, CQ/সৃজনশীল, or Written) from the scraped webpage content below.
Preserve exact Bangla Unicode and mathematical notation.
Classify level strictly as one of: "SSC", "HSC", "Medical", "Engineering", "DU", "RU_CU", "Agri", "GST".
If an answer or explanation is missing in the scraped text, solve it accurately according to the Bangladesh NCTB / admission syllabus.
${hintLines}

WEBPAGE TITLE: ${pageTitle}
SOURCE URL: ${validUrl.toString()}

CONTENT:
${pageText}`,
    config: {
      systemInstruction:
        'You are an expert Bangladesh Board & University Admission question extractor. Extract structured MCQ, CQ, and Written questions cleanly into JSON. Never invent fake questions if none exist in the provided content.',
      responseMimeType: 'application/json',
      responseSchema: QUESTION_LIST_SCHEMA,
    },
  });

  const rawJson = JSON.parse((structuredRes.text ?? '[]').trim());
  const questions = sanitizeExtractedQuestions(
    Array.isArray(rawJson) ? rawJson : [],
    'url_scrape',
    validUrl.toString(),
    pageTitle,
    hints
  );

  return {
    questions,
    pageTitle,
    method,
    extractedCharacters: pageText.length,
  };
}

export interface WebHarvestParams {
  level: ExamCategory;
  subject: string;
  board: string;
  year: number;
  type: QuestionType | 'BOTH';
  chapter?: string;
  count: number;
}

const CATEGORY_CONTEXT: Record<ExamCategory, string> = {
  SSC: 'Bangladesh SSC Board Exam (Secondary School Certificate)',
  HSC: 'Bangladesh HSC Board Exam (Higher Secondary Certificate)',
  Medical: 'Bangladesh Medical & Dental College Admission Test (MBBS / BDS / AFMC)',
  Engineering: 'Bangladesh Engineering University Admission Test (BUET / CKRUET - CUET, KUET, RUET / IUT / BUTEX)',
  DU: 'University of Dhaka (DU) Admission Test (Ka / Kha / Ga / IBA Unit)',
  RU_CU: 'Rajshahi University (RU) / Chattogram University (CU) / Jahangirnagar University (JU) Admission Test',
  Agri: 'Bangladesh Agricultural University Combined Cluster (Agri Cluster Admission Test)',
  GST: 'Bangladesh GST (General, Science and Technology) 24-University Combined Admission Test',
};

export async function harvestFromWeb(params: WebHarvestParams): Promise<{
  questions: DraftQuestion[];
  sources: Array<{ title: string; url: string }>;
}> {
  const ai = getAiClient();
  const clampedCount = Math.min(Math.max(params.count || 5, 1), 15);
  const typeDesc =
    params.type === 'BOTH'
      ? 'MCQ and CQ/Written questions appropriate for this exam format'
      : params.type === 'MCQ'
        ? 'MCQ (with 4 options ক, খ, গ, ঘ)'
        : params.type === 'Written'
          ? 'Written analytical/math problems (writtenPrompt + step-by-step writtenAnswer)'
          : 'CQ (সৃজনশীল with উদ্দীপক and ক, খ, গ, ঘ)';

  const examDesc = CATEGORY_CONTEXT[params.level] ?? params.level;

  const searchPrompt = `Search public Bangladesh educational question banks and past exam archives to collect ${clampedCount} authentic questions for:
- Exam: ${examDesc}
- Institution / Board / Unit: ${params.board}
- Subject: ${params.subject}
- Year / Session: ${params.year}
- Question Format: ${typeDesc}
${params.chapter ? `- Chapter / Topic focus: ${params.chapter}` : ''}

Provide complete question texts in the original exam language (Bangla for Bangla-medium subjects, English for English papers), with accurate options/answers/step-by-step solutions and chapter names.`;

  const groundedRes = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: searchPrompt,
    config: {
      tools: [{ googleSearch: {} }],
      systemInstruction:
        'You are a Bangladesh SSC, HSC, Medical, BUET/Engineering, DU, RU, CU, Agri, and GST Question Bank researcher. Search public past question archives on the web and compile real past exam questions with exact wording, options, solutions, and chapters.',
    },
  });

  const chunks = groundedRes.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sources: Array<{ title: string; url: string }> = [];
  const seenUrls = new Set<string>();

  for (const chunk of chunks) {
    const web = (chunk as { web?: { uri?: string; title?: string } }).web;
    if (web?.uri && !seenUrls.has(web.uri)) {
      seenUrls.add(web.uri);
      sources.push({
        url: web.uri,
        title: web.title || new URL(web.uri).hostname,
      });
    }
  }

  const rawFindings = (groundedRes.text ?? '').trim();
  if (!rawFindings) {
    throw new Error('Web search returned empty results. Try broadening the board/unit or year filter.');
  }

  const primarySource = sources[0];
  const structuredRes = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Convert the following researched ${params.level} (${params.board}, ${params.year}) ${params.subject} questions into structured JSON matching the schema.
Use level="${params.level}" and board="${params.board}".
- For MCQ: include 4 distinct options, accurate correctOptionIndex (0-3), and clear explanation.
- For CQ: include উদ্দীপক (stem) and 4 sub-questions (ক: 1, খ: 2, গ: 3, ঘ: 4).
- For Written (BUET / DU Ka written): include writtenPrompt, writtenAnswer, and writtenMarks.

RESEARCHED QUESTIONS:
${rawFindings}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: QUESTION_LIST_SCHEMA,
    },
  });

  const parsed = JSON.parse((structuredRes.text ?? '[]').trim());
  const questions = sanitizeExtractedQuestions(
    Array.isArray(parsed) ? parsed : [],
    'web_harvest',
    primarySource?.url,
    primarySource?.title || `${params.board} ${params.year} Archive`,
    {
      level: params.level,
      subject: params.subject,
      board: params.board,
      year: params.year,
      type: params.type,
    }
  );

  return { questions, sources };
}

export async function parseRawContent(params: {
  text?: string;
  imageBase64?: string;
  mimeType?: string;
  hints?: ScrapeHints;
}): Promise<{ questions: DraftQuestion[] }> {
  const ai = getAiClient();
  const hints = params.hints ?? {};
  const hintLines = [
    hints.level && hints.level !== 'AUTO' ? `Exam Category: ${hints.level}` : '',
    hints.subject && hints.subject !== 'AUTO' ? `Subject: ${hints.subject}` : '',
    hints.board && hints.board !== 'AUTO' ? `Board/University: ${hints.board}` : '',
    hints.year ? `Year: ${hints.year}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];

  if (params.imageBase64 && params.mimeType) {
    const cleanBase64 = params.imageBase64.replace(/^data:[^;]+;base64,/, '');
    parts.push({
      inlineData: {
        data: cleanBase64,
        mimeType: params.mimeType,
      },
    });
  }

  parts.push({
    text: `Extract and structure all Bangladesh exam questions (MCQ, CQ/সৃজনশীল, or Written) from the provided ${
      params.imageBase64 ? 'question paper image' : 'raw text / HTML'
    }.
Classify level as one of: "SSC", "HSC", "Medical", "Engineering", "DU", "RU_CU", "Agri", "GST".
If solutions or explanations are missing, generate accurate solutions.
${hintLines}

${params.text ? `RAW INPUT:\n${params.text.slice(0, 35000)}` : ''}`,
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction:
        'You are a Bangladesh Board & Admission exam digitization assistant. Extract all questions accurately in Bangla or English without losing formulas, options, CQ sub-parts, or written steps.',
      responseMimeType: 'application/json',
      responseSchema: QUESTION_LIST_SCHEMA,
    },
  });

  const parsed = JSON.parse((response.text ?? '[]').trim());
  const sourceType: SourceType = params.imageBase64 ? 'image_ocr' : 'raw_parse';
  const questions = sanitizeExtractedQuestions(
    Array.isArray(parsed) ? parsed : [],
    sourceType,
    undefined,
    params.imageBase64 ? 'Uploaded Question Paper Scan' : 'Pasted Text / HTML Import',
    hints
  );

  return { questions };
}
