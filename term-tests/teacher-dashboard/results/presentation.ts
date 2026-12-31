// NGUỒN: file .ts này; presentation.js do `npm run build` sinh ra (xem candidate/text-utils.ts). Import nội bộ viết
// không có `?rev=`; dashboard không dùng rev chung nên build không thêm vào đây.
import { escapeHtml, normalizeSkillCode, CANONICAL_SKILL_LABELS } from '../ui/presentation.js';

export interface ReportScore { status?: string, earned?: number | null, maximum?: number }

export interface AnswerOption { id: unknown, label?: string }

// Một câu trong bài làm/phiếu chấm do backend trả; chỉ khai báo các trường module này đọc.
export interface GradingItem {
  itemVersionId?: string;
  canGrade?: boolean;
  needsReview?: boolean;
  maxScore?: number;
  scoreEarned?: number;
  draftScore?: number | null;
  position?: number | string;
  primarySkill?: string;
  sectionTitle?: string;
  sectionId?: string;
  verdict?: string;
  prompt?: string;
  options?: AnswerOption[];
  interactionType?: string;
  studentAnswer?: unknown;
  expectedAnswer?: unknown;
  clozeAnswers?: Record<string, any>;
  graderType?: string;
  subResults?: Record<string, { verdict?: string }>;
  feedback?: { subResults?: Record<string, { verdict?: string }> };
}

export interface SkillStat { code: string, label: string, totalItems: number, needsReviewCount: number, pendingCount: number, scoreEarned: number, maxScore: number }

export interface SectionStat {
  id: string;
  title: string;
  skillCode: string;
  totalItems: number;
  correctCount: number;
  needsReviewCount: number;
  scoreEarned: number;
  maxScore: number;
  items: GradingItem[];
}

export interface ClassSkillPayload {
  students?: {
    status?: string;
    attemptId?: string;
    total?: ReportScore;
    skills?: Record<string, ReportScore | undefined>;
  }[];
  skills?: { code: string, maximum: number }[];
}

export interface IncidentRecord { incidentId?: string, type?: string, startedAt?: string, endedAt?: string | null, durationSeconds?: number }

// Quản lý bài thi (Test Studio): chỉ Lead Khối và Admin/QM; backend cũng chặn giáo viên (403).
export function canManageTests(role?: string | null): boolean {
  return role === 'admin' || role === 'lead';
}

export function teacherRoleLabel(role?: string, courseCodes: string[] = []): string {
  if (role === 'admin') return 'Quản trị viên (Toàn quyền)';
  if (role === 'lead') {
    const khoiList = courseCodes && courseCodes.length > 0 ? courseCodes.join(', ') : 'Khối';
    return `Trưởng bộ môn (Khối ${khoiList})`;
  }
  if (role === 'qm') return 'Quản lý chất lượng';
  return 'Giáo viên phụ trách lớp';
}

export function getRoleCapabilities(role?: string, courseCodes: string[] = []): { title: string, description: string }[] {
  const khoiList = courseCodes && courseCodes.length > 0 ? courseCodes.join(', ') : '';
  const khoiText = khoiList ? ` (Khối ${khoiList})` : '';

  if (role === 'admin' || role === 'qm') {
    return [
      {
        title: 'Quản lý & Xuất bản đề thi',
        description: 'Toàn quyền tạo, chỉnh sửa cấu trúc đề thi, cấu hình phiên bản đề, xuất bản đợt thi cho mọi lớp và điều phối phòng thi tập trung (Exam Mode).'
      },
      {
        title: 'Giám sát toàn bộ hệ thống',
        description: 'Xem danh sách, bài làm, phổ điểm và tiến độ nộp bài của tất cả các lớp trên toàn hệ thống IZONE.'
      },
      {
        title: 'Chấm thi & Phê duyệt điểm',
        description: 'Chấm điểm tự luận/nói, lưu chấm nháp, duyệt điểm chính thức và công bố kết quả cho mọi bài thi.'
      },
      {
        title: 'Quản trị quyền làm bài',
        description: 'Cấp quyền làm lại bài thi (Retake), bổ sung học viên chuyển lớp vào đợt thi trên toàn hệ thống.'
      }
    ];
  }

  if (role === 'lead') {
    return [
      {
        title: 'Quản lý & Xuất bản đề thi',
        description: `Soạn thảo, hiệu chỉnh ngân hàng đề thi trong Test Studio, cấu hình phiên bản đề và xuất bản đợt thi cho các lớp trong khối phụ trách${khoiText}; giám sát phòng thi tập trung (Exam Mode).`
      },
      {
        title: 'Giám sát toàn bộ khối',
        description: `Xem danh sách, bài làm, phổ điểm và theo dõi tiến độ nộp bài của mọi lớp trong khối phụ trách${khoiText}; hỗ trợ chuyển đổi linh hoạt giữa "Lớp tôi dạy" và "Toàn bộ khối".`
      },
      {
        title: 'Chấm thi & Phê duyệt điểm',
        description: `Chấm điểm tự luận/nói, lưu chấm nháp, duyệt điểm chính thức và công bố kết quả cho học viên toàn khối${khoiText}.`
      },
      {
        title: 'Quản trị quyền làm bài',
        description: `Cấp quyền làm lại bài thi (Retake), bổ sung học viên chuyển lớp vào đợt thi cho mọi lớp trong khối phụ trách${khoiText}.`
      }
    ];
  }

  // Giáo viên phụ trách lớp ('teacher' or fallback)
  return [
    {
      title: 'Quản lý lớp phụ trách',
      description: 'Xem danh sách học viên, bài làm, phổ điểm và theo dõi tiến độ nộp bài của các lớp được phân công giảng dạy.'
    },
    {
      title: 'Chấm thi & Phê duyệt điểm',
      description: 'Chấm điểm tự luận/nói, lưu chấm nháp, duyệt điểm chính thức và công bố kết quả cho học viên trong lớp phụ trách.'
    },
    {
      title: 'Quản trị quyền làm bài',
      description: 'Cấp quyền làm lại bài thi (Retake), bổ sung học viên chuyển lớp vào đợt thi của lớp mình phụ trách.'
    }
  ];
}

export function formatPublicationStatus(publication?: { published?: boolean } | null): string {
  if (!publication || !publication.published) return 'Chưa công bố';
  return 'Đã công bố';
}

export function validateManualGradingScores(items: GradingItem[], scores: Record<string, unknown>): { valid: boolean, message: string } {
  for (const item of items) {
    if (item.canGrade) {
      const val = scores[item.itemVersionId!];
      if (item.needsReview && (val === undefined || val === null || val === '')) {
        return { valid: false, message: 'Còn câu cần duyệt chưa được chấm.' };
      }
      if (val !== undefined && val !== null && val !== '') {
        const num = Number(val);
        if (!Number.isFinite(num) || num < 0 || num > item.maxScore!) {
          return { valid: false, message: `Điểm câu ${item.position} không hợp lệ (0 - ${item.maxScore}).` };
        }
      }
    }
  }
  return { valid: true, message: '' };
}

export function formatDashboardScore(score?: ReportScore | null): string {
  if (!score) return '—';
  if (score.status === 'pending') return 'Chờ chấm';
  const value = `${score.earned}/${score.maximum}`;
  return score.status === 'provisional' ? `${value} · Tạm tính` : value;
}

// Điểm giáo viên sửa được tự lưu nháp; tổng chính thức chỉ do backend tính lại khi bấm "Hoàn tất chấm".
// Hàm này chỉ để HIỂN THỊ tổng tạm tính theo điểm đang sửa (không gửi lên máy chủ); null khi không có câu nào
// có điểm nháp khác điểm chính thức.
export function pendingManualTotal(items: GradingItem[] = [], total?: ReportScore | null) {
  const round = (n: number) => Math.round(n * 100) / 100;
  let changedCount = 0;
  let delta = 0;
  let sumEarned = 0;
  let sumMax = 0;
  for (const item of items) {
    const official = Number(item.scoreEarned) || 0;
    const draft = item.draftScore === null || item.draftScore === undefined ? NaN : Number(item.draftScore);
    const changed = Number.isFinite(draft) && Math.abs(draft - official) > 1e-9;
    if (changed) { changedCount += 1; delta += draft - official; }
    sumEarned += changed ? draft : official;
    sumMax += Number(item.maxScore) || 0;
  }
  if (!changedCount) return null;
  const hasOfficial = total && Number.isFinite(Number(total.earned)) && Number.isFinite(Number(total.maximum));
  return hasOfficial
    ? { earned: round(Number(total!.earned) + delta), maximum: Number(total!.maximum), changedCount, officialEarned: Number(total!.earned) }
    : { earned: round(sumEarned), maximum: round(sumMax), changedCount, officialEarned: null };
}

export function pendingManualEditsLabel(count?: number | null): string {
  const n = Number(count) || 0;
  return n > 0 ? `Có ${n} câu sửa điểm chưa hoàn tất chấm` : '';
}

export function resultStatusLabel(status: string): string {
  return (({
    not_started: 'Chưa bắt đầu',
    in_progress: 'Đang làm',
    retake_granted: 'Được phép làm lại',
    retaking: 'Đang làm lại',
    retake_expired: 'Quyền làm lại đã hết hạn',
    grading: 'Đang chấm',
    review_required: 'Cần duyệt',
    complete: 'Hoàn tất'
  }) as Record<string, string>)[status] || status;
}

export function attemptStatusLabel(status: string): string {
  return (({
    not_started: 'Chưa bắt đầu',
    in_progress: 'Đang làm',
    active: 'Đang làm',
    submitted: 'Đã nộp',
    superseded: 'Bị thay thế',
    expired: 'Hết hạn'
  }) as Record<string, string>)[status] || status;
}

export function verdictLabel(verdict: string): string {
  return (({
    correct: 'Đúng',
    incorrect: 'Sai',
    partial: 'Đúng một phần',
    pending: 'Chờ chấm',
    manual_review: 'Cần duyệt',
    ungraded: 'Chưa chấm',
    not_submitted: 'Chưa nộp'
  }) as Record<string, string>)[verdict] || verdict;
}

export function formatAssignmentWindow(opensAt: string | null | undefined, closesAt: string | null | undefined, locale = 'vi-VN', timeZone = 'Asia/Ho_Chi_Minh') {
  if (!opensAt && !closesAt) return 'Không giới hạn thời gian';
  const format = (value: string | null | undefined) => value ? new Intl.DateTimeFormat(locale, {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone
  }).format(new Date(value)) : 'Không giới hạn';
  return `${format(opensAt)} → ${format(closesAt)} (${timeZone})`;
}

export function formatCurrentTime(date = new Date(), locale = 'vi-VN', timeZone = 'Asia/Ho_Chi_Minh') {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone
  }).format(date);
}

export function incidentTypeLabel(type?: string): string {
  return (({ left_exam: 'Rời khỏi bài thi', device_switch: 'Đổi thiết bị' }) as Record<string, string>)[type ?? ''] || type || 'Sự cố';
}

export function formatIncidentDuration(seconds?: number | null): string {
  if (!Number.isFinite(seconds) || seconds! < 0) return '—';
  const total = Math.floor(seconds!);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return [hours && `${hours} giờ`, minutes && `${minutes} phút`, remainder && `${remainder} giây`]
    .filter(Boolean).join(' ') || '0 giây';
}

export function formatIncidentTimeline(incidents: IncidentRecord[] = []) {
  const timestamp = (value: string) => value ? new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Ho_Chi_Minh'
  }).format(new Date(value)) : '—';
  return incidents.map(incident => ({
    incidentId: incident.incidentId,
    typeLabel: incidentTypeLabel(incident.type),
    startedAt: timestamp(incident.startedAt!),
    endedAt: incident.endedAt ? timestamp(incident.endedAt) : 'Đang diễn ra',
    duration: formatIncidentDuration(incident.durationSeconds)
  }));
}

export function extractAttemptSkills(items: GradingItem[] = []) {
  const skillMap = new Map<string, SkillStat>();
  const sectionMap = new Map<string, SectionStat>();
  let totalScoreEarned = 0;
  let totalMaxScore = 0;
  let totalNeedsReview = 0;
  let totalPending = 0;

  for (const item of items) {
    const rawCode = item.primarySkill || '';
    const code = normalizeSkillCode(rawCode, item.sectionTitle || item.sectionId) || 'general';
    // Điểm giáo viên đang sửa (chưa Hoàn tất chấm) được tính ngay để tổng kỹ năng khớp với điểm trên màn chấm.
    const official = Number(item.scoreEarned) || 0;
    const draft = item.draftScore === null || item.draftScore === undefined ? NaN : Number(item.draftScore);
    const pending = Number.isFinite(draft) && Math.abs(draft - official) > 1e-9;
    const scoreEarned = pending ? draft : official;
    if (pending) totalPending += 1;
    const maxScore = Number(item.maxScore) || 0;
    const needsReview = Boolean(item.needsReview);

    totalScoreEarned += scoreEarned;
    totalMaxScore += maxScore;
    if (needsReview) totalNeedsReview += 1;

    if (!skillMap.has(code)) {
      skillMap.set(code, {
        code,
        label: CANONICAL_SKILL_LABELS[code] || (code.charAt(0).toUpperCase() + code.slice(1)),
        totalItems: 0,
        needsReviewCount: 0,
        pendingCount: 0,
        scoreEarned: 0,
        maxScore: 0
      });
    }
    const skillStat = skillMap.get(code)!;
    skillStat.totalItems += 1;
    if (pending) skillStat.pendingCount += 1;
    skillStat.scoreEarned += scoreEarned;
    skillStat.maxScore += maxScore;
    if (needsReview) skillStat.needsReviewCount += 1;

    // Track Section
    const secId = item.sectionId || item.sectionTitle || `sec-${code}`;
    const secTitle = item.sectionTitle || (CANONICAL_SKILL_LABELS[code] ? `Phần ${CANONICAL_SKILL_LABELS[code]}` : 'Phần bài tập');
    if (!sectionMap.has(secId)) {
      sectionMap.set(secId, {
        id: secId,
        title: secTitle,
        skillCode: code,
        totalItems: 0,
        correctCount: 0,
        needsReviewCount: 0,
        scoreEarned: 0,
        maxScore: 0,
        items: []
      });
    }
    const secStat = sectionMap.get(secId)!;
    secStat.totalItems += 1;
    if (item.verdict === 'correct') secStat.correctCount += 1;
    if (needsReview) secStat.needsReviewCount += 1;
    secStat.scoreEarned = Math.round((secStat.scoreEarned + scoreEarned) * 100) / 100;
    secStat.maxScore = Math.round((secStat.maxScore + maxScore) * 100) / 100;
    secStat.items.push(item);
  }

  const skills = Array.from(skillMap.values());
  const sections = Array.from(sectionMap.values());
  const summary: Record<string, SkillStat> = {
    all: {
      code: 'all',
      label: 'Tất cả kỹ năng',
      totalItems: items.length,
      needsReviewCount: totalNeedsReview,
      pendingCount: totalPending,
      scoreEarned: Math.round(totalScoreEarned * 100) / 100,
      maxScore: Math.round(totalMaxScore * 100) / 100
    }
  };

  for (const skill of skills) {
    summary[skill.code] = {
      ...skill,
      scoreEarned: Math.round(skill.scoreEarned * 100) / 100,
      maxScore: Math.round(skill.maxScore * 100) / 100
    };
  }

  return { skills, summary, sections };
}

export function formatCompactPrompt(item: GradingItem) {
  const options = Array.isArray(item.options) ? item.options : [];
  const optionsCount = options.length;
  const isExtensive = optionsCount > 4 || item.interactionType === 'text_select_pair';
  return {
    text: item.prompt || `Câu hỏi số ${item.position}`,
    optionsCount,
    hasExtensiveOptions: isExtensive
  };
}

export function resolveStudentAnswerDisplay(item: GradingItem): string {
  let ans: any = item.studentAnswer;
  if (typeof ans === 'string' && (ans.startsWith('{') || ans.startsWith('['))) {
    try { ans = JSON.parse(ans); } catch (_) {}
  }
  if (ans === null || ans === undefined || ans === '') {
    return '(Chưa trả lời)';
  }
  const options = Array.isArray(item.options) ? item.options : [];
  const optMap = new Map(options.map(o => [String(o.id), o.label]));

  if (Array.isArray(ans)) {
    return ans.map(a => optMap.get(String(a)) || String(a)).join(', ');
  }

  if (typeof ans === 'object') {
    if ('error' in ans || 'correction' in ans) {
      const err = ans.error || '—';
      const corr = ans.correction || '—';
      return `Lỗi: ${err} → Sửa: ${corr}`;
    }

    const keys = Object.keys(ans).sort((a: string, b: string) => {
      const na = parseInt(a, 10);
      const nb = parseInt(b, 10);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return a.localeCompare(b);
    });

    if (keys.length === 0) return '(Chưa trả lời)';

    const sub = item.subResults || item.feedback?.subResults || {};
    const parts = keys.map(k => {
      const val = ans[k];
      const text = (val === null || val === undefined || String(val).trim() === '') ? '—' : String(val).trim();
      const blankSub = sub[k];
      let statusMark = '';
      if (blankSub) {
        if (blankSub.verdict === 'correct') statusMark = ' [✓]';
        else if (blankSub.verdict === 'incorrect') statusMark = ' [✗]';
      }
      return `(${k}) ${text}${statusMark}`;
    });

    return parts.join(' · ');
  }

  const raw = String(ans);
  if (optMap.has(raw)) {
    return `${optMap.get(raw)} (${raw})`;
  }
  return raw;
}

export function resolveExpectedAnswerDisplay(item: GradingItem): string {
  let exp: any = item.expectedAnswer;
  if (typeof exp === 'string' && (exp.startsWith('{') || exp.startsWith('['))) {
    try { exp = JSON.parse(exp); } catch (_) {}
  }
  if (exp === null || exp === undefined || exp === '') {
    if (item.clozeAnswers && Object.keys(item.clozeAnswers).length > 0) {
      const keys = Object.keys(item.clozeAnswers).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
      return keys.map(k => {
        const v = item.clozeAnswers![k];
        const disp = Array.isArray(v?.accepted) ? v.accepted.join(' / ') : (Array.isArray(v) ? v.join(' / ') : String(v || ''));
        return `(${k}) ${disp}`;
      }).join(' · ');
    }
    return item.graderType === 'rubric_async' ? '(Chấm theo rubric)' : '—';
  }
  const options = Array.isArray(item.options) ? item.options : [];
  const optMap = new Map(options.map(o => [String(o.id), o.label]));

  if (Array.isArray(exp)) {
    return exp.map(ans => optMap.get(String(ans)) || String(ans)).join(', ');
  }

  if (typeof exp === 'object') {
    if ('error' in exp || 'correction' in exp) {
      return `Lỗi: ${exp.error || '—'} → Sửa: ${exp.correction || '—'}`;
    }

    const keys = Object.keys(exp).sort((a: string, b: string) => {
      const na = parseInt(a, 10);
      const nb = parseInt(b, 10);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return a.localeCompare(b);
    });

    if (keys.length === 0) return '—';

    const parts = keys.map(k => {
      const v = exp[k];
      let disp = '';
      if (Array.isArray(v)) {
        disp = v.join(' / ');
      } else if (v && typeof v === 'object' && Array.isArray(v.accepted)) {
        disp = v.accepted.join(' / ');
      } else {
        disp = String(v ?? '');
      }
      return `(${k}) ${disp}`;
    });

    return parts.join(' · ');
  }

  const raw = String(exp);
  if (optMap.has(raw)) {
    return `${optMap.get(raw)} (${raw})`;
  }
  return raw;
}

export function getScoreTier(earned: unknown, maximum: unknown): string | null {
  if (earned === null || earned === undefined || maximum === null || maximum === undefined || Number(maximum) <= 0) {
    return null;
  }
  const ratio = (Number(earned) / Number(maximum)) * 100;
  if (ratio >= 60) {
    return 'tier-yellow';
  }
  if (ratio >= 45) {
    return 'tier-red';
  }
  return 'tier-gray';
}

export function computeClassSkillSummary(payload?: ClassSkillPayload | null) {
  const students = Array.isArray(payload?.students) ? payload.students : [];
  const skills = Array.isArray(payload?.skills) ? payload.skills : [];

  const totalStudents = students.length;
  const submittedStudents = students.filter(s => s.status !== 'not_started' && s.attemptId);
  const submittedCount = submittedStudents.length;

  const studentsWithTotal = students.filter(s => s.total && typeof s.total.earned === 'number' && Number(s.total.maximum) > 0);
  let totalAverage: { earned: number, maximum: number, tier: string | null, studentCount: number } | null = null;
  if (studentsWithTotal.length > 0) {
    const sumEarned = studentsWithTotal.reduce((acc, s) => acc + Number(s.total!.earned), 0);
    const avgEarned = Math.round((sumEarned / studentsWithTotal.length) * 10) / 10;
    const maxScore = Number(studentsWithTotal[0].total!.maximum) || 100;
    totalAverage = {
      earned: avgEarned,
      maximum: maxScore,
      tier: getScoreTier(avgEarned, maxScore),
      studentCount: studentsWithTotal.length
    };
  }

  const skillSummaries = skills.map(skill => {
    const normCode = normalizeSkillCode(skill.code);
    const label = (CANONICAL_SKILL_LABELS[normCode] || CANONICAL_SKILL_LABELS[skill.code] || skill.code).toUpperCase();
    const withSkill = students.filter(s => s.skills?.[skill.code] && typeof s.skills[skill.code]!.earned === 'number' && Number(s.skills[skill.code]!.maximum) > 0);
    if (withSkill.length === 0) {
      return {
        code: skill.code,
        label,
        earned: null,
        maximum: skill.maximum,
        tier: null,
        studentCount: 0
      };
    }
    const sumEarned = withSkill.reduce((acc, s) => acc + Number(s.skills![skill.code]!.earned), 0);
    const avgEarned = Math.round((sumEarned / withSkill.length) * 10) / 10;
    const maxScore = Number(withSkill[0].skills![skill.code]!.maximum) || skill.maximum;
    return {
      code: skill.code,
      label,
      earned: avgEarned,
      maximum: maxScore,
      tier: getScoreTier(avgEarned, maxScore),
      studentCount: withSkill.length
    };
  });

  return {
    totalStudents,
    submittedCount,
    totalAverage,
    skills: skillSummaries
  };
}

export function formatCompactScore(score?: ReportScore | null): string {
  if (!score) return '—';
  if (score.status === 'pending') return 'Chờ chấm';
  if (score.earned === null || score.earned === undefined) return '—';
  const val = Number(score.earned);
  const formatted = Number.isInteger(val) ? String(val) : String(Math.round(val * 100) / 100);
  return score.status === 'provisional' ? `${formatted} (Tạm tính)` : formatted;
}

export function formatSubmissionTimestamp(dateStr: string | null | undefined, locale = 'vi-VN', timeZone = 'Asia/Ho_Chi_Minh') {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  const timeFormatter = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone });
  const dateFormatter = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone });
  return {
    time: timeFormatter.format(d),
    date: dateFormatter.format(d)
  };
}

export const AVATAR_PALETTES = [
  { bg: '#fee2e2', text: '#991b1b', border: '#fecaca' }, // Red / Crimson
  { bg: '#fef3c7', text: '#92400e', border: '#fde68a' }, // Amber
  { bg: '#dcfce7', text: '#166534', border: '#bbf7d0' }, // Green
  { bg: '#e0f2fe', text: '#0369a1', border: '#bae6fd' }, // Blue / Sky
  { bg: '#ede9fe', text: '#5b21b6', border: '#ddd6fe' }, // Purple
  { bg: '#fce7f3', text: '#9d174d', border: '#fbcfe8' }, // Pink
  { bg: '#ccfbf1', text: '#115e59', border: '#99f6e4' }, // Teal
  { bg: '#ffedd5', text: '#9a3412', border: '#fed7aa' }  // Orange
];

export function getStudentInitials(name: unknown): string {
  if (!name || typeof name !== 'string') return 'HV';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'HV';
  if (words.length === 1) {
    return Array.from(words[0]).slice(0, 2).join('').toUpperCase();
  }
  const first = Array.from(words[0])[0] || '';
  const second = Array.from(words[1])[0] || '';
  return (first + second).toUpperCase();
}

export function getAvatarColor(nameOrId: unknown) {
  const str = String(nameOrId || '');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % AVATAR_PALETTES.length;
  return AVATAR_PALETTES[index];
}

export interface DepartedStudent { studentRef?: string, name?: string, email?: string }

// Người không còn trong lớp và chưa làm bài: gom vào nhóm thu gọn, không tính là chưa nộp.
export function departedGroupHtml(students: DepartedStudent[] | undefined, { canReactivate = false } = {}): string {
  if (!students?.length) return '';
  const items = students.map(s => `<li>${escapeHtml(s.name)}${s.email ? ` · ${escapeHtml(s.email)}` : ''}${canReactivate && s.studentRef ? ` <button type="button" class="btn-secondary btn-sm" data-reactivate="${escapeHtml(s.studentRef)}">Bật lại</button>` : ''}</li>`).join('');
  return `<details class="departed-group"><summary>Không còn trong lớp (${students.length})</summary><ul>${items}</ul></details>`;
}
