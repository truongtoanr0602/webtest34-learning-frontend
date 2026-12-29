import type { DraftBlock, DraftExercise, DraftState } from './draft-model.js';

// Bộ sinh biến thể đáp án chấp nhận (issue #54). Chỉ sinh biến thể khác chữ; khác biệt kiểu gõ (gạch nối và khoảng cách quanh
// "-", dấu . ? ! cuối câu, nháy cong, tước hiệu Mr/Mr., rút gọn, chính tả Anh–Mỹ, hoa/thường) do backend tự bỏ qua lúc chấm
// (normalizeText trong learning-domain.ts) nên không sinh nữa. Dấu phẩy backend không bỏ qua nên vẫn sinh bản bỏ phẩy.
export const MAX_ANSWER_VARIANTS = 30;

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const ORDINALS: [string, string][] = [['1st', 'first'], ['2nd', 'second'], ['3rd', 'third'], ['4th', 'fourth'], ['5th', 'fifth'], ['6th', 'sixth'], ['7th', 'seventh'], ['8th', 'eighth'], ['9th', 'ninth'], ['10th', 'tenth']];

// Mỗi luật đổi một chỗ; tổ hợp nhiều luật ra sau trong thứ tự ưu tiên.
const SUBSTITUTIONS: [RegExp, string][] = [
  ...ORDINALS.flatMap(([digit, word]): [RegExp, string][] => [[new RegExp(`\\b${digit}\\b`, 'gi'), word], [new RegExp(`\\b${word}\\b`, 'gi'), digit]]),
  ...NUMBER_WORDS.slice(1).flatMap((word, index): [RegExp, string][] => [[new RegExp(`(?<![\\d.,])\\b${index + 1}\\b(?![.,]?\\d)`, 'g'), word], [new RegExp(`\\b${word}\\b`, 'gi'), String(index + 1)]]),
  // sb / sth / sw chỉ khi đứng riêng (\b hai phía); không còn so <-> someone (làm "so tired" thành "someone tired").
  [/\bsb's\b/gi, "somebody's"], [/\bsomebody's\b/gi, "sb's"],
  [/\bsb\b/gi, 'somebody'], [/\bsomebody\b/gi, 'sb'],
  [/\bsth\b/gi, 'something'], [/\bsomething\b/gi, 'sth'],
  [/\bsw\b/gi, 'somewhere'], [/\bsomewhere\b/gi, 'sw'],
  // Đơn vị chỉ khi đứng sau số.
  [/\b(\d+)\s*kms?\b/gi, '$1 kilometres'], [/\b(\d+)\s*kilomet(?:re|er)s?\b/gi, '$1 km'],
  [/\b(\d+)\s*m\b/gi, '$1 metres'], [/\b(\d+)\s*met(?:re|er)s?\b/gi, '$1 m'],
  [/\b(\d+)\s*cms?\b/gi, '$1 centimetres'], [/\b(\d+)\s*centimet(?:re|er)s?\b/gi, '$1 cm'],
  [/\b(\d+)\s*kgs?\b/gi, '$1 kilograms'], [/\b(\d+)\s*kilograms?\b/gi, '$1 kg'],
  [/\b(\d+)\s*hrs?\b/gi, '$1 hours'], [/\b(\d+)\s*hours?\b/gi, '$1 hr'],
  [/\b(\d+)\s*mins?\b/gi, '$1 minutes'], [/\b(\d+)\s*minutes?\b/gi, '$1 min'],
  [/\b(\d+)\s*secs?\b/gi, '$1 seconds'], [/\b(\d+)\s*seconds?\b/gi, '$1 sec'],
  [/\b(\d+)\s*wks?\b/gi, '$1 weeks'], [/\b(\d+)\s*weeks?\b/gi, '$1 wk'],
  [/\b(\d+)\s*yrs?\b/gi, '$1 years'], [/\b(\d+)\s*years?\b/gi, '$1 yr'],
  // Viết tắt; "no." chỉ khi đứng trước số (không còn "no way" -> "number way").
  [/\bapprox\b\.?/gi, 'approximately'], [/\bapproximately\b/gi, 'approx.'],
  [/\binfo\b\.?/gi, 'information'], [/\binformation\b/gi, 'info.'],
  [/\bdept\b\.?/gi, 'department'], [/\bdepartment\b/gi, 'dept.'],
  [/\btel\b\.?/gi, 'telephone'], [/\btelephone\b/gi, 'tel.'],
  [/\bno\.?\s*(?=\d)/gi, 'number '], [/\bnumber\s+(?=\d)/gi, 'no. '],
  [/\be\.g\.?(?!\w)/gi, 'for example'], [/\bfor example\b/gi, 'e.g.'],
  [/\bi\.e\.?(?!\w)/gi, 'that is'], [/\bthat is\b/gi, 'i.e.'],
  // Từ ghép: chỉ danh sách chọn lọc, không bịa dạng viết liền cho từ khác. Cặp chỉ khác gạch nối/khoảng trắng (check-in/check in)
  // không cần vì backend coi là một.
  [/\bwell-being\b/gi, 'wellbeing'], [/\bwellbeing\b/gi, 'well-being'],
  [/\btimetable\b/gi, 'time table'], [/\btime table\b/gi, 'timetable'],
  [/\bpostbox\b/gi, 'post box'], [/\bpost box\b/gi, 'postbox'],
  [/\be-mail\b/gi, 'email'], [/\bemail\b/gi, 'e-mail'],
  [/\bweekend\b/gi, 'week end'], [/\bweek end\b/gi, 'weekend'],
  [/\bonline\b/gi, 'on-line'], [/\bon-line\b/gi, 'online'],
  [/\bwebsite\b/gi, 'web site'], [/\bweb site\b/gi, 'website'],
  [/\bhomework\b/gi, 'home work'], [/\bhome work\b/gi, 'homework'],
  // Ký hiệu.
  [/\$\s*(\d+)\b/g, '$1 dollars'], [/(\d+)\s*\$/g, '$1 dollars'],
  [/£\s*(\d+)\b/g, '$1 pounds'],
  [/(\d+)\s*%/g, '$1 percent'], [/(\d+)\s*per ?cent\b/gi, '$1%']
];

// Khóa khử trùng mô phỏng phần backend bỏ qua (hoa/thường, khoảng trắng, nháy, gạch nối giữa chữ, dấu cuối câu).
function variantKey(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[\u2018\u2019\u02BC`\u00B4]/g, "'")
    .replace(/(?<=\p{L})\s*-\s*(?=\p{L})/gu, ' ').replace(/\s*[.?!]+$/u, '').replace(/\s+/g, ' ').trim();
}

function applyOnce(item: string): string[] {
  const out: string[] = [];
  for (const [pattern, replacement] of SUBSTITUTIONS) {
    pattern.lastIndex = 0;
    if (!pattern.test(item)) continue;
    pattern.lastIndex = 0;
    out.push(item.replace(pattern, replacement).replace(/\s+/g, ' ').trim());
  }
  return out;
}

export function expandSentenceVariantsWithInfo(sentences: unknown = []): { variants: string[], truncated: boolean } {
  const list: unknown[] = Array.isArray(sentences) ? sentences : [sentences];
  const ordered: string[] = [];
  const seen = new Set<string>();
  const add = (value: string) => {
    const clean = value.replace(/\s+/gu, ' ').trim();
    const key = variantKey(clean);
    if (!clean || seen.has(key)) return false;
    seen.add(key);
    ordered.push(clean);
    return true;
  };

  // Tầng 0: đáp án gốc và cú pháp soạn đề student(s), (the) hospital.
  const roots: string[] = [];
  for (const s of list) {
    if (!s || typeof s !== 'string') continue;
    const clean = s.normalize('NFKC').trim().replace(/\s+/gu, ' ');
    if (!clean) continue;
    const forms = [clean];
    if (/\(\s*s\s*\)/i.test(clean)) forms.push(clean.replace(/\(\s*s\s*\)/gi, ''), clean.replace(/\(\s*s\s*\)/gi, 's'));
    else if (/\([^)]+\)/.test(clean)) forms.push(clean.replace(/\(([^)]+)\)/g, ''), clean.replace(/\(([^)]+)\)/g, '$1'));
    for (const form of forms) if (add(form)) roots.push(ordered[ordered.length - 1]);
  }
  // Tầng 1: đổi một chỗ; tầng 2: tổ hợp (đổi thêm trên kết quả tầng 1); cuối cùng bản bỏ dấu phẩy.
  let frontier = roots.filter(root => !/[()]/.test(root));
  for (let depth = 0; depth < 2; depth += 1) {
    const next: string[] = [];
    for (const item of frontier) for (const variant of applyOnce(item)) if (add(variant)) next.push(variant);
    frontier = next;
  }
  for (const item of [...ordered]) if (item.includes(',')) add(item.replace(/,/g, ''));

  return { variants: ordered.slice(0, MAX_ANSWER_VARIANTS), truncated: ordered.length > MAX_ANSWER_VARIANTS };
}

export function expandSentenceVariants(sentences: unknown = []): string[] {
  return expandSentenceVariantsWithInfo(sentences).variants;
}

// Dùng cho nút "Sinh biến thể": báo người soạn khi bị cắt ở MAX_ANSWER_VARIANTS thay vì cắt ngầm.
export function expandVariantsForButton(sentences: unknown, warn: (message: string) => void = message => globalThis.alert?.(message)): string[] {
  const { variants, truncated } = expandSentenceVariantsWithInfo(sentences);
  if (truncated) warn(variantTruncationMessage());
  return variants;
}

export function variantTruncationMessage(): string {
  return `Đáp án này sinh nhiều hơn ${MAX_ANSWER_VARIANTS} biến thể nên Studio chỉ giữ ${MAX_ANSWER_VARIANTS} biến thể đầu (đáp án gốc và các biến thể đổi một chỗ được ưu tiên). Kiểm tra danh sách và thêm tay nếu thiếu.`;
}

export function generateHangmanHint(targetText = '') {
  if (!targetText || typeof targetText !== 'string') return '';
  const clean = targetText.trim();
  if (!clean) return '';

  return clean
    .replace(/\s*-\s*/g, ' - ')
    .replace(/[a-zA-Z]+/g, (word) => {
      if (word.length <= 1) return word;
      const first = word[0];
      const underscores = Array(word.length - 1).fill('_').join(' ');
      return `${first} ${underscores}`;
    });
}

export function validateListeningOrderUniqueness(events: { rank?: unknown, [key: string]: any }[]) {
  if (!Array.isArray(events) || events.length < 2) {
    return { isValid: false, duplicates: [], missingRanks: [] };
  }
  const total = events.length;
  const ranksSeen = new Map();
  const duplicates = [];

  for (const ev of events) {
    const r = Number(ev.rank);
    if (!Number.isFinite(r) || r < 1) continue;
    const count = (ranksSeen.get(r) || 0) + 1;
    ranksSeen.set(r, count);
    if (count === 2) {
      duplicates.push(r);
    }
  }

  const missingRanks = [];
  for (let i = 1; i <= total; i++) {
    if (!ranksSeen.has(i)) {
      missingRanks.push(i);
    }
  }

  const isValid = duplicates.length === 0 && missingRanks.length === 0 && ranksSeen.size === total;
  return { isValid, duplicates, missingRanks };
}

export function extractParagraphLabels(passage = '') {
  if (!passage || typeof passage !== 'string') return [];
  const labels = new Set();
  const pattern = /(?:Paragraph\s+([A-Z])|\[([A-Z])\])/gi;
  let match;
  while ((match = pattern.exec(passage)) !== null) {
    const letter = (match[1] || match[2] || '').toUpperCase();
    if (letter) labels.add(letter);
  }
  return Array.from(labels).sort();
}

export function computeCorrectionScore(answer: any, gradingKey: Record<string, any> = {}) {
  const maxScore = Number(gradingKey.maxScore) || 1;
  if (!answer || typeof answer !== 'object') {
    return { score: 0, maxScore, isErrorCorrect: false, isCorrectionCorrect: false };
  }

  const rawError = String(answer.error || '').trim().toLowerCase();
  const rawCorrection = String(answer.correction || '').trim().toLowerCase();

  const expectedErrors = (gradingKey.expectedErrors || []).map((e: unknown) => String(e).trim().toLowerCase());
  const expectedCorrections = (gradingKey.expectedCorrections || []).map((c: unknown) => String(c).trim().toLowerCase());

  const isErrorCorrect = expectedErrors.length > 0 && expectedErrors.includes(rawError);
  const isCorrectionCorrect = expectedCorrections.length > 0 && expectedCorrections.includes(rawCorrection);

  const scoringRule = gradingKey.scoringRule || 'split_points';
  let score = 0;

  if (scoringRule === 'all_or_nothing') {
    score = (isErrorCorrect && isCorrectionCorrect) ? maxScore : 0;
  } else {
    if (isErrorCorrect && isCorrectionCorrect) {
      score = maxScore;
    } else if (isErrorCorrect || isCorrectionCorrect) {
      score = maxScore / 2;
    } else {
      score = 0;
    }
  }

  return { score, maxScore, isErrorCorrect, isCorrectionCorrect };
}

export function tokenizeSentence(input: unknown): string[] {
  if (!input || typeof input !== 'string') return [];
  const trimmed = input.trim();
  if (!trimmed) return [];

  // Check if contains brackets like [She] [has worked]
  if (trimmed.includes('[') && trimmed.includes(']')) {
    const bracketMatches = trimmed.match(/\[([^\]]+)\]/g);
    if (bracketMatches && bracketMatches.length > 0) {
      return bracketMatches.map(m => m.slice(1, -1).trim()).filter(Boolean);
    }
  }

  // Check if contains slash separator /
  if (trimmed.includes('/')) {
    return trimmed.split('/').map(t => t.trim()).filter(Boolean);
  }

  // Fallback to space-separated words
  return trimmed.split(/\s+/).filter(Boolean);
}

export function scrambleTokens<T>(tokens: T[]): T[] {
  if (!Array.isArray(tokens) || tokens.length <= 1) {
    return Array.isArray(tokens) ? [...tokens] : [];
  }
  const copy = [...tokens];
  let shuffled = [...copy];
  for (let attempt = 0; attempt < 10; attempt++) {
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const isSame = shuffled.every((val, idx) => val === copy[idx]);
    if (!isSame) break;
  }
  return shuffled;
}

export function scoreTransformationAnswer(studentAnswer: unknown, gradingKey?: Record<string, any> | null) {
  const maxScore = Number(gradingKey?.maxScore) || 1;
  if (!studentAnswer || typeof studentAnswer !== 'string') {
    return { score: 0, isCorrect: false };
  }
  const acceptedList = Array.isArray(gradingKey?.accepted) ? gradingKey.accepted : [];
  if (acceptedList.length === 0) {
    return { score: 0, isCorrect: false };
  }

  const norm = (str: string) => {
    let s = (str || '').normalize(gradingKey?.normalization?.unicode || 'NFKC');
    if (gradingKey?.normalization?.caseInsensitive !== false) {
      s = s.toLowerCase();
    }
    s = s.replace(/\s+/g, ' ').trim();
    s = s.replace(/[.!?]+$/, '').trim();
    return s;
  };

  const rawAns = norm(studentAnswer);
  if (!rawAns) {
    return { score: 0, isCorrect: false };
  }

  // 1. Direct match with accepted variants
  for (const acc of acceptedList) {
    if (rawAns === norm(acc)) {
      return { score: maxScore, isCorrect: true };
    }
  }

  // 2. Strip prefix and suffix if student typed reconstructed full sentence
  const prefix = norm(gradingKey?.framePrefix || '');
  const suffix = norm(gradingKey?.frameSuffix || '');

  let stripped = rawAns;
  if (prefix && stripped.startsWith(prefix)) {
    stripped = stripped.slice(prefix.length).trim();
  }
  if (suffix && stripped.endsWith(suffix)) {
    stripped = stripped.slice(0, stripped.length - suffix.length).trim();
  }
  stripped = norm(stripped);

  if (stripped) {
    for (const acc of acceptedList) {
      if (stripped === norm(acc)) {
        return { score: maxScore, isCorrect: true };
      }
    }
  }

  // 3. Match against full reconstructed sentence from accepted answer
  for (const acc of acceptedList) {
    const fullConstructed = norm(`${gradingKey?.framePrefix || ''} ${acc} ${gradingKey?.frameSuffix || ''}`);
    if (rawAns === fullConstructed) {
      return { score: maxScore, isCorrect: true };
    }
  }

  return { score: 0, isCorrect: false };
}

export const COMMON_IPA_SYMBOLS = [
  'æ', 'θ', 'ð', 'ʃ', 'ʒ', 'tʃ', 'dʒ', 'ŋ', 'ʌ', 'ɔː', 'ə', 'ɜː', 'ˈ', 'ˌ'
];

export function formatIpaTranscription(rawIpa: unknown): string {
  if (!rawIpa || typeof rawIpa !== 'string') return '';
  const trimmed = rawIpa.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && trimmed.endsWith('/') && trimmed.length > 2) {
    return trimmed;
  }
  const clean = trimmed.replace(/^\/+|\/+$/g, '').trim();
  return clean ? `/${clean}/` : '';
}

export function formatOptionDisplayLetter(optId: unknown, index = 0): string {
  if (typeof optId === 'string') {
    const trimmed = optId.trim();
    const matchOptLetter = trimmed.match(/^opt_([a-zA-Z])$/i);
    if (matchOptLetter) return matchOptLetter[1].toUpperCase();
    const matchOptNum = trimmed.match(/^opt_([0-9]+)$/i);
    if (matchOptNum) {
      const num = parseInt(matchOptNum[1], 10);
      if (num >= 1 && num <= 26) return String.fromCharCode(64 + num);
    }
    if (/^[A-Za-z]$/.test(trimmed)) return trimmed.toUpperCase();
  }
  const safeIdx = typeof index === 'number' && index >= 0 ? index : 0;
  return String.fromCharCode(65 + safeIdx);
}

export function isShortQaEligibleFor2Col(items: { prompt?: string }[]): boolean {
  if (!Array.isArray(items) || items.length <= 1) return false;
  return items.every(item => {
    const prompt = (item.prompt || '').trim();
    const clean = prompt.replace(/<[^>]+>/g, '').trim();
    const hasComplexHtml = /<(?:table|tbody|tr|td|th|img|figure|video|audio|blockquote|hr)\b/i.test(prompt);
    return clean.length > 0 && clean.length <= 100 && !hasComplexHtml;
  });
}

export function batchGenerateExerciseVocabVariants(block: DraftBlock | null | undefined, targetExercise: DraftExercise | null | undefined, draftState: DraftState | null | undefined): number {
  if (!block || !Array.isArray(block.items) || !targetExercise || !draftState) return 0;
  const targetExerciseId = targetExercise.exerciseId;
  const vocabItems = block.items.filter(it =>
    it.exerciseId === targetExerciseId && it.interactionType === 'text_select_pair'
  );

  let updatedCount = 0;
  vocabItems.forEach(item => {
    const rawWord = (item.targetWord || item.prompt || '').trim();
    if (!rawWord) return;

    if (!draftState.gradingKey) draftState.gradingKey = { items: {} };
    if (!draftState.gradingKey.items) draftState.gradingKey.items = {};

    let currentKey = draftState.gradingKey.items[item.itemVersionId!];
    if (!currentKey) {
      currentKey = {
        graderType: 'accepted_text_exact_option',
        accepted: [],
        expectedOptionId: (item.options && item.options[0]) ? item.options[0].id : ''
      };
      draftState.gradingKey.items[item.itemVersionId!] = currentKey;
    }

    const currentAccepted = Array.isArray(currentKey.accepted) ? currentKey.accepted.filter(Boolean) : [];
    const generatedVariants = expandSentenceVariants([rawWord]);

    const merged = Array.from(new Set([...currentAccepted, ...generatedVariants])).slice(0, 40);
    currentKey.accepted = merged;
    updatedCount++;
  });

  return updatedCount;
}
