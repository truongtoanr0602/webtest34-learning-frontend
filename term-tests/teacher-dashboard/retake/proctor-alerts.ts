// NGUỒN: file .ts này; proctor-alerts.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
// Cảnh báo coi thi lại: so hai lần tải phòng thi liên tiếp để tìm học viên vừa rời bài, quay lại, mất kết nối hoặc bị tự nộp,
// và định dạng giờ rời / thời lượng cho giám sát viên. Hàm thuần, không đụng DOM; trang gọi mỗi lần tải phòng thi.

export const ALERT_MIN_AWAY_MS = 3000;
export const REMINDER_MS = 120_000;

// currentAttempt: lần rời Tự giám sát thuộc lần làm hiện tại (false = lần làm cũ, trước khi có Quyền làm lại).
export interface RoomIncident { incidentId?: string, type?: string, mode?: string, currentAttempt?: boolean, startedAt?: string, endedAt?: string | null }
export interface RoomStudent {
  assignmentId?: string;
  studentRef?: string;
  name?: string;
  className?: string;
  status?: string;
  // 'self' = Tự giám sát (không có tín hiệu kết nối; exitCount/exitLimit theo luật tự nộp); thiếu = Thi tập trung.
  mode?: string;
  autoSubmitted?: boolean;
  exitCount?: number;
  exitLimit?: number;
  connectionStatus?: string;
  incidentCount?: number;
  openIncidents?: RoomIncident[];
  incidents?: RoomIncident[];
  [key: string]: unknown;
}

export type AlertKind = 'left' | 'left_returned' | 'returned' | 'disconnected' | 'auto_submitted';
export interface RoomEvent { kind: AlertKind, sound: boolean, studentKey: string, incidentId?: string, student: RoomStudent, incident?: RoomIncident }

type Seen = 'pending' | 'open' | 'ended';
// full: học viên đã có danh sách đầy đủ (incidents) ở lần tải trước; chỉ những học viên này mới so được lịch sử.
// autoSubmitted: học viên đã bị tự nộp ở lần tải trước, để chỉ báo một lần.
export interface RoomDiffState { incidents: Map<string, Seen>, connection: Map<string, string>, full: Set<string>, autoSubmitted: Set<string> }

export const studentKey = (student: RoomStudent) => `${student.assignmentId ?? ''}:${student.studentRef ?? ''}`;

// Backend cũ chỉ có openIncidents: vẫn chạy được nếu frontend lên trước backend.
export function studentIncidents(student: RoomStudent): RoomIncident[] {
  if (Array.isArray(student.incidents)) return student.incidents;
  return (student.openIncidents || []).map(item => ({ incidentId: item.incidentId, type: item.type, startedAt: item.startedAt, endedAt: null }));
}

const time = (value: string | null | undefined) => {
  const ms = Date.parse(value ?? '');
  return Number.isFinite(ms) ? ms : NaN;
};
const isLeave = (incident: RoomIncident) => incident.type === 'left_exam';
export const isSelfProctored = (student: RoomStudent) => student.mode === 'self';
// Lần rời chưa ghi giờ quay lại nhưng đã khép: học viên đã nộp bài (thường là lần rời làm bài bị tự nộp),
// lần rời ở chế độ Thi tập trung của học viên đã chuyển sang Tự giám sát, hoặc lần rời của một lần làm cũ.
export function closedWithoutReturn(student: RoomStudent, incident: RoomIncident): boolean {
  if (incident.endedAt) return false;
  if (student.status === 'submitted') return true;
  return isSelfProctored(student) && (incident.mode === 'exam' || incident.currentAttempt === false);
}
const stillAway = (student: RoomStudent, incident: RoomIncident) => isLeave(incident) && !incident.endedAt && !closedWithoutReturn(student, incident);
const awayMs = (incident: RoomIncident, nowMs: number) => (incident.endedAt ? time(incident.endedAt) : nowMs) - time(incident.startedAt);

export function diffRoom(previous: RoomDiffState | null, students: RoomStudent[], nowMs: number): { state: RoomDiffState, events: RoomEvent[] } {
  const state: RoomDiffState = { incidents: new Map(), connection: new Map(), full: new Set(), autoSubmitted: new Set() };
  const events: RoomEvent[] = [];
  for (const student of students) {
    const key = studentKey(student);
    state.connection.set(key, String(student.connectionStatus || ''));
    if (Array.isArray(student.incidents)) state.full.add(key);
    // Học viên mới vào phòng, hoặc backend vừa bắt đầu trả danh sách đầy đủ: lần này chỉ làm mốc, không báo lịch sử.
    const comparable = Boolean(previous && previous.full.has(key) === Array.isArray(student.incidents) && previous.connection.has(key));
    if (previous && student.status === 'in_progress' && previous.connection.get(key) === 'connected' && student.connectionStatus === 'disconnected') {
      events.push({ kind: 'disconnected', sound: true, studentKey: key, student });
    }
    if (student.autoSubmitted) {
      state.autoSubmitted.add(key);
      if (previous && comparable && !previous.autoSubmitted?.has(key)) events.push({ kind: 'auto_submitted', sound: true, studentKey: key, student });
    }
    for (const incident of studentIncidents(student)) {
      const id = incident.incidentId;
      if (!id) continue;
      const ended = Boolean(incident.endedAt);
      // Khép vì đã nộp bài: không báo "rời"/"quay lại"; bị tự nộp đã có cảnh báo riêng ở trên.
      if (closedWithoutReturn(student, incident)) {
        state.incidents.set(id, 'ended');
        continue;
      }
      if (!previous || !comparable || !isLeave(incident)) {
        state.incidents.set(id, ended ? 'ended' : 'open');
        continue;
      }
      const before = previous.incidents.get(id);
      const longEnough = awayMs(incident, nowMs) >= ALERT_MIN_AWAY_MS;
      const event = (kind: AlertKind, sound: boolean) => events.push({ kind, sound, studentKey: key, incidentId: id, student, incident });
      if (ended) {
        if (before === 'open') event('returned', false);
        else if ((before === undefined || before === 'pending') && longEnough) event('left_returned', true);
        state.incidents.set(id, 'ended');
      } else if (before === 'open') {
        state.incidents.set(id, 'open');
      } else if (before === 'pending' || longEnough) {
        event('left', true);
        state.incidents.set(id, 'open');
      } else {
        state.incidents.set(id, 'pending');
      }
    }
  }
  return { state, events };
}

const VN_TIME = { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
export function formatVnClock(value: string | null | undefined, { seconds = false }: { seconds?: boolean } = {}): string {
  const ms = time(value);
  if (!Number.isFinite(ms)) return '—';
  return new Intl.DateTimeFormat('vi-VN', seconds ? { ...VN_TIME, second: '2-digit' } : VN_TIME).format(new Date(ms));
}

export function formatAwayDuration(ms: number): string {
  const total = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours) return minutes ? `${hours} giờ ${minutes} phút` : `${hours} giờ`;
  if (minutes) return secs ? `${minutes} phút ${secs} giây` : `${minutes} phút`;
  return `${secs} giây`;
}

export const incidentTypeLabel = (type: string | undefined) => (type === 'device_switch' ? 'Đổi thiết bị' : 'Rời bài');

export function openLeave(student: RoomStudent): RoomIncident | null {
  return studentIncidents(student).filter(item => stillAway(student, item)).at(-1) || null;
}

// Tự giám sát: "Rời X/N lần" theo luật tự nộp; quá giới hạn (bị tự nộp) thì chỉ ghi số lần để khỏi ra "4/3".
function selfExitText(student: RoomStudent): string {
  const count = Number(student.exitCount) || 0;
  const limit = Number(student.exitLimit) || 0;
  return count <= limit ? `Rời ${count}/${limit} lần` : `Rời ${count} lần`;
}

// Chip rời bài trên dòng học viên: `text` ngắn để không chiếm chỗ của tên; `detail` đầy đủ giờ rời/quay lại cho chú thích.
export function awaySummary(student: RoomStudent, nowMs: number): { open: boolean, text: string, detail: string } {
  const self = isSelfProctored(student);
  const current = openLeave(student);
  if (current) {
    const duration = formatAwayDuration(awayMs(current, nowMs));
    const turn = self ? ` · ${selfExitText(student).toLowerCase()}` : '';
    return { open: true, text: `Đang rời · ${duration}`, detail: `Đang rời từ ${formatVnClock(current.startedAt)} · ${duration}${turn}` };
  }
  const leaves = studentIncidents(student).filter(isLeave);
  const count = Array.isArray(student.incidents) ? leaves.length : Number(student.incidentCount) || 0;
  // Tự giám sát vẫn hiện nút khi chỉ có lần rời ở Thi tập trung (trước khi chuyển chế độ), để mở xem được lịch sử.
  if (self ? !count && !student.exitCount : !count) return { open: false, text: '', detail: '' };
  const text = self ? selfExitText(student) : `Rời ${count} lần`;
  const examLeaves = self ? leaves.filter(item => item.mode === 'exam').length : 0;
  const head = `${text}${examLeaves ? ` (thêm ${examLeaves} lần ở Thi tập trung)` : ''}`;
  const last = leaves.at(-1);
  if (!last) return { open: false, text, detail: head };
  const end = last.endedAt ? formatVnClock(last.endedAt) : 'nộp bài';
  const duration = last.endedAt ? ` (${formatAwayDuration(awayMs(last, nowMs))})` : '';
  return { open: false, text, detail: `${head} · lần cuối ${formatVnClock(last.startedAt)}–${end}${duration}` };
}

// Hạn ngắn gọn cho dòng học viên: cùng ngày chỉ ghi giờ, khác ngày thêm ngày/tháng.
export function formatRoomDeadline(value: string | null | undefined, nowMs: number): string {
  const ms = time(value);
  if (!Number.isFinite(ms)) return '';
  const day = (at: number) => {
    const parts = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit' }).formatToParts(new Date(at));
    const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
    return `${part('day')}/${part('month')}`;
  };
  return day(ms) === day(nowMs) ? formatVnClock(value) : `${formatVnClock(value)} ${day(ms)}`;
}

export function sortRoomRows<T extends RoomStudent>(rows: T[]): T[] {
  return [...rows.filter(row => openLeave(row)), ...rows.filter(row => !openLeave(row))];
}

export function alertText({ kind, student, incident }: { kind: AlertKind, student: RoomStudent, incident?: RoomIncident }): string {
  const who = `Lớp ${student.className || '—'} · ${student.name || 'Học viên'}`;
  if (kind === 'disconnected') return `${who} mất kết nối với bài thi`;
  if (kind === 'auto_submitted') return `${who} bị tự nộp bài vì rời màn hình quá ${Number(student.exitLimit) || 0} lần`;
  if (!incident) return who;
  if (kind === 'left') return `${who} rời bài lúc ${formatVnClock(incident.startedAt)}`;
  const duration = formatAwayDuration(awayMs(incident, time(incident.endedAt)));
  if (kind === 'left_returned') {
    return `${who} đã rời ${formatVnClock(incident.startedAt, { seconds: true })}–${formatVnClock(incident.endedAt, { seconds: true })} (${duration})`;
  }
  return `${who} đã quay lại lúc ${formatVnClock(incident.endedAt)} (rời ${duration})`;
}

export function toastStack<T>(alerts: T[], max = 3): { visible: T[], hiddenCount: number } {
  return { visible: alerts.slice(0, max), hiddenCount: Math.max(0, alerts.length - max) };
}

export function needsReminder(alert: { kind: AlertKind, acknowledged: boolean, stillOpen: boolean, lastSoundAt: number }, nowMs: number): boolean {
  return alert.kind === 'left' && !alert.acknowledged && alert.stillOpen && nowMs - alert.lastSoundAt >= REMINDER_MS;
}
