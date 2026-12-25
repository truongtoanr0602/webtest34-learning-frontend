// NGUỒN: file .ts này; language-deduction.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
// Diễn giải cách trừ Grammar/Vocab của rubric v2 bằng lời thường, dùng chung cho kết quả học viên, màn chấm giáo viên và Studio.
// Quy tắc tính điểm nằm ở backend (`languageDeduction` trong rubric-v2.ts); `languageDeductionRule` dưới đây là bản sao
// chỉ để mô tả trước trong Studio, phải giữ khớp với backend.

export interface LanguageFeedback {
  maxScore: number;
  scoreEarned: number;
  independentErrors?: number;
  perErrorDeduction?: number;
  waivedErrors?: number;
  countedErrors?: number;
  maxCountedErrors?: number;
}

const fmt = (value: number): string => String(Number(Number(value || 0).toFixed(2)));

export const LANGUAGE_WAIVED_ERRORS: Record<string, number> = { '03': 2, '34': 0, '45': 0 };
export function languageDeductionRule(maxScore: number): { perErrorDeduction: number, maxCountedErrors: number } {
  if (maxScore > 2) return { perErrorDeduction: 0.5, maxCountedErrors: 5 };
  if (maxScore >= 1) return { perErrorDeduction: 0.5, maxCountedErrors: 3 };
  return { perErrorDeduction: 0.25, maxCountedErrors: 3 };
}

// Kết quả đã chấm: "3 lỗi × 0.5", "7 lỗi, tính tối đa 5 × 0.5", "3 lỗi, miễn 2 lỗi đầu, 1 × 0.5". Bài chấm theo cách cũ
// (không có perErrorDeduction) chỉ ghi số lỗi.
export function languageDeductionNote(language: LanguageFeedback | null | undefined): string {
  if (!language) return '';
  const errors = Number(language.independentErrors) || 0;
  if (!errors) return 'Không có lỗi độc lập';
  if (language.perErrorDeduction === undefined) return `${errors} lỗi độc lập`;
  const waived = Number(language.waivedErrors) || 0;
  const counted = Number(language.countedErrors) || 0;
  const parts = [`${errors} lỗi`];
  if (waived) parts.push(`miễn ${waived} lỗi đầu`);
  const capped = counted < errors - waived;
  if (counted) parts.push(`${capped ? `tính tối đa ${counted}` : `${counted}`} × ${fmt(language.perErrorDeduction)}`);
  return waived || capped ? parts.join(', ') : `${errors} lỗi × ${fmt(language.perErrorDeduction)}`;
}

// Mô tả trước cho người ra đề trong Studio.
export function describeLanguageRule(maxScore: number, level: string): string {
  const { perErrorDeduction, maxCountedErrors } = languageDeductionRule(maxScore);
  const waived = LANGUAGE_WAIVED_ERRORS[level] ?? 0;
  const floor = Math.max(0, maxScore - perErrorDeduction * maxCountedErrors);
  return `${waived ? `miễn ${waived} lỗi đầu, sau đó ` : ''}mỗi lỗi độc lập trừ ${fmt(perErrorDeduction)} điểm, tính tối đa ${maxCountedErrors} lỗi (thấp nhất còn ${fmt(floor)} điểm)`;
}
