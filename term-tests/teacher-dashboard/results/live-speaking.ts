// NGUỒN: file .ts này; live-speaking.js do `npm run build` sinh ra.
// Điểm Speaking chấm trực tiếp (34 Phase 2 Test 1/2): giáo viên nhập 0–10, bước 0,5, hoặc "Vắng" ngay trong bảng kết quả.
// Backend kiểm tra lại mọi giá trị; ở đây chỉ đọc ô nhập để báo lỗi sớm.

export interface LiveSpeakingScore { earned?: number | null, maximum?: number, absent?: boolean, carriedOver?: boolean }
export type SpeakingInput = { score: number | null } | { absent: true };

export const LIVE_SPEAKING_MAX = 10;
export const LIVE_SPEAKING_REASON = 'Chưa nhập điểm Speaking';
export const LIVE_SPEAKING_HINT = 'Nhập 0–10 (bước 0,5), gõ V nếu học viên vắng Speaking, để trống để xoá. Enter để lưu và xuống học viên kế tiếp.';

export function liveSpeakingPath(classId: string, assignmentId: string, attemptId: string): string {
  return `/api/teacher/classes/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignmentId)}/attempts/${encodeURIComponent(attemptId)}/live-speaking`;
}

// null = giá trị không hợp lệ.
export function parseSpeakingInput(raw: string): SpeakingInput | null {
  const text = String(raw ?? '').trim();
  if (!text) return { score: null };
  if (/^(v|vắng|vang)$/iu.test(text)) return { absent: true };
  if (!/^\d{1,2}([.,]\d)?$/u.test(text)) return null;
  const score = Number(text.replace(',', '.'));
  return score <= LIVE_SPEAKING_MAX && Number.isInteger(score * 2) ? { score } : null;
}

export function speakingInputValue(score: LiveSpeakingScore | null | undefined): string {
  if (!score) return '';
  return score.absent ? 'Vắng' : String(score.earned ?? '');
}

export function speakingCellText(score: LiveSpeakingScore | null | undefined): string {
  if (!score) return '—';
  return score.absent ? 'Vắng' : `${score.earned}/${score.maximum ?? LIVE_SPEAKING_MAX}`;
}
