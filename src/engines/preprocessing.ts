export interface PreprocessedResult {
  originalText: string;
  normalizedText: string;
  tokens: string[];
  emojis: string[];
  exclamationCount: number;
  questionCount: number;
  elongatedWords: string[];
  isEmptyOrInvalid: boolean;
  invalidReason?: string;
  contentHash: string;
}

const PERSIAN_STOP_WORDS = new Set([
  'از', 'به', 'در', 'با', 'برای', 'که', 'این', 'آن', 'را', 'و', 'هم', 'تا', 'بر',
  'یا', 'اگر', 'چون', 'پس', 'یک', 'دو', 'سه', 'چه', 'چرا', 'کجا', 'چطور',
  'من', 'تو', 'او', 'ما', 'شما', 'آنها', 'خود', 'هر', 'همه', 'هیچ', 'فقط',
  'دیگه', 'دیگر', 'دیگ', 'توی', 'رو', 'واسه', 'بابت', 'درباره', 'راجع',
  'است', 'هست', 'بود', 'شد', 'شده', 'میشه', 'می‌شه', 'داره', 'دارم', 'دارد',
  'کرد', 'کردم', 'کردن', 'کنید', 'کنند', 'باشه', 'باشد', 'نیز', 'البته',
]);

const ARABIC_TO_PERSIAN_CHAR: Record<string, string> = {
  ي: 'ی',
  ى: 'ی',
  ئ: 'ی',
  ك: 'ک',
  ة: 'ه',
  ۀ: 'ه',
  أ: 'ا',
  إ: 'ا',
  آ: 'آ',
  ؤ: 'و',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

const B_START = '(?<=^|[\\s،.!؟])';
const B_END = '(?=$|[\\s،.!؟])';

const INFORMAL_PERSIAN_NORMALIZATION: Array<[RegExp, string]> = [
  [new RegExp(`${B_START}می\\s+([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]+)`, 'g'), 'می$1'],
  [new RegExp(`${B_START}نمی\\s+([آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی]+)`, 'g'), 'نمی$1'],
  [new RegExp(`${B_START}خیلی\\s+هم${B_END}`, 'g'), 'خیلی'],
  [new RegExp(`${B_START}چرا\\s+که${B_END}`, 'g'), 'چون'],
  [new RegExp(`${B_START}بهم${B_END}`, 'g'), 'به من'],
  [new RegExp(`${B_START}واسم${B_END}`, 'g'), 'برای من'],
  [new RegExp(`${B_START}نمیده${B_END}`, 'g'), 'نمیدهد'],
  [new RegExp(`${B_START}نمیکنه${B_END}`, 'g'), 'نمیکند'],
  [new RegExp(`${B_START}نمیشه${B_END}`, 'g'), 'نمیشود'],
  [new RegExp(`${B_START}نداره${B_END}`, 'g'), 'ندارد'],
  [new RegExp(`${B_START}کنده${B_END}`, 'g'), 'کند است'],
  [new RegExp(`${B_START}میده${B_END}`, 'g'), 'میدهد'],
  [new RegExp(`${B_START}میگه${B_END}`, 'g'), 'میگوید'],
  [new RegExp(`${B_START}میاره${B_END}`, 'g'), 'میآورد'],
  [new RegExp(`${B_START}عالیه${B_END}`, 'g'), 'عالی است'],
  [new RegExp(`${B_START}خوبه${B_END}`, 'g'), 'خوب است'],
  [new RegExp(`${B_START}بده${B_END}`, 'g'), 'بد است'],
  [new RegExp(`${B_START}گرونه${B_END}`, 'g'), 'گران است'],
  [new RegExp(`${B_START}نامرغوب${B_END}`, 'g'), 'بی‌کیفیت'],
];

const EMOJI_REGEX = /[\p{Extended_Pictographic}]/gu;

function computeStableHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function maskPii(text: string): string {
  let out = text.replace(/(?:\+98|0)?9\d{9}/g, '[تلفن]');
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[ایمیل]');
  return out;
}

export function isPersianStopWord(token: string): boolean {
  return PERSIAN_STOP_WORDS.has(token);
}

export function preprocessPersianText(
  rawText: string,
  options: { normalizeDigitsToLatin?: boolean } = {}
): PreprocessedResult {
  const originalText = typeof rawText === 'string' ? rawText : '';
  const trimmed = originalText.trim();

  if (!trimmed || trimmed.length < 3) {
    return {
      originalText,
      normalizedText: '',
      tokens: [],
      emojis: [],
      exclamationCount: 0,
      questionCount: 0,
      elongatedWords: [],
      isEmptyOrInvalid: true,
      invalidReason: 'متن خالی یا بسیار کوتاه است.',
      contentHash: computeStableHash(trimmed),
    };
  }

  const emojis = Array.from(trimmed.matchAll(EMOJI_REGEX)).map((m) => m[0]);
  const exclamationCount = (trimmed.match(/[!！]/g) || []).length;
  const questionCount = (trimmed.match(/[?؟]/g) || []).length;

  let text = trimmed;
  // Remove diacritics / tatweel
  text = text.replace(/[\u064B-\u065F\u0670\u0640]/g, '');
  // Replace zero-width non-joiner with space for tokenization uniformity while keeping readability
  text = text.replace(/\u200c/g, ' ');

  const normalizeDigits = options.normalizeDigitsToLatin !== false;
  let mapped = '';
  for (const ch of text) {
    const rep = ARABIC_TO_PERSIAN_CHAR[ch];
    if (rep && (!/\d/.test(rep) || normalizeDigits)) {
      mapped += rep;
    } else {
      mapped += ch;
    }
  }
  text = mapped;

  // Detect elongated words (e.g. عالیییی) before collapsing
  const elongatedWords: string[] = [];
  const rawWords = text.split(/\s+/);
  const collapsedWords = rawWords.map((w) => {
    if (/(.)\1{2,}/u.test(w)) {
      elongatedWords.push(w);
      return w.replace(/(.)\1{2,}/gu, '$1');
    }
    return w;
  });
  text = collapsedWords.join(' ');

  for (const [pattern, replacement] of INFORMAL_PERSIAN_NORMALIZATION) {
    text = text.replace(pattern, replacement);
  }

  // Normalize punctuation spacing
  text = text
    .replace(EMOJI_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokenText = text
    .replace(/[!؟?.,،؛:()«»"\[\]{}\/\\\-_=+*&^%$#@~`<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = tokenText
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const hasPersianOrMeaningfulLetters = /[\u0600-\u06FFa-zA-Z]{2,}/.test(text);
  if (!hasPersianOrMeaningfulLetters && emojis.length === 0) {
    return {
      originalText,
      normalizedText: text,
      tokens,
      emojis,
      exclamationCount,
      questionCount,
      elongatedWords,
      isEmptyOrInvalid: true,
      invalidReason: 'متن فاقد واژگان یا علائم معنادار است.',
      contentHash: computeStableHash(tokenText || trimmed),
    };
  }

  return {
    originalText,
    normalizedText: text,
    tokens,
    emojis,
    exclamationCount,
    questionCount,
    elongatedWords,
    isEmptyOrInvalid: false,
    contentHash: computeStableHash(tokenText || text),
  };
}
