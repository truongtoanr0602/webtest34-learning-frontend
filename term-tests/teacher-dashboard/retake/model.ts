// NGUỒN: file .ts này; model.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
// Hàm thuần của trang Buổi thi lại: đường dẫn API, thân yêu cầu, nhãn hiển thị, link học viên.

export type RetakeMode = 'exam' | 'self';
export type RetakeType = 'thi_bu' | 'nang_diem';

// Khung giờ cố định của trung tâm (theo phiếu đăng ký thi lại); QM vẫn gõ được khung khác.
export const RETAKE_SLOT_PRESETS: readonly string[] = [
  'Chiều T2 (13h45 - 17h00)',
  'Tối T4 (18h30 - 21h00)',
  'Sáng T6 (9h30 - 12h00)',
  'Sáng T7 (9h15 - 12h00)'
];

const enc = encodeURIComponent;
export const retakePaths = {
  sessions: (status = '') => `/api/teacher/retake-sessions${status ? `?status=${enc(status)}` : ''}`,
  session: (id: string) => `/api/teacher/retake-sessions/${enc(id)}`,
  students: (id: string) => `/api/teacher/retake-sessions/${enc(id)}/students`,
  student: (id: string, entryId: string) => `/api/teacher/retake-sessions/${enc(id)}/students/${enc(entryId)}`,
  close: (id: string) => `/api/teacher/retake-sessions/${enc(id)}/close`,
  room: (id: string) => `/api/teacher/retake-sessions/${enc(id)}/exam/room`,
  start: (id: string) => `/api/teacher/retake-sessions/${enc(id)}/exam/start`,
  selfProctoring: (id: string) => `/api/teacher/retake-sessions/${enc(id)}/exam/self-proctoring`,
  results: (id: string) => `/api/teacher/retake-sessions/${enc(id)}/results`,
  forms: (courseCode = '', originalAssignmentId = '') => {
    const query = [courseCode ? `courseCode=${enc(courseCode)}` : '', originalAssignmentId ? `originalAssignmentId=${enc(originalAssignmentId)}` : ''].filter(Boolean).join('&');
    return `/api/teacher/retake-forms${query ? `?${query}` : ''}`;
  },
  classes: () => '/api/teacher/classes',
  classAssignments: (classId: string) => `/api/teacher/classes/${enc(classId)}/assignments`,
  assignmentStudents: (classId: string, assignmentId: string) => `/api/teacher/classes/${enc(classId)}/assignments/${enc(assignmentId)}/results?pageSize=100`,
  scoreCap: (id: string, entryId: string) => `/api/teacher/retake-sessions/${enc(id)}/students/${enc(entryId)}/score-cap`,
  portalSuggestion: (classId: string, assignmentId: string) => `/api/teacher/classes/${enc(classId)}/assignments/${enc(assignmentId)}/portal-retake-suggestion`,
  portalLink: (classId: string, assignmentId: string) => `/api/teacher/classes/${enc(classId)}/assignments/${enc(assignmentId)}/portal-retake-link`
};

export interface CreateSessionForm {
  sessionDate: string;
  slotLabel: string;
  mode: string;
  exitLimit?: string | number | null;
  closesAt?: string | null;
}

// Đọc form tạo buổi thành thân yêu cầu; trả lỗi tiếng Việt khi thiếu trường (máy chủ vẫn kiểm tra lại).
export function buildCreateSessionBody(form: CreateSessionForm): { ok: true, body: Record<string, unknown> } | { ok: false, error: string } {
  const sessionDate = String(form.sessionDate || '').trim();
  const slotLabel = String(form.slotLabel || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) return { ok: false, error: 'Hãy chọn ngày thi.' };
  if (!slotLabel) return { ok: false, error: 'Hãy chọn hoặc nhập khung giờ.' };
  if (form.mode !== 'exam' && form.mode !== 'self') return { ok: false, error: 'Hãy chọn chế độ thi.' };
  const body: Record<string, unknown> = { sessionDate, slotLabel, mode: form.mode };
  if (form.mode === 'self') {
    const exitLimit = Number(form.exitLimit);
    if (form.exitLimit === '' || form.exitLimit === null || form.exitLimit === undefined || !Number.isInteger(exitLimit) || exitLimit < 0 || exitLimit > 50) {
      return { ok: false, error: 'Tự giám sát cần số lần rời màn hình cho phép (0–50).' };
    }
    body.exitLimit = exitLimit;
  }
  if (form.closesAt) {
    const date = new Date(form.closesAt);
    if (Number.isNaN(date.getTime())) return { ok: false, error: 'Hạn nộp bài không hợp lệ.' };
    body.closesAt = date.toISOString();
  }
  return { ok: true, body };
}

export function retakeTypeLabel(type: string | null | undefined): string {
  return type === 'thi_bu' ? 'Thi bù' : (type === 'nang_diem' ? 'Thi nâng điểm' : '—');
}

// Cột Portal ghi điểm theo loại thi: thi bù ghi vào cột bài test gốc, thi nâng điểm ghi vào cột "(Thi lại)".
export function portalColumnLabel(type: string | null | undefined): string {
  return type === 'thi_bu' ? 'Cột Portal bài test gốc' : 'Cột Portal "(Thi lại)"';
}

// Kèm tên các cột Webtest đọc được từ Portal để QM/IT đối chiếu khi cột có trên Portal mà không được nhận.
export function missingPortalColumnText(type: string | null | undefined, portalTestNames?: string[] | null): string {
  const base = type === 'thi_bu'
    ? 'Không tìm thấy cột bài test gốc của lớp trên Portal. Hãy kiểm tra lại với IT trước khi đẩy điểm.'
    : 'Không tìm thấy cột "(Thi lại)" của lớp gốc trên Portal. Tên cột cần có chữ "Thi lại", ví dụ "Test 3 (Thi lại)".';
  if (!Array.isArray(portalTestNames)) return base;
  const names = portalTestNames.map(n => String(n ?? '').trim() || '(cột không tên)');
  return `${base} ${names.length ? `Các cột Portal của lớp: ${names.join('; ')}.` : 'Portal chưa có cột nào cho lớp này.'}`;
}

// Nút "Chặn điểm" cạnh điểm học viên thi nâng điểm: điểm Portal = min(điểm thi lại, mức trần chuẩn đầu ra của khối).
export function scoreCapControlHtml(student: { retakeType?: string | null, scoreCap?: number | null, scoreCapApplied?: boolean, entryId?: string | null }): string {
  if (student.retakeType !== 'nang_diem' || !student.scoreCap || !student.entryId) return '';
  const applied = Boolean(student.scoreCapApplied);
  const entry = String(student.entryId).replace(/[^0-9a-f-]/gi, '');
  return applied
    ? `<div class="retake-cap"><span class="retake-badge" data-status="open">Đã chặn · trần ${student.scoreCap}</span> <button type="button" class="btn-secondary btn-sm" data-score-cap="${entry}" data-applied="true">Bỏ chặn</button></div>`
    : `<div class="retake-cap"><button type="button" class="btn-secondary btn-sm" data-score-cap="${entry}" data-applied="false">Chặn điểm (trần ${student.scoreCap})</button></div>`;
}

// Đề thi lại của bài gốc đã chọn; chưa có thì hướng dẫn tạo ở Test Studio.
export function retakeFormOptionsHtml(forms: { formVersionId: string, title: string, version?: number, testTitle?: string | null }[]): string {
  if (!forms.length) return '<option value="">Bài test này chưa có đề thi lại đã phát hành (tạo ở Test Studio → Đề thi lại)</option>';
  const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
  return (forms.length > 1 ? '<option value="">— Chọn đề thi lại —</option>' : '')
    + forms.map(f => `<option value="${esc(f.formVersionId)}">${esc(f.title)}${f.version ? ` · v${f.version}` : ''}</option>`).join('');
}

export function retakeModeLabel(mode: string | null | undefined): string {
  return mode === 'exam' ? 'Thi tập trung' : (mode === 'self' ? 'Tự giám sát' : '—');
}

export function retakeSessionStatusLabel(status: string | null | undefined): string {
  return status === 'open' ? 'Đang mở' : (status === 'closed' ? 'Đã đóng' : '—');
}

// Link chung học viên mở: trên tên miền riêng dùng địa chỉ ngắn /exam/, còn lại trỏ tới renderer canonical.
export function retakeStudentLink(publicToken: string, location: { origin: string, href: string, hostname: string }): string {
  const hash = `#retake=${publicToken}`;
  if (location.hostname === 'test.izoneacademic.com') return `${location.origin}/exam/${hash}`;
  return new URL(`../webtest-34-demo/index.html${hash}`, location.href).toString();
}

// Mở màn chấm chi tiết sẵn có của Teacher Dashboard cho một bài được giao thi lại.
export function gradingUrl(classId: string, assignmentId: string, attemptId: string | null | undefined, location: { href: string }): string {
  const url = new URL('./index.html', location.href);
  url.searchParams.set('classId', classId);
  url.searchParams.set('assignmentId', assignmentId);
  if (attemptId) url.searchParams.set('attemptId', attemptId);
  url.hash = 'grading';
  return url.toString();
}

// Cùng quy tắc API base với Teacher Dashboard: localhost dùng API local, tunnel dùng chính origin.
export function resolveApiBase(location: { hostname: string, origin: string }, standard: string): string {
  const host = location.hostname || '';
  if (['localhost', '127.0.0.1', '[::1]', '::1'].includes(host)) return 'http://127.0.0.1:8788';
  if (host.includes('trycloudflare.com') || host.includes('ngrok') || host.includes('loca.lt')) return location.origin;
  return standard.replace(/\/$/, '');
}

// Học viên trong phòng thi gộp theo lớp gốc để người coi thi điểm danh.
export function groupByClass<T extends { className?: string | null }>(rows: T[]): { className: string, rows: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = row.className || '—';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'vi')).map(([className, items]) => ({ className, rows: items }));
}
