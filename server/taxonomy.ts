import type { BatchLevel, Department, ExamCategory, QuestionItem } from '../src/types/question.ts';

const BANGLA_DIGIT_MAP: Record<string, string> = {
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

function asciiYearDigits(val: unknown): string {
  return String(val ?? '').replace(/[০-৯]/g, (d) => BANGLA_DIGIT_MAP[d] ?? d);
}

export function normalizeExamYear(rawYear: unknown, fallbackText = ''): number {
  const num = Number(rawYear);
  if (Number.isInteger(num) && num >= 1995 && num <= 2027) {
    return num;
  }
  const match = asciiYearDigits(`${rawYear ?? ''} ${fallbackText}`).match(/\b(199\d|20[0-2]\d)\b/);
  if (match) return Number(match[1]);
  const shortMatch = asciiYearDigits(fallbackText).match(/['’](\d{2})[-–](\d{2})/);
  if (shortMatch) return 2000 + Number(shortMatch[1]);
  return 2024;
}

export function normalizeSubjectName(
  rawSubject: string,
  level: ExamCategory,
  questionText = ''
): string {
  const s = rawSubject.replace(/\s+/g, ' ').trim();
  const lower = s.toLowerCase();

  // Standardize Physics variants
  if (
    lower.includes('physics 1st') ||
    lower.includes('পদার্থবিজ্ঞান ১ম') ||
    lower.includes('পদার্থ বিজ্ঞান ১ম')
  ) {
    return 'Physics 1st Paper (পদার্থবিজ্ঞান ১ম)';
  }
  if (
    lower.includes('physics 2nd') ||
    lower.includes('পদার্থবিজ্ঞান ২য়') ||
    lower.includes('পদার্থ বিজ্ঞান ২য়')
  ) {
    return 'Physics 2nd Paper (পদার্থবিজ্ঞান ২য়)';
  }
  if (
    lower === 'physics' ||
    lower.includes('পদার্থবিদ্যা') ||
    lower.includes('পদার্থবিজ্ঞান') ||
    lower.includes('পদার্থ বিজ্ঞান')
  ) {
    return 'Physics (পদার্থবিজ্ঞান)';
  }

  // Standardize Chemistry variants
  if (lower.includes('chemistry 1st') || lower.includes('রসায়ন ১ম') || lower.includes('রসায়ন ১ম')) {
    return 'Chemistry 1st Paper (রসায়ন ১ম)';
  }
  if (lower.includes('chemistry 2nd') || lower.includes('রসায়ন ২য়') || lower.includes('রসায়ন ২য়')) {
    return 'Chemistry 2nd Paper (রসায়ন ২য়)';
  }
  if (lower === 'chemistry' || lower.includes('রসায়ন') || lower.includes('রসায়ন')) {
    return 'Chemistry (রসায়ন)';
  }

  // Standardize Biology variants
  if (
    lower.includes('biology 1st') ||
    lower.includes('উদ্ভিদবিজ্ঞান') ||
    lower.includes('botany')
  ) {
    return 'Biology 1st Paper (উদ্ভিদবিজ্ঞান)';
  }
  if (
    lower.includes('biology 2nd') ||
    lower.includes('প্রাণিবিজ্ঞান') ||
    lower.includes('zoology')
  ) {
    return 'Biology 2nd Paper (প্রাণিবিজ্ঞান)';
  }
  if (lower.includes('biology') || lower.includes('জীববিজ্ঞান') || lower.includes('medical science')) {
    return 'Biology (জীববিজ্ঞান)';
  }

  // Standardize Math variants
  if (lower.includes('higher math 1st') || lower.includes('higher maths 1st') || lower.includes('উচ্চতর গণিত ১ম')) {
    return 'Higher Math 1st Paper (উচ্চতর গণিত ১ম)';
  }
  if (lower.includes('higher math 2nd') || lower.includes('higher maths 2nd') || lower.includes('উচ্চতর গণিত ২য়')) {
    return 'Higher Math 2nd Paper (উচ্চতর গণিত ২য়)';
  }
  if (lower.includes('higher math') || lower.includes('উচ্চতর গণিত')) {
    return 'Higher Math (উচ্চতর গণিত)';
  }
  if (lower.includes('general math') || lower.includes('সাধারণ গণিত') || lower === 'mathematics' || lower === 'গণিত') {
    return 'General Math (সাধারণ গণিত)';
  }

  // Standardize ICT, Bangla, English
  if (lower === 'ict' || lower.includes('তথ্য ও যোগাযোগ প্রযুক্তি') || lower.includes('তথ্য ও যোগাযোগ')) {
    return 'ICT (তথ্য ও যোগাযোগ প্রযুক্তি)';
  }
  if (lower.includes('bangla 1st') || lower.includes('বাংলা ১ম')) {
    return 'Bangla 1st Paper (বাংলা ১ম পত্র)';
  }
  if (lower.includes('bangla 2nd') || lower.includes('বাংলা ২য়')) {
    return 'Bangla 2nd Paper (বাংলা ২য় পত্র)';
  }
  if (lower === 'bangla' || lower === 'বাংলা' || lower.includes('বাংলা ভাষা')) {
    return 'Bangla (বাংলা)';
  }
  if (lower.includes('english 1st') || lower.includes('ইংরেজি ১ম')) {
    return 'English 1st Paper';
  }
  if (lower.includes('english 2nd') || lower.includes('ইংরেজি ২য়')) {
    return 'English 2nd Paper';
  }
  if (lower === 'english' || lower.includes('ইংরেজি')) {
    return 'English';
  }

  // Standardize Commerce subjects
  if (lower.includes('accounting 1st') || lower.includes('হিসাববিজ্ঞান ১ম')) {
    return 'Accounting 1st Paper (হিসাববিজ্ঞান ১ম)';
  }
  if (lower.includes('accounting 2nd') || lower.includes('হিসাববিজ্ঞান ২য়')) {
    return 'Accounting 2nd Paper (হিসাববিজ্ঞান ২য়)';
  }
  if (lower.includes('accounting') || lower.includes('হিসাববিজ্ঞান')) {
    return 'Accounting (হিসাববিজ্ঞান)';
  }
  if (lower.includes('finance') || lower.includes('ফিন্যান্স') || lower.includes('ব্যাংকিং')) {
    return 'Finance & Banking (ফিন্যান্স ও ব্যাংকিং)';
  }
  if (lower.includes('business') || lower.includes('ব্যবসায়') || lower.includes('ব্যবসায়') || lower.includes('management')) {
    return 'Business Organization & Management (ব্যবসায় সংগঠন)';
  }

  // Standardize Arts / Humanities subjects
  if (lower.includes('economics 2nd') || lower.includes('অর্থনীতি ২য়') || lower.includes('অর্থনীতি দ্বিতীয়')) {
    return 'Economics 2nd Paper (অর্থনীতি ২য়)';
  }
  if (lower.includes('economics') || lower.includes('অর্থনীতি')) {
    return 'Economics (অর্থনীতি)';
  }
  if (lower.includes('civics') || lower.includes('পৌরনীতি')) {
    return 'Civics & Good Governance (পৌরনীতি ও সুশাসন)';
  }
  if (lower.includes('geography') || lower.includes('ভূগোল')) {
    return 'Geography (ভূগোল)';
  }
  if (lower.includes('history') || lower.includes('ইতিহাস')) {
    return 'History (ইতিহাস)';
  }
  if (
    lower.includes('bgs') ||
    lower.includes('global studies') ||
    lower.includes('বাংলাদেশ ও বিশ্বপরিচয়') ||
    lower.includes('বাওবি')
  ) {
    return 'Bangladesh & Global Studies (বাওবি)';
  }
  if (lower.includes('general science') || lower.includes('সাধারণ বিজ্ঞান')) {
    return 'General Science (সাধারণ বিজ্ঞান)';
  }
  if (lower.includes('religion') || lower.includes('ইসলাম') || lower.includes('ধর্ম')) {
    return 'Religion & Moral Studies (ধর্ম ও নৈতিক শিক্ষা)';
  }
  if (lower.includes('সাধারণ জ্ঞান') || lower.includes('general knowledge') || lower === 'gk') {
    return 'General Knowledge (সাধারণ জ্ঞান)';
  }

  // Infer subject from question keywords when upstream tag is missing / generic / job-exam noise
  const isNoisy =
    !s ||
    lower === 'general' ||
    lower.includes('assistant programmer') ||
    lower.includes('question bank');

  if (isNoisy) {
    const q = questionText.toLowerCase();
    if (level === 'Medical') {
      if (/(মোল|বিক্রিয়া|অম্ল|ক্ষার|যৌগ|ইলেকট্রন|পরমাণু|অক্সিডেশন|ph)/i.test(q)) {
        return 'Chemistry (রসায়ন)';
      }
      if (/(বেগ|ত্বরণ|বল|রোধ|ভোল্ট|তরঙ্গ|আলোক|ভেক্টর|তাপগতি)/i.test(q)) {
        return 'Physics (পদার্থবিজ্ঞান)';
      }
      if (/\b(the|which|synonym|antonym|correct sentence|preposition|idiom|voice|narration)\b/i.test(q)) {
        return 'English';
      }
      if (/(মস্তিষ্ক|রক্ত|হৃৎপিণ্ড|অস্থি|কোষ|শালোকসংশ্লেষণ|ক্লোরোপ্লাস্ট|ডিএনএ|এনজাইম|ফুসফুস|কিডনি|ভিটামিন|স্নায়ু)/i.test(q)) {
        return 'Biology (জীববিজ্ঞান)';
      }
      return 'Biology & Medical Science';
    }
    if (/(ভেক্টর|ত্বরণ|গতিসূত্র|নিউটন|তরঙ্গ|তড়িৎ|চৌম্বক|আলোক|এন্ট্রপি)/i.test(q)) {
      return 'Physics (পদার্থবিজ্ঞান)';
    }
    if (/(মোল|বিক্রিয়া|যোজ্যতা|পর্যায় সারণি|জারণ|বিজারণ|অ্যালকেন|হাইড্রোকার্বন)/i.test(q)) {
      return 'Chemistry (রসায়ন)';
    }
    if (/(সালোকসংশ্লেষণ|মাইটোসিস|মিয়োসিস|কোষ|ডিএনএ|উদ্ভিদ|প্রাণী|শ্রেণিবিন্যাস)/i.test(q)) {
      return 'Biology (জীববিজ্ঞান)';
    }
    if (/(ম্যাট্রিক্স|নির্ণায়ক|সমাকলন|অন্তরীকরণ|ত্রিকোণমিতি|সমাধান কর|বৃত্তের সমীকরণ)/i.test(q)) {
      return 'Higher Math (উচ্চতর গণিত)';
    }
    if (/(জাবেদা|খতিয়ান|রেওয়ামিল|নগদান বই|হিসাববিজ্ঞান|মালিকানা স্বত্ব|শেয়ার|ঋণপত্র)/i.test(q)) {
      return 'Accounting (হিসাববিজ্ঞান)';
    }
    if (/(চাহিদা|যোগান|জিডিপি|মুদ্রাস্ফীতি|ব্যাংকিং|সুদের হার|বাজেট)/i.test(q)) {
      return 'Economics (অর্থনীতি)';
    }
    if (/(সংবিধান|নাগরিক|গণতন্ত্র|পৌরনীতি|মুক্তিযুদ্ধ|বঙ্গবন্ধু|ভাষা আন্দোলন)/i.test(q)) {
      return 'Civics & General Knowledge';
    }
    if (/(অক্টাল|বাইনারি|হেক্সাডেসিমাল|লজিক গেট|এইচটিএমএল|ডাটাবেস|ইন্টারনেট)/i.test(q)) {
      return 'ICT (তথ্য ও যোগাযোগ প্রযুক্তি)';
    }
    return 'General Knowledge (সাধারণ জ্ঞান)';
  }

  return s;
}

export function inferBatch(level: ExamCategory): BatchLevel {
  return level === 'SSC' ? 'SSC' : 'HSC';
}

export function inferDepartment(
  subject: string,
  level: ExamCategory,
  board = ''
): Department {
  const s = subject.toLowerCase();
  const b = board.toLowerCase();

  // Commerce subjects & units
  if (
    s.includes('accounting') ||
    s.includes('হিসাববিজ্ঞান') ||
    s.includes('finance') ||
    s.includes('ফিন্যান্স') ||
    s.includes('ব্যাংকিং') ||
    s.includes('business') ||
    s.includes('ব্যবসায়') ||
    s.includes('ব্যবসায়') ||
    s.includes('management') ||
    s.includes('marketing') ||
    b.includes('ga unit') ||
    b.includes('business') ||
    b.includes('c unit')
  ) {
    return 'Commerce';
  }

  // Arts / Humanities subjects & units
  if (
    s.includes('economics') ||
    s.includes('অর্থনীতি') ||
    s.includes('civics') ||
    s.includes('পৌরনীতি') ||
    s.includes('geography') ||
    s.includes('ভূগোল') ||
    s.includes('history') ||
    s.includes('ইতিহাস') ||
    s.includes('sociology') ||
    s.includes('সমাজবিজ্ঞান') ||
    s.includes('logic') ||
    s.includes('যুক্তিবিদ্যা') ||
    s.includes('global studies') ||
    s.includes('বাওবি') ||
    s.includes('general knowledge') ||
    s.includes('সাধারণ জ্ঞান') ||
    b.includes('kha') ||
    b.includes('humanities') ||
    b.includes('b unit')
  ) {
    return 'Arts';
  }

  // Common compulsory subjects (Bangla, English, ICT, General Math, Religion, General Science)
  if (
    s.includes('bangla') ||
    s.includes('বাংলা') ||
    s.includes('english') ||
    s.includes('ইংরেজি') ||
    s.includes('ict') ||
    s.includes('তথ্য ও যোগাযোগ') ||
    s.includes('general math') ||
    s.includes('সাধারণ গণিত') ||
    s.includes('religion') ||
    s.includes('ধর্ম') ||
    s.includes('general science') ||
    s.includes('সাধারণ বিজ্ঞান')
  ) {
    // Admission English / Bangla in Medical stays Common or Science? Medical is Science track, while HSC/SSC Bangla/Eng/ICT is Common!
    if (level === 'Medical' || level === 'Engineering') return 'Science';
    return 'Common';
  }

  // Science subjects & science admission tracks
  if (
    s.includes('physics') ||
    s.includes('পদার্থ') ||
    s.includes('chemistry') ||
    s.includes('রসায়ন') ||
    s.includes('রসায়ন') ||
    s.includes('biology') ||
    s.includes('জীববিজ্ঞান') ||
    s.includes('উদ্ভিদবিজ্ঞান') ||
    s.includes('প্রাণিবিজ্ঞান') ||
    s.includes('higher math') ||
    s.includes('উচ্চতর গণিত') ||
    level === 'Medical' ||
    level === 'Engineering' ||
    level === 'Agri' ||
    b.includes('science') ||
    b.includes('ka') ||
    b.includes('a unit')
  ) {
    return 'Science';
  }

  return 'Common';
}

export function normalizeQuestionTaxonomy<
  T extends Omit<QuestionItem, 'id' | 'createdAt'> | QuestionItem
>(item: T): T & { batch: BatchLevel; department: Department } {
  const promptSample =
    item.questionText || item.stem || item.writtenPrompt || '';
  const year = normalizeExamYear(item.year, `${item.board} ${item.chapter}`);
  const subject = normalizeSubjectName(item.subject, item.level, promptSample);
  const batch = item.batch || inferBatch(item.level);
  const department = inferDepartment(subject, item.level, item.board);

  return {
    ...item,
    year,
    subject,
    batch,
    department,
  } as T & { batch: BatchLevel; department: Department };
}
