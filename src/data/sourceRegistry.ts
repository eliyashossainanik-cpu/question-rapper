import type { ExamCategory } from '../types/question';

export type SourceAccessType =
  | 'fast_html'
  | 'sitemap_crawl'
  | 'open_dataset'
  | 'ai_extract'
  | 'login_gated';

export interface SourceEntry {
  id: string;
  name: string;
  domain: string;
  url: string;
  categories: ExamCategory[];
  formats: Array<'MCQ' | 'CQ' | 'Written'>;
  access: SourceAccessType;
  estimatedVolume: string;
  notes: string;
  scrapeAction?: {
    kind: 'site_crawl' | 'dataset_bulk' | 'single_url' | 'raw_ocr';
    targetUrl: string;
    datasetPresetId?: string;
    defaultPages?: number;
  };
}

export interface OpenDatasetSpec {
  id: string;
  name: string;
  provider: 'Hugging Face' | 'GitHub';
  category: ExamCategory;
  subject: string;
  totalRowsLabel: string;
  description: string;
  type: 'hf_paginated' | 'github_csv_list' | 'direct_url_list';
  datasetId?: string;
  split?: string;
  maxRowsAvailable?: number;
  csvUrls?: Array<{ label: string; category: ExamCategory; subject: string; url: string }>;
  sampleUrl: string;
}

export const OPEN_DATASET_SPECS: OpenDatasetSpec[] = [
  {
    id: 'hf-banglamedqa',
    name: 'BanglaMedQA (Medical / Dental / AFMC)',
    provider: 'Hugging Face',
    category: 'Medical',
    subject: 'Biology & Medical Science',
    totalRowsLabel: '2,999 MCQs',
    description: 'MBBS, BDS & AFMC past admission MCQs (1990–2024) via direct CSV (no rate limits).',
    type: 'direct_url_list',
    sampleUrl:
      'https://huggingface.co/datasets/ajwad-abrar/BanglaMedQA/resolve/main/BanglaMMedBench.csv',
    csvUrls: [
      {
        label: 'BanglaMedQA Core CSV',
        category: 'Medical',
        subject: 'Biology & Medical Science',
        url: 'https://huggingface.co/datasets/ajwad-abrar/BanglaMedQA/resolve/main/bangla-med-qa.csv',
      },
      {
        label: 'BanglaMMedBench Full CSV (~3,000)',
        category: 'Medical',
        subject: 'Biology & Medical Science',
        url: 'https://huggingface.co/datasets/ajwad-abrar/BanglaMedQA/resolve/main/BanglaMMedBench.csv',
      },
    ],
  },
  {
    id: 'gh-benqa-all',
    name: 'BEnQA Official SSC & HSC Science CSVs',
    provider: 'GitHub',
    category: 'HSC',
    subject: 'Physics, Chemistry, Math & Biology',
    totalRowsLabel: '12,086 MCQs (13 CSVs)',
    description:
      'Parallel Bengali & English NCTB 10th (SSC) & 12th (HSC) Physics, Chemistry, Math I/II, Biology I/II MCQs.',
    type: 'github_csv_list',
    sampleUrl:
      'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/12th-Physics-I.csv',
    csvUrls: [
      {
        label: 'SSC Physics (10th)',
        category: 'SSC',
        subject: 'Physics (পদার্থবিজ্ঞান)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/10th-Physics.csv',
      },
      {
        label: 'SSC Chemistry (10th)',
        category: 'SSC',
        subject: 'Chemistry (রসায়ন)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/10th-Chemistry.csv',
      },
      {
        label: 'SSC Biology (10th)',
        category: 'SSC',
        subject: 'Biology (জীববিজ্ঞান)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/10th-Biology.csv',
      },
      {
        label: 'SSC General Math (10th)',
        category: 'SSC',
        subject: 'General Math (সাধারণ গণিত)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/10th-Math.csv',
      },
      {
        label: 'SSC Higher Math (10th)',
        category: 'SSC',
        subject: 'Higher Math (উচ্চতর গণিত)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/10th-Math-II.csv',
      },
      {
        label: 'HSC Physics 1st (12th)',
        category: 'HSC',
        subject: 'Physics 1st Paper (পদার্থবিজ্ঞান ১ম)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/12th-Physics-I.csv',
      },
      {
        label: 'HSC Physics 2nd (12th)',
        category: 'HSC',
        subject: 'Physics 2nd Paper (পদার্থবিজ্ঞান ২য়)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/12th-Physics-II.csv',
      },
      {
        label: 'HSC Chemistry 1st (12th)',
        category: 'HSC',
        subject: 'Chemistry 1st Paper (রসায়ন ১ম)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/12th-Chemistry-I.csv',
      },
      {
        label: 'HSC Chemistry 2nd (12th)',
        category: 'HSC',
        subject: 'Chemistry 2nd Paper (রসায়ন ২য়)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/12th-Chemistry-II.csv',
      },
      {
        label: 'HSC Biology 1st (12th)',
        category: 'HSC',
        subject: 'Biology 1st Paper (উদ্ভিদবিজ্ঞান)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/12th-Biology-I.csv',
      },
      {
        label: 'HSC Biology 2nd (12th)',
        category: 'HSC',
        subject: 'Biology 2nd Paper (প্রাণিবিজ্ঞান)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/12th-Biology-II.csv',
      },
      {
        label: 'HSC Higher Math 1st (12th)',
        category: 'HSC',
        subject: 'Higher Math 1st Paper (উচ্চতর গণিত ১ম)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/12th-Math-I.csv',
      },
      {
        label: 'HSC Higher Math 2nd (12th)',
        category: 'HSC',
        subject: 'Higher Math 2nd Paper (উচ্চতর গণিত ২য়)',
        url: 'https://raw.githubusercontent.com/sheikhshafayat/BEnQA/master/data/BEnQA/12th-Math-II.csv',
      },
    ],
  },
  {
    id: 'hf-bangla-mmlu',
    name: 'Bangla-MMLU (All Academic Subjects)',
    provider: 'Hugging Face',
    category: 'HSC',
    subject: 'Bangla, English, Science & GK',
    totalRowsLabel: '87,869 MCQs',
    description: 'Massive Bengali academic MCQ benchmark (rate-limited batches via HF API).',
    type: 'hf_paginated',
    datasetId: 'hishab/bangla-mmlu',
    split: 'test',
    maxRowsAvailable: 14750,
    sampleUrl:
      'https://datasets-server.huggingface.co/rows?dataset=hishab%2Fbangla-mmlu&config=default&split=test&offset=0&length=100',
  },
  {
    id: 'hf-hsc-biology',
    name: 'HSC Biology Bangla Dataset',
    provider: 'Hugging Face',
    category: 'HSC',
    subject: 'Biology (জীববিজ্ঞান)',
    totalRowsLabel: '10,000 Q&A',
    description: 'Direct JSONL stream of HSC Biology chapter-wise questions & Bangla written answers.',
    type: 'direct_url_list',
    sampleUrl:
      'https://huggingface.co/datasets/3amthoughts/hsc-biology-bangla-dataset/resolve/main/dataset.jsonl',
    csvUrls: [
      {
        label: 'HSC Biology Full JSONL (10,000 Q&A)',
        category: 'HSC',
        subject: 'Biology (জীববিজ্ঞান)',
        url: 'https://huggingface.co/datasets/3amthoughts/hsc-biology-bangla-dataset/resolve/main/dataset.jsonl',
      },
    ],
  },
];

export const SOURCE_DIRECTORY: SourceEntry[] = [
  // Open Datasets
  {
    id: 'src-banglamedqa',
    name: 'BanglaMedQA Dataset (Hugging Face)',
    domain: 'huggingface.co',
    url: 'https://huggingface.co/datasets/ajwad-abrar/BanglaMedQA',
    categories: ['Medical'],
    formats: ['MCQ'],
    access: 'open_dataset',
    estimatedVolume: '2,999 MCQs',
    notes: 'Full MBBS / BDS / AFMC past papers (1990–2024) with answers & Bangla explanations.',
    scrapeAction: {
      kind: 'dataset_bulk',
      targetUrl: OPEN_DATASET_SPECS[0].sampleUrl,
      datasetPresetId: 'hf-banglamedqa',
    },
  },
  {
    id: 'src-benqa',
    name: 'BEnQA Parallel Science Bank (GitHub)',
    domain: 'github.com',
    url: 'https://github.com/SheikhShafayat/BEnQA/tree/master/data/BEnQA',
    categories: ['SSC', 'HSC'],
    formats: ['MCQ'],
    access: 'open_dataset',
    estimatedVolume: '13 Subject CSVs (~14,000+ MCQs)',
    notes: 'Official SSC & HSC Physics, Chemistry, Math I/II, Biology I/II in Bangla & English.',
    scrapeAction: {
      kind: 'dataset_bulk',
      targetUrl: OPEN_DATASET_SPECS[1].sampleUrl,
      datasetPresetId: 'gh-benqa-all',
    },
  },
  {
    id: 'src-bangla-mmlu',
    name: 'Bangla-MMLU Benchmark (Hugging Face)',
    domain: 'huggingface.co',
    url: 'https://huggingface.co/datasets/hishab/bangla-mmlu',
    categories: ['SSC', 'HSC', 'DU', 'GST'],
    formats: ['MCQ'],
    access: 'open_dataset',
    estimatedVolume: '87,869 MCQs',
    notes: 'Largest open Bengali academic MCQ corpus (test: 14,750, validation: 72,944).',
    scrapeAction: {
      kind: 'dataset_bulk',
      targetUrl: OPEN_DATASET_SPECS[2].sampleUrl,
      datasetPresetId: 'hf-bangla-mmlu',
    },
  },
  {
    id: 'src-hsc-bio-hf',
    name: 'HSC Biology Bangla Q&A (Hugging Face)',
    domain: 'huggingface.co',
    url: 'https://huggingface.co/datasets/3amthoughts/hsc-biology-bangla-dataset',
    categories: ['HSC', 'Medical'],
    formats: ['Written'],
    access: 'open_dataset',
    estimatedVolume: '10,000 Q&A',
    notes: 'Chapter-tagged HSC Biology short & analytical written questions with Bangla answers.',
    scrapeAction: {
      kind: 'dataset_bulk',
      targetUrl: OPEN_DATASET_SPECS[3].sampleUrl,
      datasetPresetId: 'hf-hsc-biology',
    },
  },

  // OurSchool.bd (789 chapter pages via sitemap)
  {
    id: 'os-hsc',
    name: 'OurSchool BD — HSC Board Archive',
    domain: 'ourschool.bd',
    url: 'https://ourschool.bd/explore/HSC%20Exams/Physics%201st%20Paper/Chapter-4%3A%20Newtonian%20Mechanics',
    categories: ['HSC'],
    formats: ['MCQ'],
    access: 'sitemap_crawl',
    estimatedVolume: '81 Chapters (~2,000+ MCQs)',
    notes: 'Zero-LLM fast HTML parser; auto-discovers all HSC chapters from sitemap.xml with Board & Year tags.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://ourschool.bd/explore',
      defaultPages: 25,
    },
  },
  {
    id: 'os-ssc',
    name: 'OurSchool BD — SSC Board Archive',
    domain: 'ourschool.bd',
    url: 'https://ourschool.bd/explore/SSC%20Exams/Chemistry/%E0%A6%85%E0%A6%A7%E0%A7%8D%E0%A6%AF%E0%A6%BE%E0%A7%9F-%E0%A7%A8%E0%A6%83%20%E0%A6%AA%E0%A6%A6%E0%A6%BE%E0%A6%B0%E0%A7%8D%E0%A6%A5%E0%A7%87%E0%A6%B0%20%E0%A6%85%E0%A6%AC%E0%A6%B8%E0%A7%8D%E0%A6%A5%E0%A6%BE',
    categories: ['SSC'],
    formats: ['MCQ'],
    access: 'sitemap_crawl',
    estimatedVolume: '175 Chapters (~4,300+ MCQs)',
    notes: 'All SSC chapters across Science, General Math & ICT from ourschool.bd/sitemap.xml.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://ourschool.bd/explore',
      defaultPages: 25,
    },
  },
  {
    id: 'os-varsity',
    name: 'OurSchool BD — Varsity Ka (DU / RU / CU / GST)',
    domain: 'ourschool.bd',
    url: 'https://ourschool.bd/explore/Varsity%20Ka/Physics%202nd%20Paper/%E0%A6%85%E0%A6%A7%E0%A7%8D%E0%A6%AF%E0%A6%BE%E0%A7%9F-%E0%A7%A6%E0%A7%A8%E0%A6%83%20%E0%A6%B8%E0%A7%8D%E0%A6%A5%E0%A6%BF%E0%A6%B0%20%E0%A6%A4%E0%A7%9C%E0%A6%BF%E0%A7%8E',
    categories: ['DU', 'RU_CU', 'GST'],
    formats: ['MCQ'],
    access: 'sitemap_crawl',
    estimatedVolume: '496 Chapters (~12,000+ MCQs)',
    notes: 'Largest open Varsity Ka question directory covering DU, RU, CU, JU & GST.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://ourschool.bd/explore',
      defaultPages: 30,
    },
  },
  {
    id: 'os-eng',
    name: 'OurSchool BD — BUET / KUET / CUET / RUET',
    domain: 'ourschool.bd',
    url: 'https://ourschool.bd/explore/BUET%20-%20KUET%20-%20CUET%20-%20RUET/Chemistry%202nd%20Paper/Chapter%202%3A%20Organic%20Chemistry',
    categories: ['Engineering'],
    formats: ['MCQ'],
    access: 'sitemap_crawl',
    estimatedVolume: '13 Chapters (~325+ MCQs)',
    notes: 'Direct Engineering chapter archive with institution & year badges.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl:
        'https://ourschool.bd/explore/BUET%20-%20KUET%20-%20CUET%20-%20RUET/Chemistry%202nd%20Paper/Chapter%202%3A%20Organic%20Chemistry',
      defaultPages: 15,
    },
  },

  // Satt Academy (paginated tracks)
  {
    id: 'sa-mat',
    name: 'Satt Academy — Medical (MAT & DAT)',
    domain: 'sattacademy.com',
    url: 'https://sattacademy.com/ques-bank/mat/mcq',
    categories: ['Medical'],
    formats: ['MCQ'],
    access: 'fast_html',
    estimatedVolume: '3,724+ MCQs (?page=1..248)',
    notes: 'Auto-paginates across ?page=1..N; extracts question, 4 options, exact answer key & tags.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://sattacademy.com/ques-bank/mat/mcq',
      defaultPages: 20,
    },
  },
  {
    id: 'sa-dat',
    name: 'Satt Academy — Dental (DAT)',
    domain: 'sattacademy.com',
    url: 'https://sattacademy.com/ques-bank/dat/mcq',
    categories: ['Medical'],
    formats: ['MCQ'],
    access: 'fast_html',
    estimatedVolume: '1,200+ MCQs',
    notes: 'BDS Dental admission archive with auto-pagination.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://sattacademy.com/ques-bank/dat/mcq',
      defaultPages: 15,
    },
  },
  {
    id: 'sa-buet',
    name: 'Satt Academy — BUET & Engineering Cluster',
    domain: 'sattacademy.com',
    url: 'https://sattacademy.com/ques-bank/buet/mcq',
    categories: ['Engineering'],
    formats: ['MCQ'],
    access: 'fast_html',
    estimatedVolume: '2,000+ MCQs',
    notes: 'Also covers /ques-bank/engineering-cluster-admission-test/mcq.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://sattacademy.com/ques-bank/buet/mcq',
      defaultPages: 15,
    },
  },
  {
    id: 'sa-du',
    name: 'Satt Academy — Dhaka University (DU)',
    domain: 'sattacademy.com',
    url: 'https://sattacademy.com/ques-bank/dhaka-university/mcq',
    categories: ['DU'],
    formats: ['MCQ'],
    access: 'fast_html',
    estimatedVolume: '3,000+ MCQs',
    notes: 'Past DU Ka, Kha & Ga unit questions with unit/year tags.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://sattacademy.com/ques-bank/dhaka-university/mcq',
      defaultPages: 20,
    },
  },
  {
    id: 'sa-ru-cu',
    name: 'Satt Academy — Rajshahi & Chattogram Uni (RU/CU)',
    domain: 'sattacademy.com',
    url: 'https://sattacademy.com/ques-bank/rajshahi-university/mcq',
    categories: ['RU_CU'],
    formats: ['MCQ'],
    access: 'fast_html',
    estimatedVolume: '2,500+ MCQs',
    notes: 'Also /ques-bank/chittagong-university/mcq & Jahangirnagar University.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://sattacademy.com/ques-bank/rajshahi-university/mcq',
      defaultPages: 15,
    },
  },
  {
    id: 'sa-agri',
    name: 'Satt Academy — Agri Cluster & BAU',
    domain: 'sattacademy.com',
    url: 'https://sattacademy.com/ques-bank/agriculture-cluster-admission-test/mcq',
    categories: ['Agri'],
    formats: ['MCQ'],
    access: 'fast_html',
    estimatedVolume: '1,000+ MCQs',
    notes: 'Combined 9-University Agri cluster + /bangladesh-agricultural-university/mcq.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://sattacademy.com/ques-bank/agriculture-cluster-admission-test/mcq',
      defaultPages: 15,
    },
  },
  {
    id: 'sa-gst',
    name: 'Satt Academy — GST Cluster (24 Universities)',
    domain: 'sattacademy.com',
    url: 'https://sattacademy.com/ques-bank/gucch-biswbidzalygst/mcq',
    categories: ['GST'],
    formats: ['MCQ'],
    access: 'fast_html',
    estimatedVolume: '1,000+ MCQs',
    notes: 'GST A, B & C unit admission questions with year & subject tags.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://sattacademy.com/ques-bank/gucch-biswbidzalygst/mcq',
      defaultPages: 15,
    },
  },

  // Obhyash.com (383 question-bank URLs in sitemap)
  {
    id: 'ob-hsc',
    name: 'Obhyash — HSC Board Chapter Bank',
    domain: 'obhyash.com',
    url: 'https://obhyash.com/question-bank/hsc',
    categories: ['HSC'],
    formats: ['MCQ'],
    access: 'sitemap_crawl',
    estimatedVolume: '180+ Chapters (10-Year Boards)',
    notes: 'Clean SSR cards with Dhaka/Rajshahi/Cumilla Board tags, answer keys & Bangla tips.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://obhyash.com/question-bank/hsc',
      defaultPages: 25,
    },
  },
  {
    id: 'ob-ssc',
    name: 'Obhyash — SSC Board Chapter Bank',
    domain: 'obhyash.com',
    url: 'https://obhyash.com/question-bank/ssc',
    categories: ['SSC'],
    formats: ['MCQ'],
    access: 'sitemap_crawl',
    estimatedVolume: '180+ Chapters (10-Year Boards)',
    notes: 'All SSC subjects & chapters extracted directly without AI overhead.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://obhyash.com/question-bank/ssc',
      defaultPages: 25,
    },
  },

  // Proborton.org (All Engineering, Varsity, Medical & 9 Boards)
  {
    id: 'pr-eng',
    name: 'Proborton — BUET / CKRUET / IUT / BUTEX',
    domain: 'proborton.org',
    url: 'https://proborton.org/question-bank/buet/2024',
    categories: ['Engineering'],
    formats: ['MCQ'],
    access: 'fast_html',
    estimatedVolume: '10–20 Free MCQs / Year Page',
    notes: 'Covers /buet, /ckruet, /kuet, /ruet, /cuet, /iut, /butex, /mist (2018–2025).',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://proborton.org/question-bank/buet/2024',
      defaultPages: 10,
    },
  },
  {
    id: 'pr-med-du-gst',
    name: 'Proborton — Medical / DU-A / Agri / GST',
    domain: 'proborton.org',
    url: 'https://proborton.org/question-bank/du-a-unit',
    categories: ['Medical', 'DU', 'Agri', 'GST'],
    formats: ['MCQ'],
    access: 'fast_html',
    estimatedVolume: '10–20 Free MCQs / Exam Page',
    notes: 'Includes /medical, /du-a-unit, /agri-cluster, /gst, /sust & all 9 HSC Boards.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://proborton.org/question-bank/du-a-unit',
      defaultPages: 10,
    },
  },

  // LessonKits (Verified CQ/MCQ blog posts)
  {
    id: 'lk-cq',
    name: 'LessonKits — HSC & SSC CQ Sets',
    domain: 'lessonkits.com',
    url: 'https://lessonkits.com/blog/class/hsc/',
    categories: ['HSC', 'SSC'],
    formats: ['CQ'],
    access: 'fast_html',
    estimatedVolume: '25+ Full Sets (24 CQs/page = 600+ CQs)',
    notes: 'Zero-LLM parser extracts full উদ্দীপক + ক, খ, গ, ঘ creative questions directly.',
    scrapeAction: {
      kind: 'site_crawl',
      targetUrl: 'https://lessonkits.com/blog/class/hsc/',
      defaultPages: 10,
    },
  },

  // Login-Gated / Proprietary Reference
  {
    id: 'ref-chorcha',
    name: 'Chorcha (Dashboard & Question Bank)',
    domain: 'chorcha.net',
    url: 'https://chorcha.net/question-bank',
    categories: ['SSC', 'HSC', 'Medical', 'Engineering', 'DU', 'RU_CU', 'Agri', 'GST'],
    formats: ['MCQ', 'CQ', 'Written'],
    access: 'login_gated',
    estimatedVolume: 'Auth Required',
    notes: 'Requires authenticated session cookie; copy text or screenshot into Paste / Scan tab.',
    scrapeAction: {
      kind: 'raw_ocr',
      targetUrl: 'https://chorcha.net/question-bank',
    },
  },
  {
    id: 'ref-jachaai',
    name: 'Jachaai Training Ground',
    domain: 'jachaai.com',
    url: 'https://jachaai.com/training-ground',
    categories: ['HSC', 'Medical', 'Engineering', 'DU', 'GST'],
    formats: ['MCQ'],
    access: 'login_gated',
    estimatedVolume: 'Auth Required',
    notes: 'Protected by NextAuth login wall; cannot be crawled anonymously.',
    scrapeAction: {
      kind: 'raw_ocr',
      targetUrl: 'https://jachaai.com/training-ground',
    },
  },
  {
    id: 'ref-udvash-pdf',
    name: 'Udvash / Unmesh / Retina / Board PDFs',
    domain: 'udvash-unmesh.com',
    url: 'https://udvash-unmesh.com',
    categories: ['HSC', 'Medical', 'Engineering', 'DU', 'RU_CU', 'Agri', 'GST'],
    formats: ['MCQ', 'CQ', 'Written'],
    access: 'login_gated',
    estimatedVolume: 'PDF / Image Scan',
    notes: 'Upload page photos or paste copied PDF text in Paste / Scan tab to convert to JSON/Excel.',
    scrapeAction: {
      kind: 'raw_ocr',
      targetUrl: 'https://udvash-unmesh.com',
    },
  },
];
