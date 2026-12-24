// NGUỒN: file .ts này; proctor-alerts.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
// Cảnh báo coi thi lại: so hai lần tải phòng thi liên tiếp để tìm học viên vừa rời bài, quay lại hoặc mất kết nối,
// và định dạng giờ rời / thời lượng cho giám sát viên. Hàm thuần, không đụng DOM; trang gọi mỗi lần tải phòng thi.

export const ALERT_MIN_AWAY_MS = 3000;
export const REMINDER_MS = 120_000;

export interface RoomIncident { incidentId?: string, type?: string, startedAt?: string, endedAt?: string | null }
export interface RoomStudent {
  assignmentId?: string;
  studentRef?: string;
  name?: string;
  className?: string;
  status?: string;
  connectionStatus?: string;
  incidentCount?: number;
  openIncidents?: RoomIncident[];
  incidents?: RoomIncident[];
  [key: string]: unknown;
}

export type AlertKind = 'left' | 'left_returned' | 'returned' | 'disconnected';
export interface RoomEvent { kind: AlertKind, sound: boolean, studentKey: string, incidentId?: string, student: RoomStudent, incident?: RoomIncident }

type Seen = 'pending' | 'open' | 'ended';
// full: học viên đã có danh sách đầy đủ (incidents) ở lần tải trước; chỉ những học viên này mới so được lịch sử.
export interface RoomDiffState { incidents: Map<string, Seen>, connection: Map<string, string>, full: Set<string> }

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
const awayMs = (incident: RoomIncident, nowMs: number) => (incident.endedAt ? time(incident.endedAt) : nowMs) - time(incident.startedAt);

export function diffRoom(previous: RoomDiffState | null, students: RoomStudent[], nowMs: number): { state: RoomDiffState, events: RoomEvent[] } {
  const state: RoomDiffState = { incidents: new Map(), connection: new Map(), full: new Set() };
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
    for (const incident of studentIncidents(student)) {
      const id = incident.incidentId;
      if (!id) continue;
      const ended = Boolean(incident.endedAt);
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
  return studentIncidents(student).filter(item => isLeave(item) && !item.endedAt).at(-1) || null;
}

// Chip rời bài trên dòng học viên: `text` ngắn để không chiếm chỗ của tên; `detail` đầy đủ giờ rời/quay lại cho chú thích.
export function awaySummary(student: RoomStudent, nowMs: number): { open: boolean, text: string, detail: string } {
  const current = openLeave(student);
  if (current) {
    const duration = formatAwayDuration(awayMs(current, nowMs));
    return { open: true, text: `Đang rời · ${duration}`, detail: `Đang rời từ ${formatVnClock(current.startedAt)} · ${duration}` };
  }
  const leaves = studentIncidents(student).filter(isLeave);
  const count = Array.isArray(student.incidents) ? leaves.length : Number(student.incidentCount) || 0;
  if (!count) return { open: false, text: '', detail: '' };
  const last = leaves.at(-1);
  const text = `Rời ${count} lần`;
  if (!last) return { open: false, text, detail: text };
  return { open: false, text, detail: `${text} · lần cuối ${formatVnClock(last.startedAt)}–${formatVnClock(last.endedAt)} (${formatAwayDuration(awayMs(last, nowMs))})` };
}

export function sortRoomRows<T extends RoomStudent>(rows: T[]): T[] {
  return [...rows.filter(row => openLeave(row)), ...rows.filter(row => !openLeave(row))];
}

export function alertText({ kind, student, incident }: { kind: AlertKind, student: RoomStudent, incident?: RoomIncident }): string {
  const who = `Lớp ${student.className || '—'} · ${student.name || 'Học viên'}`;
  if (kind === 'disconnected') return `${who} mất kết nối với bài thi`;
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
