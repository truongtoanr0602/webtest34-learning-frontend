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
  portalSuggestion: (classId: string, assignmentId: string) => `/api/teacher/classes/${enc(classId)}/assignments/${enc(assignmentId)}/portal-retake-suggestion`,
  portalLink: (classId: string, assignmentId: string) => `/api/teacher/classes/${enc(classId)}/assignments/${enc(assignmentId)}/portal-retake-link`,
  searchStudents: (q: string) => `/api/teacher/retake-students?q=${enc(q)}`,
  studentOptions: (id: string, classId: string, studentRef: string) => `/api/teacher/retake-sessions/${enc(id)}/student-options?classId=${enc(classId)}&studentRef=${enc(studentRef)}`,
  changeType: (id: string, entryId: string) => `/api/teacher/retake-sessions/${enc(id)}/students/${enc(entryId)}/type`
};

export interface CreateSessionForm {
  sessionDate: string;
  slotLabel: string;
  mode: string;
  exitLimit?: string | number | null;
  closesAt?: string | null;
}

// Số lần rời màn hình cho phép khi Tự giám sát: số nguyên 0–50 (máy chủ vẫn kiểm tra lại).
export function parseExitLimit(raw: unknown): { ok: true, value: number } | { ok: false, message: string } {
  const text = String(raw ?? '').trim();
  const value = Number(text);
  if (!/^\d+$/.test(text) || value > 50) return { ok: false, message: 'Nhập số nguyên từ 0 đến 50.' };
  return { ok: true, value };
}

export type RetakeConfirmKind = 'close' | 'remove' | 'changeType' | 'start' | 'selfProctoring' | 'import' | 'deleteSession';
export interface RetakeConfirmCopy {
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
  input?: { label: string, value: string };
}

// Nội dung hộp thoại xác nhận cho từng thao tác trên trang Buổi thi lại.
export function retakeConfirmCopy(kind: RetakeConfirmKind, ctx: { name?: string, to?: string, count?: number, skipped?: number } = {}): RetakeConfirmCopy {
  const who = ctx.name ? `học viên ${ctx.name}` : 'học viên này';
  switch (kind) {
    case 'close':
      return { title: 'Đóng buổi thi lại?', message: 'Sau khi đóng, học viên không bắt đầu được lần làm mới. Bài đã nộp và điểm vẫn giữ nguyên.', confirmLabel: 'Đóng buổi', tone: 'danger' };
    case 'deleteSession':
      return {
        title: 'Xoá buổi thi lại?',
        message: ctx.count
          ? `Buổi có ${ctx.count} bài làm. Sau khi xoá, buổi biến mất khỏi danh sách và các bài làm thi lại không còn xem được trên giao diện. Bài làm, điểm và điểm đã đẩy lên Portal vẫn được giữ trong hệ thống; cần xem lại thì nhờ kỹ thuật khôi phục buổi.`
          : 'Buổi chưa có bài làm nào. Sau khi xoá, buổi biến mất khỏi danh sách Buổi thi lại.',
        confirmLabel: 'Xoá buổi',
        tone: 'danger'
      };
    case 'remove':
      return { title: 'Xoá học viên khỏi buổi?', message: `Xoá ${who} khỏi buổi thi lại. Chỉ xoá được khi học viên chưa vào thi.`, confirmLabel: 'Xoá khỏi buổi', tone: 'danger' };
    case 'changeType':
      return { title: `Đổi sang ${retakeTypeLabel(ctx.to)}?`, message: `Đổi loại thi của ${who} sang ${retakeTypeLabel(ctx.to)}. Điểm sẽ ghi vào cột Portal tương ứng.`, confirmLabel: 'Đổi loại thi', tone: 'primary' };
    case 'start':
      return { title: 'Bắt đầu cả buổi?', message: 'Bắt đầu bài cho toàn bộ học viên đang chờ trong buổi. Đồng hồ làm bài chạy ngay khi bắt đầu.', confirmLabel: 'Bắt đầu', tone: 'primary' };
    case 'import':
      return { title: `Thêm ${ctx.count ?? 0} học viên vào buổi?`, message: ctx.skipped ? `${ctx.skipped} dòng lỗi, đã có trong buổi hoặc trùng sẽ bị bỏ qua.` : 'Mọi dòng trong file đều hợp lệ.', confirmLabel: 'Thêm vào buổi', tone: 'primary' };
    case 'selfProctoring':
      return { title: 'Chuyển cả buổi sang Tự giám sát?', message: 'Học viên tự làm bài, không cần người coi. Vượt quá số lần rời màn hình cho phép thì bài tự nộp.', confirmLabel: 'Chuyển sang Tự giám sát', tone: 'primary', input: { label: 'Số lần rời màn hình cho phép (0–50)', value: '2' } };
  }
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

// ---------- Bảng học viên trung tâm ----------
export type RetakeRowKey = 'todo' | 'doing' | 'submitted' | 'graded' | 'pushed' | 'error';
export interface RetakeRowState { key: RetakeRowKey, label: string, tone: string, selectable: boolean, absent: boolean, reason: string }
const ROW_LABEL: Record<RetakeRowKey, [string, string]> = {
  todo: ['Chưa vào thi', 'muted'], doing: ['Đang thi', 'info'], submitted: ['Đã nộp · chờ chấm', 'warn'],
  graded: ['Đã chấm', 'ok'], pushed: ['Đã đẩy Portal', 'ok'], error: ['Lỗi Portal', 'bad']
};
const PORTAL_BLOCK_TEXT: Record<string, string> = {
  portal_original_missing: 'Chưa có điểm gốc trên Portal (thi nâng điểm cần điểm gốc trước)',
  not_in_portal_class: 'Học viên không có trong lớp trên Portal',
  portal_test_missing: 'Cột Portal đã gắn không còn trong lớp',
  score_out_of_range: 'Điểm ngoài thang Portal'
};

// Trạng thái một dòng: bài làm (kết quả) quyết định tới "Đã chấm"; sau đó bản xem trước Portal của server quyết định.
export function retakeRowState({ result, preview = null, sessionClosed = false, closesAt = null, now = Date.now() }:
  { result: Any | null, preview?: Any | null, sessionClosed?: boolean, closesAt?: string | null, now?: number }): RetakeRowState {
  const status = result?.status || 'not_started';
  let key: RetakeRowKey = 'todo';
  let reason = '';
  let selectable = false;
  if (status === 'in_progress' || status === 'retaking') key = 'doing';
  else if (status === 'review_required' || status === 'grading') key = 'submitted';
  else if (status === 'complete') key = result?.total?.status === 'final' ? 'graded' : 'submitted';
  if (key === 'graded' && preview) {
    if (preview.status === 'matched') key = 'pushed';
    else if (preview.status === 'ready' || (preview.status === 'blocked' && preview.reason === 'link_missing')) selectable = true;
    else if (preview.status === 'mismatch' || preview.status === 'changed_after_sync') {
      key = 'error';
      reason = `Điểm lệch: Portal đang có ${preview.portalScore ?? '—'}, không ghi đè`;
    } else if (preview.status === 'blocked' && PORTAL_BLOCK_TEXT[preview.reason]) {
      key = 'error';
      reason = PORTAL_BLOCK_TEXT[preview.reason];
    }
  }
  const expired = Boolean(closesAt) && Date.parse(closesAt as string) <= now;
  const [label, tone] = ROW_LABEL[key];
  return { key, label, tone, selectable, absent: (key === 'todo' || key === 'doing') && (sessionClosed || expired), reason };
}

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

// Một dòng cho mỗi học viên trong buổi (theo entryId: cùng học viên có thể ở hai bài).
export function buildRetakeRows(students: Any[], resultGroups: Any[], previews: Map<string, Any>, session: { status?: string, closesAt?: string | null } = {}, now = Date.now()) {
  const results = new Map<string, Any>();
  for (const group of resultGroups || []) {
    if (!group?.ok) continue;
    for (const s of group.results?.students || []) results.set(`${group.assignmentId}:${s.studentRef}`, s);
  }
  return (students || []).map(s => {
    const result = results.get(`${s.retakeAssignmentId}:${s.studentRef}`) || null;
    const preview = (previews.get(s.retakeAssignmentId)?.rows || []).find((r: Any) => r.studentRef === s.studentRef) || null;
    return {
      ...s,
      email: result?.email || '',
      attemptId: result?.attemptId || null,
      total: result?.total || null,
      exitCount: result?.incidentCount ?? null,
      preview,
      state: retakeRowState({ result, preview, sessionClosed: session.status === 'closed', closesAt: session.closesAt || null, now })
    };
  });
}

export function retakeStats(rows: { state: { key: string } }[]) {
  const count = (...keys: string[]) => rows.filter(r => keys.includes(r.state.key)).length;
  return { all: rows.length, submitted: count('submitted'), notSubmitted: count('todo', 'doing'), toPush: count('graded'), error: count('error') };
}

export function matchesRetakeFilter(row: { state: { key: string } }, filter: string) {
  if (!filter) return true;
  const keys: Record<string, string[]> = { submitted: ['submitted'], notSubmitted: ['todo', 'doing'], toPush: ['graded'], error: ['error'] };
  return (keys[filter] || []).includes(row.state.key);
}

// Học viên được chọn để đẩy Portal, gom theo bài được giao thi lại (mỗi bài một lần xem trước + đồng bộ).
export function pushGroups(rows: Any[], selected: Set<string>) {
  const groups = new Map<string, { assignmentId: string, classId: string, rows: Any[], refs: string[] }>();
  for (const row of rows) {
    if (!selected.has(row.entryId)) continue;
    const group = groups.get(row.retakeAssignmentId) ?? { assignmentId: row.retakeAssignmentId as string, classId: String(row.classId), rows: [] as Any[], refs: [] as string[] };
    group.rows.push(row);
    group.refs.push(row.studentRef);
    groups.set(row.retakeAssignmentId, group);
  }
  return [...groups.values()];
}

// Thẻ buổi trong danh sách: việc còn lại.
export function sessionProgress(session: { studentCount?: number, submittedCount?: number, syncedCount?: number }) {
  const total = Number(session.studentCount) || 0;
  const submitted = Math.min(Number(session.submittedCount) || 0, total);
  const synced = Math.min(Number(session.syncedCount) || 0, submitted);
  const waiting = total - submitted;
  const submittedOnly = submitted - synced;
  let text = 'Chưa có học viên';
  if (total && synced === total) text = `Đã đẩy Portal đủ ${synced}/${total}`;
  else if (total) text = [waiting ? `${waiting} chưa nộp` : '', submittedOnly ? `${submittedOnly} chờ đẩy Portal` : '', `đã đẩy ${synced}/${total}`].filter(Boolean).join(' · ');
  return { total, synced, submittedOnly, waiting, text };
}

// Dòng giải thích dưới ô chọn cột Portal trong hộp thoại Đẩy điểm: vì sao cột này được chọn sẵn, hoặc vì sao chưa chọn.
// warn: cột đang gắn khác cột các lớp khác đã gắn (có thể gắn nhầm), hoặc các lớp gắn không thống nhất.
export interface PortalSuggestion {
  suggested?: { portalClassTestId: number, name: string } | null;
  suggestionSource?: { kind: 'original' | 'peers' | 'name', classes?: number } | null;
  peerTests?: { portalClassTestId: number, name: string, classes: number }[];
  linkedPortalClassTestId?: number | null;
  candidates?: { portalClassTestId: number, name: string }[];
}
export function portalColumnHint(s: PortalSuggestion | null | undefined, columnId: number | null): { text: string, tone: '' | 'warn' } {
  if (!s) return { text: '', tone: '' };
  const name = (id: number | null | undefined) => (s.candidates || []).find(t => t.portalClassTestId === id)?.name || '';
  const peers = s.peerTests || [];
  const peerList = peers.map(t => `${t.name} · ${t.classes} lớp`).join(', ');
  const linked = s.linkedPortalClassTestId || null;
  if (linked && columnId === linked) {
    const peer = s.suggestionSource?.kind === 'peers' ? s.suggested : null;
    if (peer && peer.portalClassTestId !== linked) {
      return { text: `Đang gắn cột "${name(linked)}", nhưng ${s.suggestionSource?.classes} lớp khác gắn bài này vào cột "${peer.name}". Kiểm tra lại; chọn cột khác thì sẽ gắn lại khi xác nhận.`, tone: 'warn' };
    }
    return { text: `Đã gắn cột "${name(linked)}".`, tone: '' };
  }
  if (columnId && s.suggested && columnId === s.suggested.portalClassTestId) {
    const kind = s.suggestionSource?.kind;
    const why = kind === 'original' ? 'Theo cột bài gốc của lớp này đã gắn'
      : kind === 'peers' ? `Theo ${s.suggestionSource?.classes} lớp khác đã gắn bài này`
        : `Trùng tên "${s.suggested.name}"`;
    return { text: `${why}. Sẽ gắn khi xác nhận.`, tone: '' };
  }
  if (columnId) return { text: linked ? 'Sẽ gắn lại sang cột đã chọn khi xác nhận.' : 'Sẽ gắn khi xác nhận.', tone: linked ? 'warn' : '' };
  if (peers.length > 1) return { text: `Các lớp khác gắn bài này vào nhiều cột khác nhau (${peerList}). Hãy chọn cột.`, tone: 'warn' };
  return { text: 'Không tìm thấy cột bài gốc, hãy chọn cột.', tone: 'warn' };
}
