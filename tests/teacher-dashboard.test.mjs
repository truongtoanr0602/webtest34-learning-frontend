import { readDashboardCss } from './helpers/dashboard-css.mjs';
import { readDashboardSource } from './helpers/dashboard-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignmentResultsPath,
  assignmentExamModePath,
  attemptDetailPath,
  assignmentUrl,
  fixtureHeaders,
  formatDashboardScore,
  formatAssignmentWindow,
  resultStatusLabel,
  attemptStatusLabel,
  verdictLabel,
  readDashboardState,
  manualGradingDraftPath,
  manualGradingCompletePath,
  validateManualGradingScores,
  attemptPublishPath,
  assignmentPublishAllPath,
  formatPublicationStatus,
  assignmentRosterPath,
  eligibleStudentsPath,
  studentTransferPath,
  grantRetakePath,
  authLoginPath,
  authLogoutPath,
  authMePath,
  authHeaders,
  teacherRoleLabel,
  getRoleCapabilities,
  defaultApiBase,
  localStudentUrl,
  extractAttemptSkills,
  formatCompactPrompt,
  resolveStudentAnswerDisplay,
  resolveExpectedAnswerDisplay,
  getScoreTier,
  computeClassSkillSummary,
  formatCompactScore,
  formatSubmissionTimestamp,
  resetDashboardState,
  formatClassOptionLabel,
  extractPhase,
  formatAssignmentMeta,
  filterClasses,
  formatClassFilterCountLabel,
  assignmentResultsExportPath,
  toggleExportXlsxButton,
  downloadResultsXlsx,
  readDashboardTab,
  switchDashboardTab,
  SUPPORTED_DASHBOARD_TABS
} from '../term-tests/teacher-dashboard/app.js';

test('defaultApiBase always resolves to the production origin, including local hosts', () => {
  assert.equal(defaultApiBase({ hostname: 'localhost' }), 'https://webtest.izoneacademic.com');
  assert.equal(defaultApiBase({ hostname: '127.0.0.1' }), 'https://webtest.izoneacademic.com');
  assert.equal(defaultApiBase({ hostname: 'anhnd2102.github.io' }), 'https://webtest.izoneacademic.com');
  assert.equal(defaultApiBase(null), 'https://webtest.izoneacademic.com');
});

test('localStudentUrl points student links at the local server with the production API only when the dashboard runs locally', () => {
  const pages = 'https://anhnd2102.github.io/webtest34-learning-frontend/term-tests/webtest-34-demo/index.html?demoCourse=34&test=1&class=IC2293#test=34010000-0000-4000-8000-000000000002';
  assert.equal(
    localStudentUrl(pages, { hostname: '127.0.0.1', origin: 'http://127.0.0.1:8090' }),
    'http://127.0.0.1:8090/term-tests/webtest-34-demo/index.html?demoCourse=34&test=1&class=IC2293&prod=1#test=34010000-0000-4000-8000-000000000002'
  );
  assert.equal(localStudentUrl(pages, { hostname: 'anhnd2102.github.io', origin: 'https://anhnd2102.github.io' }), pages);
  assert.equal(localStudentUrl('', { hostname: 'localhost', origin: 'http://localhost:8090' }), '');
});

test('dashboard URL preserves class and assignment selection', () => {
  const url = assignmentUrl('https://example.test/term-tests/teacher-dashboard/?classId=101', {
    classId: '202',
    assignmentId: '22222222-2222-4222-8222-222222222222'
  });
  assert.equal(url.searchParams.get('classId'), '202');
  assert.equal(url.searchParams.get('assignmentId'), '22222222-2222-4222-8222-222222222222');
  assert.deepEqual(readDashboardState(url), {
    classId: '202',
    assignmentId: '22222222-2222-4222-8222-222222222222'
  });
});

test('fixture request sends only the identity key and never caller-declared authorization', () => {
  assert.deepEqual(fixtureHeaders({ actorId: 'lead@izone.test' }), {
    'X-Teacher-Fixture-Id': 'lead@izone.test'
  });
});

test('assignment time display handles open-ended windows', () => {
  assert.equal(formatAssignmentWindow(null, null), 'Không giới hạn thời gian');
  assert.match(formatAssignmentWindow('2026-10-01T00:00:00.000Z', '2026-10-08T00:00:00.000Z', 'vi-VN', 'UTC'), /01\/10\/2026.*08\/10\/2026.*UTC/);
});

test('result score display distinguishes missing, pending, provisional, and final scores', () => {
  assert.equal(formatDashboardScore(null), '—');
  assert.equal(formatDashboardScore({ earned: 0, maximum: 3, status: 'pending' }), 'Chờ chấm');
  assert.equal(formatDashboardScore({ earned: 1, maximum: 9, status: 'provisional' }), '1/9 · Tạm tính');
  assert.equal(formatDashboardScore({ earned: 5, maximum: 9, status: 'final' }), '5/9');
});

test('result view requests the selected assignment and labels roster statuses', () => {
  assert.equal(
    assignmentResultsPath('101', '11111111-1111-4111-8111-111111111111'),
    '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/results'
  );
  assert.equal(resultStatusLabel('not_started'), 'Chưa bắt đầu');
  assert.equal(resultStatusLabel('review_required'), 'Cần duyệt');
  assert.equal(resultStatusLabel('complete'), 'Hoàn tất');
});

test('assignmentExamModePath uses the scoped teacher endpoint', () => {
  assert.equal(assignmentExamModePath('101', '11111111-1111-4111-8111-111111111111'), '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/exam-mode');
});

test('assignmentResultsPath serializes search, filter, sort, and pagination query options', () => {
  const path = assignmentResultsPath('101', '11111111-1111-4111-8111-111111111111', {
    q: 'nguyễn',
    status: 'review_required',
    minScore: '50',
    maxScore: '80',
    skill: 'reading',
    sortBy: 'score',
    sortDir: 'desc',
    page: 2
  });
  const url = new URL(`http://localhost${path}`);
  assert.equal(url.pathname, '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/results');
  assert.equal(url.searchParams.get('q'), 'nguyễn');
  assert.equal(url.searchParams.get('status'), 'review_required');
  assert.equal(url.searchParams.get('minScore'), '50');
  assert.equal(url.searchParams.get('maxScore'), '80');
  assert.equal(url.searchParams.get('skill'), 'reading');
  assert.equal(url.searchParams.get('sortBy'), 'score');
  assert.equal(url.searchParams.get('sortDir'), 'desc');
  assert.equal(url.searchParams.get('page'), '2');
});

test('dashboard URL state management retains search, filter, sort, and pagination across reload', () => {
  const initial = assignmentUrl('https://example.test/term-tests/teacher-dashboard/', {
    classId: '101',
    assignmentId: '11111111-1111-4111-8111-111111111111',
    q: 'an',
    status: 'complete',
    minScore: '60',
    maxScore: '100',
    sortBy: 'name',
    sortDir: 'asc',
    page: 3
  });
  const parsed = readDashboardState(initial);
  assert.deepEqual(parsed, {
    classId: '101',
    assignmentId: '11111111-1111-4111-8111-111111111111',
    q: 'an',
    status: 'complete',
    minScore: '60',
    maxScore: '100',
    sortBy: 'name',
    sortDir: 'asc',
    page: 3
  });
});

test('teacher dashboard index.html provides required controls and result containers', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="identity-form"/);
  assert.match(html, /id="class-select"/);
  assert.match(html, /id="assignments"/);
  assert.match(html, /id="status"/);
  assert.match(html, /id="results"/);
  assert.match(html, /id="results-content"/);
  assert.match(html, /id="exam-mode-toggle"/);
  assert.match(html, /id="search-input"/);
  assert.match(html, /id="status-filter"/);
  assert.match(html, /id="min-score-input"/);
  assert.match(html, /id="max-score-input"/);
  assert.match(html, /id="sort-by-select"/);
  assert.match(html, /id="sort-dir-select"/);
  assert.match(html, /id="refresh-btn"/);
  assert.match(html, /id="last-updated"/);
  assert.match(html, /id="pagination-bar"/);
  assert.match(html, /id="prev-page-btn"/);
  assert.match(html, /id="next-page-btn"/);
  assert.match(html, /id="attempt-detail"/);
  assert.match(html, /id="close-attempt-detail-btn"/);
  assert.match(html, /id="detail-heading"/);
  assert.match(html, /id="detail-meta"/);
  assert.match(html, /id="detail-scores"/);
  assert.match(html, /id="detail-items"/);
  assert.match(html, /id="detail-attempt-history"/);
  // Lịch sử chấm đã được gỡ khỏi drawer chi tiết (860e55f); không để lại section ẩn vĩnh viễn.
  assert.doesNotMatch(html, /detail-grading-history/);
});


test('attemptDetailPath builds canonical endpoint path', () => {
  assert.equal(
    attemptDetailPath('101', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333'),
    '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/attempts/33333333-3333-4333-8333-333333333333'
  );
});

test('attemptStatusLabel and verdictLabel return Vietnamese domain terminology', () => {
  assert.equal(attemptStatusLabel('active'), 'Đang làm');
  assert.equal(attemptStatusLabel('submitted'), 'Đã nộp');
  assert.equal(attemptStatusLabel('superseded'), 'Bị thay thế');

  assert.equal(verdictLabel('correct'), 'Đúng');
  assert.equal(verdictLabel('incorrect'), 'Sai');
  assert.equal(verdictLabel('partial'), 'Đúng một phần');
  assert.equal(verdictLabel('pending'), 'Chờ chấm');
  assert.equal(verdictLabel('manual_review'), 'Cần duyệt');
  assert.equal(verdictLabel('ungraded'), 'Chưa chấm');
  assert.equal(verdictLabel('not_submitted'), 'Chưa nộp');
});

test('dashboard URL state management retains attemptId across navigation', () => {
  const url = assignmentUrl('https://example.test/term-tests/teacher-dashboard/', {
    classId: '101',
    assignmentId: '11111111-1111-4111-8111-111111111111',
    attemptId: '33333333-3333-4333-8333-333333333333'
  });
  assert.equal(url.searchParams.get('attemptId'), '33333333-3333-4333-8333-333333333333');
  const parsed = readDashboardState(url);
  assert.equal(parsed.attemptId, '33333333-3333-4333-8333-333333333333');
});

test('manualGradingDraftPath and manualGradingCompletePath build canonical endpoints', () => {
  assert.equal(
    manualGradingDraftPath('101', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333'),
    '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/attempts/33333333-3333-4333-8333-333333333333/manual-grading/draft'
  );
  assert.equal(
    manualGradingCompletePath('101', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333'),
    '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/attempts/33333333-3333-4333-8333-333333333333/manual-grading/complete'
  );
});

test('teacher dashboard index.html provides manual grading controls and conflict alert container', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="save-draft-btn"/);
  assert.match(html, /id="complete-grading-btn"/);
  assert.match(html, /id="draft-status-msg"/);
  assert.match(html, /id="conflict-alert"/);
});

test('validateManualGradingScores checks missing review scores and out-of-range scores', () => {
  const items = [
    { itemVersionId: 'item-1', needsReview: true, canGrade: true, maxScore: 3 },
    { itemVersionId: 'item-2', needsReview: false, canGrade: false, maxScore: 2 }
  ];

  // Missing score for review item
  const emptyScores = {};
  const resMissing = validateManualGradingScores(items, emptyScores);
  assert.equal(resMissing.valid, false);
  assert.match(resMissing.message, /còn câu cần duyệt/i);

  // Score exceeds maxScore
  const overScores = { 'item-1': 4 };
  const resOver = validateManualGradingScores(items, overScores);
  assert.equal(resOver.valid, false);
  assert.match(resOver.message, /không hợp lệ/i);

  // Negative score
  const negScores = { 'item-1': -1 };
  const resNeg = validateManualGradingScores(items, negScores);
  assert.equal(resNeg.valid, false);

  // Valid score
  const validScores = { 'item-1': 2.5 };
  const resValid = validateManualGradingScores(items, validScores);
  assert.equal(resValid.valid, true);
  assert.equal(resValid.message, '');
});

test('attemptPublishPath builds canonical endpoint', () => {
  assert.equal(
    attemptPublishPath('101', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333'),
    '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/attempts/33333333-3333-4333-8333-333333333333/publish'
  );
  assert.equal(
    assignmentPublishAllPath('101', '11111111-1111-4111-8111-111111111111'),
    '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/publish'
  );
});

test('formatPublicationStatus returns correct labels and metadata', () => {
  assert.equal(formatPublicationStatus(null), 'Chưa công bố');
  assert.equal(formatPublicationStatus({ published: false }), 'Chưa công bố');
  assert.equal(formatPublicationStatus({ published: true }), 'Đã công bố');
});

test('teacher dashboard index.html provides publication button', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="publish-result-btn"/);
  assert.match(html, /id="publish-all-btn"/);
});

test('assignmentRosterPath, eligibleStudentsPath, and studentTransferPath build canonical endpoints', () => {
  const asgId = '11111111-1111-4111-8111-111111111111';
  const sRef = '44444444-4444-4444-8444-444444444441';
  assert.equal(
    assignmentRosterPath('101', asgId),
    '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/roster'
  );
  assert.equal(
    eligibleStudentsPath('101', asgId),
    '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/eligible-students'
  );
  assert.equal(
    studentTransferPath('101', sRef),
    '/api/teacher/classes/101/students/44444444-4444-4444-8444-444444444441/transfer'
  );
});

test('teacher dashboard index.html provides add student controls and modal', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="add-student-btn"/);
  assert.match(html, /id="add-student-modal"/);
});

test('grantRetakePath builds canonical endpoint and labels retake statuses', () => {
  const classId = '101';
  const asgId = '11111111-1111-4111-8111-111111111111';
  const sRef = '44444444-4444-4444-8444-444444444441';
  assert.equal(
    grantRetakePath(classId, asgId, sRef),
    '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/students/44444444-4444-4444-8444-444444444441/retake'
  );
  assert.equal(resultStatusLabel('retake_granted'), 'Được phép làm lại');
  assert.equal(resultStatusLabel('retaking'), 'Đang làm lại');
  assert.equal(resultStatusLabel('retake_expired'), 'Quyền làm lại đã hết hạn');
  assert.equal(attemptStatusLabel('superseded'), 'Bị thay thế');
  assert.equal(attemptStatusLabel('expired'), 'Hết hạn');
});

test('teacher dashboard index.html provides grant retake modal and status filter options', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="grant-retake-modal"/);
  assert.match(html, /id="grant-retake-btn"/);
  assert.match(html, /id="retake-reason-input"/);
  assert.match(html, /id="retake-expires-at-input"/);
  assert.match(html, /value="retake_granted"/);
  assert.match(html, /value="retaking"/);
  assert.match(html, /value="retake_expired"/);

  // Verify grant-retake-modal is top-level outside view-grading container to prevent modal freeze
  const viewGradingIdx = html.indexOf('id="view-grading"');
  const grantRetakeIdx = html.indexOf('id="grant-retake-modal"');
  assert.ok(viewGradingIdx > 0 && grantRetakeIdx > 0);
  assert.ok(grantRetakeIdx > viewGradingIdx, 'grant-retake-modal must be placed outside view-grading');
});

test('teacher dashboard styles.css and student runner provide retake expiry and preflight notices', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();
  assert.match(css, /\.result-status\.retake_expired/);

  // Th\u00f4ng b\u00e1o quy\u1ec1n l\u00e0m l\u1ea1i ph\u00eda h\u1ecdc vi\u00ean \u0111\u01b0\u1ee3c ki\u1ec3m b\u1eb1ng h\u00e0nh vi trong tests/browser/candidate-entry-review-smoke.mjs.
});

test('teacher dashboard auth endpoints and headers use canonical authorization', () => {
  assert.equal(authLoginPath(), '/api/teacher/auth/login');
  assert.equal(authLogoutPath(), '/api/teacher/auth/logout');
  assert.equal(authMePath(), '/api/teacher/auth/me');

  assert.deepEqual(authHeaders({ token: 'sess_abc123' }), {
    Authorization: 'Bearer sess_abc123'
  });
  assert.deepEqual(authHeaders({ actorId: 'teacher@izone.edu.vn' }), {
    'X-Teacher-Fixture-Id': 'teacher@izone.edu.vn'
  });
  assert.deepEqual(authHeaders({ token: 'sess_abc123', actorId: 'ignored@izone.edu.vn' }), {
    Authorization: 'Bearer sess_abc123'
  });
  assert.deepEqual(authHeaders({}), {});
});

test('teacherRoleLabel formats friendly labels per teacher role and course codes', () => {
  assert.equal(teacherRoleLabel('admin'), 'Quản trị viên (Toàn quyền)');
  assert.equal(teacherRoleLabel('lead', ['IELTS34', 'IELTS45']), 'Trưởng bộ môn (Khối IELTS34, IELTS45)');
  assert.equal(teacherRoleLabel('lead', []), 'Trưởng bộ môn (Khối Khối)');
  assert.equal(teacherRoleLabel('qm'), 'Quản lý chất lượng');
  assert.equal(teacherRoleLabel('teacher'), 'Giáo viên phụ trách lớp');
});

test('teacher dashboard index.html and styles.css provide database login and teacher profile elements', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="auth-panel"/);
  assert.match(html, /id="login-form"/);
  assert.match(html, /id="login-email"/);
  assert.match(html, /id="login-phone"/);
  assert.match(html, /id="login-error"/);
  assert.match(html, /id="teacher-profile"/);
  assert.match(html, /id="teacher-profile-name"/);
  assert.match(html, /id="teacher-role-badge"/);
  assert.match(html, /id="logout-btn"/);

  const css = await readDashboardCss();
  assert.match(css, /#teacher-profile/);
  assert.match(css, /\.role-badge\.admin/);
  assert.match(css, /\.role-badge\.lead/);
  assert.match(css, /\.role-badge\.teacher/);
});

test('multi-course grading presentation invariants across Course 03, Course 34, and Course 45', () => {
  // Course 03 (Scale 100): must be earned/max, never %
  const c03Score = formatDashboardScore({ earned: 87.5, maximum: 100, status: 'final' });
  assert.equal(c03Score, '87.5/100');
  assert.doesNotMatch(c03Score, /%/);

  // Course 45 (Speaking rubric scale 9 or 10): must be earned/max, never %
  const c45Score = formatDashboardScore({ earned: 6.5, maximum: 9, status: 'final' });
  assert.equal(c45Score, '6.5/9');
  assert.doesNotMatch(c45Score, /%/);

  // Course 34 (Scale 25): must be earned/max, never %
  const c34Score = formatDashboardScore({ earned: 18, maximum: 25, status: 'final' });
  assert.equal(c34Score, '18/25');
  assert.doesNotMatch(c34Score, /%/);

  // Provisional total score: distinct from final, never %
  const provisional = formatDashboardScore({ earned: 18, maximum: 25, status: 'provisional' });
  assert.equal(provisional, '18/25 · Tạm tính');
  assert.doesNotMatch(provisional, /%/);

  // Missing or untested skill: display "—", never 0 or 0%
  assert.equal(formatDashboardScore(null), '—');
});

test('dashboard URL preserves class and assignment isolation across multiple classes', () => {
  const c34AUrl = assignmentUrl('https://example.test/term-tests/teacher-dashboard/', {
    classId: 'class-c34-a',
    assignmentId: 'assign-c34-a-1'
  });
  assert.deepEqual(readDashboardState(c34AUrl), {
    classId: 'class-c34-a',
    assignmentId: 'assign-c34-a-1'
  });

  const c34BUrl = assignmentUrl(c34AUrl.toString(), {
    classId: 'class-c34-b',
    assignmentId: 'assign-c34-b-2'
  });
  assert.deepEqual(readDashboardState(c34BUrl), {
    classId: 'class-c34-b',
    assignmentId: 'assign-c34-b-2'
  });
});

test('teacher dashboard index.html and styles.css provide conflict alert element and styles', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="conflict-alert"/);
  assert.match(html, /class="conflict-alert"/);

  const css = await readDashboardCss();
  assert.match(css, /\.conflict-alert/);
});

test('teacher dashboard index.html and styles.css provide student test link bar and copy button', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="showcase-link-bar"/);
  assert.match(html, /id="showcase-student-url"/);
  assert.match(html, /id="copy-showcase-link-btn"/);
  assert.match(html, /id="open-showcase-link-btn"/);
  // Thanh link cũ trong Trung tâm chấm điểm đã bị thay bằng thanh link ở thẻ bài được giao và đã được gỡ hẳn.
  assert.doesNotMatch(html, /id="assignment-link-bar"|id="assignment-student-url"|id="copy-student-link-btn"|id="open-student-link-btn"/);

  const css = await readDashboardCss();
  assert.match(css, /\.assignment-link-bar/);
  assert.match(css, /\.student-url-input/);
  assert.match(css, /\.card-copy-btn/);
});

test('extractAttemptSkills groups items by primary skill and aggregates scores & review counts', () => {
  const items = [
    { itemVersionId: 'v1', position: 1, primarySkill: 'vocabulary', scoreEarned: 0.5, maxScore: 0.5, needsReview: false, canGrade: false },
    { itemVersionId: 'v2', position: 2, primarySkill: 'vocabulary', scoreEarned: 0, maxScore: 0.5, needsReview: false, canGrade: false },
    { itemVersionId: 'v3', position: 3, primarySkill: 'writing', scoreEarned: 1.0, maxScore: 2.0, needsReview: true, canGrade: true },
    { itemVersionId: 'v4', position: 4, primarySkill: 'speaking', scoreEarned: 0, maxScore: 2.0, needsReview: true, canGrade: true }
  ];

  const result = extractAttemptSkills(items);
  assert.equal(result.skills.length, 3);
  assert.deepEqual(result.skills.map(s => s.code), ['vocabulary', 'writing', 'speaking']);

  const allSummary = result.summary['all'];
  assert.equal(allSummary.totalItems, 4);
  assert.equal(allSummary.needsReviewCount, 2);
  assert.equal(allSummary.scoreEarned, 1.5);
  assert.equal(allSummary.maxScore, 5.0);

  const vocabSummary = result.summary['vocabulary'];
  assert.equal(vocabSummary.totalItems, 2);
  assert.equal(vocabSummary.needsReviewCount, 0);
  assert.equal(vocabSummary.scoreEarned, 0.5);
  assert.equal(vocabSummary.maxScore, 1.0);

  const writingSummary = result.summary['writing'];
  assert.equal(writingSummary.totalItems, 1);
  assert.equal(writingSummary.needsReviewCount, 1);
});

test('extractAttemptSkills tính theo điểm đang sửa (draftScore) và đếm câu tạm tính theo kỹ năng', () => {
  const items = [
    { itemVersionId: 'v1', primarySkill: 'writing', scoreEarned: 1, maxScore: 2, draftScore: 1.5 },
    { itemVersionId: 'v2', primarySkill: 'writing', scoreEarned: 2, maxScore: 2, draftScore: 2 },
    { itemVersionId: 'v3', primarySkill: 'vocabulary', scoreEarned: 0.5, maxScore: 1, draftScore: null }
  ];
  const { summary } = extractAttemptSkills(items);
  assert.equal(summary.all.scoreEarned, 4);
  assert.equal(summary.all.pendingCount, 1);
  assert.equal(summary.writing.scoreEarned, 3.5);
  assert.equal(summary.writing.pendingCount, 1);
  assert.equal(summary.vocabulary.scoreEarned, 0.5);
  assert.equal(summary.vocabulary.pendingCount, 0);
});

test('formatCompactPrompt produces concise prompt without dumping massive option lists for text_select_pair', () => {
  const item = {
    position: 1,
    interactionType: 'text_select_pair',
    prompt: '1. Từ/cụm từ nghe được',
    options: Array.from({ length: 15 }, (_, i) => ({ id: `meaning-${i + 1}`, label: `Định nghĩa số ${i + 1}` }))
  };

  const compact = formatCompactPrompt(item);
  assert.equal(compact.text, '1. Từ/cụm từ nghe được');
  assert.equal(compact.optionsCount, 15);
  assert.equal(compact.hasExtensiveOptions, true);
});

test('resolveStudentAnswerDisplay resolves option labels and formats scalar/array answers', () => {
  const itemWithOpt = {
    interactionType: 'text_select_pair',
    studentAnswer: 'meaning-02',
    options: [
      { id: 'meaning-01', label: 'bạn cùng lớp' },
      { id: 'meaning-02', label: 'bảo thủ' }
    ]
  };
  assert.equal(resolveStudentAnswerDisplay(itemWithOpt), 'bảo thủ (meaning-02)');

  const itemArray = {
    studentAnswer: ['A', 'C'],
    options: [
      { id: 'A', label: 'Lựa chọn A' },
      { id: 'B', label: 'Lựa chọn B' },
      { id: 'C', label: 'Lựa chọn C' }
    ]
  };
  assert.equal(resolveStudentAnswerDisplay(itemArray), 'Lựa chọn A, Lựa chọn C');

  const itemNull = { studentAnswer: null };
  assert.equal(resolveStudentAnswerDisplay(itemNull), '(Chưa trả lời)');
});

test('resolveExpectedAnswerDisplay formats expected answers cleanly', () => {
  const item = {
    expectedAnswer: 'meaning-02',
    options: [
      { id: 'meaning-01', label: 'bạn cùng lớp' },
      { id: 'meaning-02', label: 'bảo thủ' }
    ]
  };
  assert.equal(resolveExpectedAnswerDisplay(item), 'bảo thủ (meaning-02)');

  const itemNoExp = { expectedAnswer: null, graderType: 'rubric_async' };
  assert.equal(resolveExpectedAnswerDisplay(itemNoExp), '(Chấm theo rubric)');
});

test('teacher dashboard index.html provides table grading view containers and context modal', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');

  assert.match(html, /id="attempt-skill-tabs"/);
  assert.match(html, /id="skill-summary-card"/);
  assert.match(html, /id="detail-items-table"/);
  assert.match(html, /id="item-context-modal"/);
  assert.match(html, /id="close-item-modal-btn"/);
});

test('teacher dashboard styles.css provides table grading and skill tab styles', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.grading-table/);
  assert.match(css, /\.skill-tabs/);
  assert.match(css, /\.skill-tab-btn/);
  assert.match(css, /\.skill-summary-card/);
  assert.match(css, /\.item-context-modal/);
});

test('extractAttemptSkills groups sections with accurate titles, scores, and correct counts matching student view', () => {
  const items = [
    {
      itemVersionId: 'v1',
      position: 1,
      sectionId: 'sec-1',
      sectionTitle: 'Vocabulary · Nghe từ và chọn nghĩa',
      primarySkill: 'vocabulary',
      scoreEarned: 0.5,
      maxScore: 0.5,
      verdict: 'correct',
      needsReview: false
    },
    {
      itemVersionId: 'v2',
      position: 2,
      sectionId: 'sec-1',
      sectionTitle: 'Vocabulary · Nghe từ và chọn nghĩa',
      primarySkill: 'vocabulary',
      scoreEarned: 0,
      maxScore: 0.5,
      verdict: 'incorrect',
      needsReview: false
    },
    {
      itemVersionId: 'v3',
      position: 3,
      sectionId: 'sec-2',
      sectionTitle: 'Listening · Đúng/Sai',
      primarySkill: 'listening',
      scoreEarned: 1.0,
      maxScore: 1.0,
      verdict: 'correct',
      needsReview: false
    }
  ];

  const result = extractAttemptSkills(items);
  assert.equal(result.skills.length, 2);
  assert.deepEqual(result.skills.map(s => s.code), ['vocabulary', 'listening']);
  assert.equal(result.skills[0].label, 'Vocabulary');
  assert.equal(result.skills[1].label, 'Listening');

  // Verify sections grouping in result
  assert.ok(Array.isArray(result.sections));
  assert.equal(result.sections.length, 2);

  const sec1 = result.sections[0];
  assert.equal(sec1.title, 'Vocabulary · Nghe từ và chọn nghĩa');
  assert.equal(sec1.skillCode, 'vocabulary');
  assert.equal(sec1.totalItems, 2);
  assert.equal(sec1.correctCount, 1);
  assert.equal(sec1.scoreEarned, 0.5);
  assert.equal(sec1.maxScore, 1.0);

  const sec2 = result.sections[1];
  assert.equal(sec2.title, 'Listening · Đúng/Sai');
  assert.equal(sec2.skillCode, 'listening');
  assert.equal(sec2.totalItems, 1);
  assert.equal(sec2.correctCount, 1);
  assert.equal(sec2.scoreEarned, 1.0);
  assert.equal(sec2.maxScore, 1.0);
});

test('styles.css enforces table-layout fixed, white-space normal, and section header styling to prevent text collision', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  // Ensure table-layout: fixed is configured on grading-table
  assert.match(css, /\.grading-table\s*\{[^}]*table-layout:\s*fixed/);
  // Ensure white-space: normal and word wrapping on grading-table td
  assert.match(css, /\.grading-table\s+(?:th,\s*\.grading-table\s+)?td\s*\{[^}]*white-space:\s*normal/);
  // Ensure section-header-row styling exists
  assert.match(css, /\.section-header-row/);
});

test('getScoreTier classifies scores into yellow (>=60%), red (45-59.9%), and gray (<45%) tiers', () => {
  assert.equal(getScoreTier(75, 100), 'tier-yellow');
  assert.equal(getScoreTier(60, 100), 'tier-yellow');
  assert.equal(getScoreTier(59.9, 100), 'tier-red');
  assert.equal(getScoreTier(45, 100), 'tier-red');
  assert.equal(getScoreTier(44.9, 100), 'tier-gray');
  assert.equal(getScoreTier(0, 100), 'tier-gray');

  // Multi-skill tests with different maximum scores
  assert.equal(getScoreTier(15, 25), 'tier-yellow'); // 60%
  assert.equal(getScoreTier(12, 25), 'tier-red');    // 48%
  assert.equal(getScoreTier(10, 25), 'tier-gray');   // 40%

  // Edge cases
  assert.equal(getScoreTier(null, 100), null);
  assert.equal(getScoreTier(50, 0), null);
});

test('computeClassSkillSummary calculates class average and per-skill breakdown', () => {
  const payload = {
    skills: [
      { code: 'vocabulary', maximum: 25 },
      { code: 'listening', maximum: 25 }
    ],
    students: [
      {
        name: 'Student A',
        status: 'complete',
        attemptId: 'att-1',
        total: { earned: 80, maximum: 100, status: 'final' },
        skills: {
          vocabulary: { earned: 20, maximum: 25, status: 'final' },
          listening: { earned: 20, maximum: 25, status: 'final' }
        }
      },
      {
        name: 'Student B',
        status: 'complete',
        attemptId: 'att-2',
        total: { earned: 50, maximum: 100, status: 'final' },
        skills: {
          vocabulary: { earned: 10, maximum: 25, status: 'final' },
          listening: { earned: 15, maximum: 25, status: 'final' }
        }
      },
      {
        name: 'Student C',
        status: 'not_started',
        attemptId: null,
        total: null,
        skills: {
          vocabulary: null,
          listening: null
        }
      }
    ]
  };

  const summary = computeClassSkillSummary(payload);
  assert.equal(summary.totalStudents, 3);
  assert.equal(summary.submittedCount, 2);
  assert.ok(summary.totalAverage);
  assert.equal(summary.totalAverage.earned, 65); // (80 + 50) / 2
  assert.equal(summary.totalAverage.maximum, 100);
  assert.equal(summary.totalAverage.tier, 'tier-yellow');

  assert.equal(summary.skills.length, 2);
  assert.equal(summary.skills[0].code, 'vocabulary');
  assert.equal(summary.skills[0].earned, 15); // (20 + 10) / 2
  assert.equal(summary.skills[0].maximum, 25);
  assert.equal(summary.skills[0].tier, 'tier-yellow'); // 15/25 = 60%

  assert.equal(summary.skills[1].code, 'listening');
  assert.equal(summary.skills[1].earned, 17.5); // (20 + 15) / 2
  assert.equal(summary.skills[1].maximum, 25);
  assert.equal(summary.skills[1].tier, 'tier-yellow'); // 17.5/25 = 70%
});

test('teacher dashboard index.html removes % symbols from filters and provides class skill summary container', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');

  // Must not have % in score filter labels or placeholders
  assert.equal(html.includes('Từ (%)'), false);
  assert.equal(html.includes('Đến (%)'), false);
  assert.equal(html.includes('placeholder="0%"'), false);
  assert.equal(html.includes('placeholder="100%"'), false);

  // Must provide proper filter labels and container
  assert.match(html, /<span>Từ điểm<\/span>/);
  assert.match(html, /<span>Đến điểm<\/span>/);
  assert.match(html, /id="class-skill-summary"/);
});

test('teacher dashboard styles.css provides class summary cards and tier colors without inline-block on td', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.tier-yellow/);
  assert.match(css, /\.tier-red/);
  assert.match(css, /\.tier-gray/);
  assert.match(css, /\.class-skill-summary/);
  assert.match(css, /\.class-summary-card/);
  assert.match(css, /\.status-cell-wrap/);
});

test('formatCompactScore formats score as a clean number without repeating max score', () => {
  assert.equal(formatCompactScore({ earned: 19.5, maximum: 25, status: 'final' }), '19.5');
  assert.equal(formatCompactScore({ earned: 14, maximum: 15, status: 'final' }), '14');
  assert.equal(formatCompactScore({ earned: 87.7, maximum: 100, status: 'final' }), '87.7');
  assert.equal(formatCompactScore({ earned: 50, maximum: 100, status: 'provisional' }), '50 (Tạm tính)');
  assert.equal(formatCompactScore({ status: 'pending' }), 'Chờ chấm');
  assert.equal(formatCompactScore(null), '—');
});

test('formatSubmissionTimestamp formats valid timestamps into separate time and date components', () => {
  const formatted = formatSubmissionTimestamp('2026-10-12T14:11:00.000Z');
  assert.ok(formatted);
  assert.match(formatted.time, /^\d{2}:\d{2}$/);
  assert.match(formatted.date, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.equal(formatSubmissionTimestamp(null), null);
  assert.equal(formatSubmissionTimestamp('invalid-date'), null);
});

test('teacher dashboard styles.css provides .score-total, .score-skill, and .time-stamp-wrap styles', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.score-total/);
  assert.match(css, /\.score-total\.tier-yellow/);
  assert.match(css, /\.score-total\.tier-red/);
  assert.match(css, /\.score-total\.tier-gray/);
  assert.match(css, /\.score-skill/);
  assert.match(css, /\.time-stamp-wrap/);
  assert.match(css, /\.time-part/);
  assert.match(css, /\.date-part/);
});

test('teacher dashboard styles.css provides .th-score, .th-score-wrap, and table container fit styles', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.th-score/);
  assert.match(css, /\.th-score-wrap/);
  assert.match(css, /\.th-score-label/);
  assert.match(css, /\.th-score-max/);
  assert.match(css, /\.results-scroll/);
});

test('resetDashboardState clears all filter, class, and assignment fields', () => {
  const state = {
    classId: '341',
    assignmentId: '12',
    attemptId: '99',
    q: 'student',
    status: 'complete',
    minScore: '50',
    maxScore: '90',
    skill: 'listening',
    sortBy: 'score',
    sortDir: 'asc',
    page: 3
  };
  resetDashboardState(state);
  assert.equal(state.classId, '');
  assert.equal(state.assignmentId, '');
  assert.equal(state.attemptId, '');
  assert.equal(state.q, '');
  assert.equal(state.status, '');
  assert.equal(state.minScore, '');
  assert.equal(state.maxScore, '');
  assert.equal(state.skill, '');
  assert.equal(state.sortBy, '');
  assert.equal(state.sortDir, '');
  assert.equal(state.page, 1);
  const cleanUrl = assignmentUrl('http://example.com/teacher?classId=341&assignmentId=12&attemptId=99', state);
  assert.equal(cleanUrl.search, '');
});

test('teacher dashboard index.html and styles.css provide secure password input and hide fixture/debug elements', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');

  // Phone field is password type with current-password autocomplete
  assert.match(html, /<input[^>]*id="login-phone"[^>]*type="password"/);
  assert.match(html, /<input[^>]*id="login-phone"[^>]*autocomplete="current-password"/);

  // Password toggle button exists
  assert.match(html, /id="toggle-password-btn"/);
  assert.match(html, /class="[^"]*password-toggle-btn[^"]*"/);

  // API base is hidden input
  assert.match(html, /<input[^>]*id="login-api-base"[^>]*type="hidden"/);

  // Toggle fixture button and identity form have hidden attribute
  assert.match(html, /<button[^>]*id="toggle-fixture-btn"[^>]*hidden/);
  assert.match(html, /<form[^>]*id="identity-form"[^>]*hidden/);

  const css = await readDashboardCss();

  // Crucial [hidden] rule with display: none !important
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);

  // Password wrapper and toggle button styles
  assert.match(css, /\.password-input-wrap/);
  assert.match(css, /\.password-toggle-btn/);
});

test('formatClassOptionLabel normalizes class and course labels without redundant Khối ClassName', () => {
  // When courseCode is class name (e.g. IC2283), do not say "Khối IC2283"
  assert.equal(
    formatClassOptionLabel({ name: 'IC2283', courseCode: 'IC2283', assignmentCount: 6 }),
    'Lớp IC2283 · 6 bài'
  );

  // When courseCode is numeric course (e.g. 34), format as Lớp Name · Khối 34 · X bài
  assert.equal(
    formatClassOptionLabel({ name: 'IC2283', courseCode: '34', assignmentCount: 6 }),
    'Lớp IC2283 · Khối 34 · 6 bài'
  );

  assert.equal(
    formatClassOptionLabel({ name: 'C03-A', courseCode: '03', assignmentCount: 4 }),
    'Lớp C03-A · Khối 03 · 4 bài'
  );
});

test('extractPhase detects phase from numeric phase or assignment title', () => {
  assert.equal(extractPhase(1, 'IZONE · Khối 34 (Phase 1) · Test 1 · IC2283'), 'Phase 1');
  assert.equal(extractPhase(2, 'IZONE · Khối 34 (Phase 2) · Test 2 · IC2283'), 'Phase 2');

  // When phase is null/undefined in DB, extract from title
  assert.equal(extractPhase(null, 'IZONE · Khối 34 (Phase 1) · Test 3 · IC2283'), 'Phase 1');
  assert.equal(extractPhase(undefined, 'IZONE · Khối 34 (Phase 2) · Test 1 · IC2283'), 'Phase 2');

  // When test has no phase (e.g. Khối 03), return null
  assert.equal(extractPhase(null, 'IZONE · Khối 03 · Test 1'), null);
});

test('formatAssignmentMeta creates clean Lớp, Khối, and Phase badges without Khối ClassName', () => {
  const meta1 = formatAssignmentMeta({
    className: 'IC2283',
    courseCode: 'IC2283',
    phase: null,
    title: 'IZONE · Khối 34 (Phase 1) · Test 3 · IC2283'
  });

  assert.equal(meta1.classLabel, 'Lớp IC2283');
  assert.equal(meta1.courseLabel, 'Khối 34');
  assert.equal(meta1.phaseLabel, 'Phase 1');

  const meta2 = formatAssignmentMeta({
    className: 'C03-A',
    courseCode: '03',
    phase: null,
    title: 'IZONE · Khối 03 · Test 1 · C03-A'
  });

  assert.equal(meta2.classLabel, 'Lớp C03-A');
  assert.equal(meta2.courseLabel, 'Khối 03');
  assert.equal(meta2.phaseLabel, null);
});

test('teacher dashboard index.html provides #assignment-select and #selected-assignment-card', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');

  assert.match(html, /<select[^>]*id="assignment-select"/);
  assert.match(html, /id="selected-assignment-card"/);
});

test('teacher dashboard styles.css provides .control-toolbar, .selected-assignment-card, and compact assignment chips styles', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.control-toolbar/);
  assert.match(css, /\.selected-assignment-card/);
  assert.match(css, /\.assignment-chip/);
});

test('filterClasses filters classes by course, scope, status, and search query', () => {
  const sampleClasses = [
    { classId: '101', name: 'IC2182', courseCode: '45', status: 'on_going', isTeaching: false },
    { classId: '102', name: 'IC2185', courseCode: '45', status: 'pending', isTeaching: false },
    { classId: '103', name: 'IC2283', courseCode: '34', status: 'on_going', isTeaching: false },
    { classId: '104', name: 'IC2251', courseCode: '03', status: 'on_going', isTeaching: true },
    { classId: '105', name: 'IC1000', courseCode: '34', status: 'pending', isTeaching: true },
    { classId: '106', name: 'IC999', courseCode: '34', status: 'completed', isTeaching: true }
  ];

  // 1. Course filter
  const c45 = filterClasses(sampleClasses, { course: '45' });
  assert.equal(c45.length, 2);
  assert.deepEqual(c45.map(c => c.classId), ['101', '102']);

  // 2. Lead scope: my_classes (lớp đã kết thúc 106 vẫn hiện, xếp cuối)
  const myClasses = filterClasses(sampleClasses, { userRole: 'lead', scope: 'my_classes' });
  assert.deepEqual(myClasses.map(c => c.classId), ['104', '105', '106']);

  // 2b. Lead scope with userClassIds fallback when isTeaching property is missing
  const classesWithoutIsTeaching = [
    { classId: '101', name: 'IC2182', courseCode: '45', status: 'on_going' },
    { classId: '103', name: 'IC2283', courseCode: '34', status: 'on_going' },
    { classId: '104', name: 'IC2251', courseCode: '03', status: 'on_going' }
  ];
  const myClassesByIds = filterClasses(classesWithoutIsTeaching, {
    userRole: 'lead',
    scope: 'my_classes',
    userClassIds: ['103', '104']
  });
  assert.equal(myClassesByIds.length, 2);
  assert.deepEqual(myClassesByIds.map(c => c.classId), ['103', '104']);

  // 2c. Lead scope when lead teaches 0 classes (supervised only)
  const allSupervisedClasses = [
    { classId: '201', name: 'IC34_1', courseCode: '34', status: 'on_going', isTeaching: false },
    { classId: '202', name: 'IC34_2', courseCode: '34', status: 'on_going', isTeaching: false }
  ];
  const zeroTaught = filterClasses(allSupervisedClasses, {
    userRole: 'lead',
    scope: 'my_classes',
    userClassIds: []
  });
  assert.equal(zeroTaught.length, 0);
  assert.equal(formatClassFilterCountLabel({ count: zeroTaught.length, userRole: 'lead', scope: 'my_classes' }), '0 lớp bạn đang dạy');
  const allCourseClasses = filterClasses(allSupervisedClasses, {
    userRole: 'lead',
    scope: 'all'
  });
  assert.equal(allCourseClasses.length, 2);

  // 3. Status filter
  const ongoing = filterClasses(sampleClasses, { classStatus: 'on_going' });
  assert.equal(ongoing.length, 3);
  assert.deepEqual(ongoing.map(c => c.classId), ['101', '103', '104']);

  // 4. Search query by name or classId
  const searchName = filterClasses(sampleClasses, { q: '2283' });
  assert.equal(searchName.length, 1);
  assert.equal(searchName[0].classId, '103');

  // 5. Combined filters
  const combined = filterClasses(sampleClasses, { course: '45', classStatus: 'on_going' });
  assert.equal(combined.length, 1);
  assert.equal(combined[0].classId, '101');
});

test('filterClasses giữ lớp đã kết thúc (backend chỉ trả lớp còn bài) và xếp sau lớp đang hoạt động', () => {
  const classes = [
    { classId: '1', name: 'IC2283', courseCode: '34', status: 'completed' },
    { classId: '2', name: 'IC2293', courseCode: '34', status: 'on_going' },
    { classId: '3', name: 'IC2381', courseCode: '45', status: 'cancelled' },
    { classId: '4', name: 'IC2400', courseCode: '34', status: 'pending' }
  ];
  assert.deepEqual(filterClasses(classes).map(c => c.classId), ['2', '4', '1', '3']);
  assert.deepEqual(filterClasses(classes, { classStatus: 'ended' }).map(c => c.classId), ['1', '3']);
  assert.deepEqual(filterClasses(classes, { q: '2283' }).map(c => c.classId), ['1']);
  assert.equal(formatClassFilterCountLabel({ count: 2, classStatus: 'ended' }), '2 lớp đã kết thúc');
});

test('formatClassOptionLabel gắn nhãn Đã kết thúc cho lớp completed/cancelled', () => {
  assert.equal(formatClassOptionLabel({ name: 'IC2283', courseCode: '34', assignmentCount: 8, status: 'completed' }), 'Lớp IC2283 · Khối 34 · 8 bài · Đã kết thúc');
  assert.equal(formatClassOptionLabel({ name: 'IC2381', courseCode: '45', assignmentCount: 6, status: 'cancelled' }), 'Lớp IC2381 · Khối 45 · 6 bài · Đã kết thúc');
  assert.equal(formatClassOptionLabel({ name: 'IC2293', courseCode: '34', assignmentCount: 7, status: 'on_going' }), 'Lớp IC2293 · Khối 34 · 7 bài');
});

test('formatClassFilterCountLabel formats count label with scope and status', () => {
  assert.equal(formatClassFilterCountLabel({ count: 51, course: '45' }), '51 lớp Khối 45');
  assert.equal(formatClassFilterCountLabel({ count: 29, course: '34', classStatus: 'on_going' }), '29 lớp Khối 34 đang học');
  assert.equal(formatClassFilterCountLabel({ count: 2, userRole: 'lead', scope: 'my_classes' }), '2 lớp bạn đang dạy');
  assert.equal(formatClassFilterCountLabel({ count: 122 }), '122 lớp');
});

test('dashboard URL preserves smart class filtering state (course, scope, classStatus, classQ)', () => {
  const url = assignmentUrl('https://example.test/term-tests/teacher-dashboard/', {
    classId: '101',
    course: '45',
    scope: 'my_classes',
    classStatus: 'on_going',
    classQ: 'IC218'
  });

  assert.equal(url.searchParams.get('course'), '45');
  assert.equal(url.searchParams.get('scope'), 'my_classes');
  assert.equal(url.searchParams.get('classStatus'), 'on_going');
  assert.equal(url.searchParams.get('classQ'), 'IC218');

  const state = readDashboardState(url);
  assert.equal(state.course, '45');
  assert.equal(state.scope, 'my_classes');
  assert.equal(state.classStatus, 'on_going');
  assert.equal(state.classQ, 'IC218');
});

test('teacher dashboard index.html provides smart class filtering controls', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');

  assert.match(html, /id="class-filter-toolbar"/);
  assert.match(html, /id="admin-course-filters"/);
  assert.match(html, /id="lead-scope-filters"/);
  assert.match(html, /id="class-search-input"/);
  assert.match(html, /id="class-status-filter"/);
  assert.match(html, /<option value="ended">Đã kết thúc<\/option>/);
  assert.match(html, /id="class-count-badge"/);
});

test('teacher dashboard styles.css provides .class-filter-toolbar and filter pill styles', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.class-filter-toolbar/);
  assert.match(css, /\.filter-pill/);
  assert.match(css, /\.class-count-badge/);
});

test('teacher dashboard index.html provides global sticky top navbar and stitch navigation elements', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');

  assert.match(html, /class="global-navbar"/);
  assert.match(html, /class="navbar-brand"/);
  assert.match(html, /class="navbar-menu"/);
  assert.match(html, /Teacher Dashboard/);
  assert.match(html, /Quản lý bài thi/);
  assert.match(html, /Chấm điểm (&amp;|&) Đánh giá/);
  assert.match(html, /id="teacher-profile"/);
});

test('teacher dashboard styles.css provides .global-navbar sticky and responsive styling', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.global-navbar/);
  assert.match(css, /position:\s*sticky/);
  assert.match(css, /\.navbar-menu/);
  assert.match(css, /\.navbar-brand/);
});

test('teacher dashboard index.html provides .split-dashboard-grid with selector and showcase panels', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');

  assert.match(html, /class="[^"]*split-dashboard-grid[^"]*"/);
  assert.match(html, /class="[^"]*selector-panel[^"]*"/);
  assert.match(html, /class="[^"]*showcase-panel[^"]*"/);
  assert.match(html, /id="selected-assignment-card"/);
  assert.match(html, /id="class-select"/);
  assert.match(html, /id="assignment-select"/);
  assert.match(html, /id="showcase-progress-wrap"/);
});

test('teacher dashboard styles.css provides .split-dashboard-grid layout rules and responsive fallback', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.split-dashboard-grid/);
  assert.match(css, /grid-template-columns/);
  assert.match(css, /\.selector-panel/);
  assert.match(css, /\.showcase-panel/);
  assert.match(css, /\.showcase-progress-wrap/);
});

test('teacher dashboard index.html provides sliding attempt-detail drawer and backdrop elements', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');

  assert.match(html, /id="drawer-backdrop"/);
  assert.match(html, /class="[^"]*sliding-drawer[^"]*"/);
  assert.match(html, /id="close-attempt-detail-btn"/);
  assert.match(html, /id="attempt-detail"/);
  assert.match(html, /id="save-draft-btn"/);
  assert.match(html, /id="complete-grading-btn"/);
});

test('teacher dashboard styles.css provides .sliding-drawer and .drawer-backdrop off-canvas styling', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.sliding-drawer/);
  assert.match(css, /position:\s*fixed/);
  assert.match(css, /transform:\s*translateX/);
  assert.match(css, /\.drawer-backdrop/);
  assert.match(css, /\.drawer-open/);
});

test('teacher dashboard app.js wires drawer backdrop, drawer-open class, and escape key handling', async () => {
  const fs = await import('node:fs/promises');
  const code = readDashboardSource();

  assert.match(code, /drawerBackdrop/);
  assert.match(code, /drawer-open/);
  assert.match(code, /closeAttemptDetail/);
  assert.match(code, /event\.key === ['"]Escape['"]/);
});

test('teacher dashboard styles.css provides sticky actions bar and audio waveform player styles', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.grading-actions-bar/);
  assert.match(css, /position:\s*sticky/);
  assert.match(css, /\.audio-waveform-player/);
  assert.match(css, /\.audio-waveform-bar/);
});

test('getStudentInitials extracts 2 uppercase letters from student name', async () => {
  const { getStudentInitials } = await import('../term-tests/teacher-dashboard/app.js');

  assert.equal(getStudentInitials('Đức Anh'), 'ĐA');
  assert.equal(getStudentInitials('Lê Hằng'), 'LH');
  assert.equal(getStudentInitials('Đoàn Thị Lan Anh'), 'ĐT');
  assert.equal(getStudentInitials('Đỗ Anh Thư'), 'ĐA');
  assert.equal(getStudentInitials('Hoàng'), 'HO');
  assert.equal(getStudentInitials('A'), 'A');
  assert.equal(getStudentInitials(''), 'HV');
  assert.equal(getStudentInitials(null), 'HV');
});

test('getAvatarColor returns deterministic palette with bg, text, and border', async () => {
  const { getAvatarColor } = await import('../term-tests/teacher-dashboard/app.js');

  const color1 = getAvatarColor('Đức Anh');
  const color2 = getAvatarColor('Đức Anh');
  assert.deepEqual(color1, color2);
  assert.ok(color1.bg && color1.text && color1.border);
});

test('teacher dashboard styles.css provides .student-avatar, .student-code, and pill badge styling', async () => {
  const fs = await import('node:fs/promises');
  const css = await readDashboardCss();

  assert.match(css, /\.student-cell-wrap/);
  assert.match(css, /\.student-avatar/);
  assert.match(css, /\.student-name/);
  assert.match(css, /\.student-code/);
  assert.match(css, /\.student-email/);
  assert.match(css, /\.btn-view-attempt/);
});

test('ICONS dictionary and renderSvgIcon provide minimalist monochromatic SVG line icons', async () => {
  const { ICONS, renderSvgIcon } = await import('../term-tests/teacher-dashboard/app.js');

  assert.ok(ICONS, 'ICONS dictionary should be exported');
  const requiredIcons = ['teacher', 'classes', 'book', 'search', 'link', 'copy', 'check', 'close', 'qr', 'view', 'alert', 'external', 'clipboard', 'logout'];
  for (const name of requiredIcons) {
    assert.ok(ICONS[name], `ICONS.${name} should exist`);
    assert.match(ICONS[name], /<svg[^>]*>/, `ICONS.${name} should be valid SVG`);
    assert.match(ICONS[name], /stroke="currentColor"/, `ICONS.${name} should use currentColor stroke`);
    assert.match(ICONS[name], /fill="none"/, `ICONS.${name} should have fill="none"`);
  }

  assert.equal(renderSvgIcon('nonexistent'), '');
  assert.match(renderSvgIcon('search', 'custom-class'), /class="[^"]*custom-class[^"]*"/);
});

test('teacher dashboard index.html and styles.css provide minimalist line icon styling without emojis', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  const css = await readDashboardCss();

  assert.match(css, /\.icon-inline/);
  assert.match(css, /\.search-icon/);
  assert.match(html, /<svg class="search-icon"/);
  assert.match(html, /placeholder="Tìm mã hoặc tên lớp/);

  // Assert no emoji characters exist in index.html
  const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E0}-\u{1F1FF}]/u;
  assert.equal(emojiRegex.test(html), false, 'index.html should not contain any emoji characters');
});

test('teacher dashboard index.html and styles.css provide active test focus and compact switcher elements and styles', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  const css = await readDashboardCss();

  assert.match(html, /id="assignment-chips"/);
  assert.match(html, /id="assignments"/);

  assert.match(css, /\.assignment-focus-container/);
  assert.match(css, /\.assignment-active-focus/);
  assert.match(css, /\.btn-switch-assignment/);
  assert.match(css, /\.assignment-switcher-header/);
  assert.match(css, /\.btn-close-switcher/);
  assert.match(css, /\.assignment-chips-list/);
});

test('renderAssignmentChipsView renders 1 focused card when selected, full list when switching, and invokes callbacks', async () => {
  const { renderAssignmentChipsView } = await import('../term-tests/teacher-dashboard/app.js');

  function makeMockElement(tag) {
    return {
      tagName: tag.toUpperCase(),
      children: [],
      classList: new Set(),
      dataset: {},
      attributes: {},
      listeners: {},
      className: '',
      innerHTML: '',
      replaceChildren(...nodes) { this.children = [...nodes]; },
      append(...nodes) { this.children.push(...nodes); },
      setAttribute(k, v) { this.attributes[k] = v; },
      addEventListener(evt, fn) { this.listeners[evt] = this.listeners[evt] || []; this.listeners[evt].push(fn); },
      click() { (this.listeners['click'] || []).forEach(fn => fn()); },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const results = [];
        function walk(node) {
          if (!node || !node.children) return;
          for (const c of node.children) {
            const classList = (c.className || '').trim().split(/\s+/);
            if (sel.startsWith('.') && classList.includes(sel.slice(1))) results.push(c);
            else if (sel.startsWith('#') && c.id === sel.slice(1)) results.push(c);
            else if (c.tagName === sel.toUpperCase()) results.push(c);
            walk(c);
          }
        }
        walk(this);
        return results;
      }
    };
  }

  const prevDoc = globalThis.document;
  globalThis.document = { createElement: makeMockElement };

  try {
    const container = makeMockElement('div');
    const assignmentsList = [
      { assignmentId: 'assign-1', title: 'Test 1', status: 'published', phase: 1 },
      { assignmentId: 'assign-2', title: 'Test 2', status: 'published', phase: 1 },
      { assignmentId: 'assign-3', title: 'Test 3', status: 'published', phase: 2 }
    ];

    let switchedTo = null;
    let selectedId = null;

    // 1. When assignment is selected and not switching: exactly 1 card is rendered + switch button
    renderAssignmentChipsView(container, {
      assignmentsList,
      selectedAssignmentId: 'assign-2',
      isSwitching: false,
      onToggleSwitch: (switching) => { switchedTo = switching; },
      onSelect: (id) => { selectedId = id; }
    });

    const activeChips = container.querySelectorAll('.assignment-chip');
    assert.equal(activeChips.length, 1, 'Only 1 active card should be rendered when selected');
    assert.equal(activeChips[0].dataset.assignmentId, 'assign-2');
    assert.match(activeChips[0].className, /assignment-active-focus/);

    const switchBtn = container.querySelector('#switch-assignment-btn');
    assert.ok(switchBtn, '#switch-assignment-btn should be present');
    assert.match(switchBtn.innerHTML, /Đổi bài test \(3 bài\)/);

    // Clicking switch button should trigger onToggleSwitch(true)
    switchBtn.click();
    assert.equal(switchedTo, true);

    // 2. When switching mode is active: all cards are rendered + close button
    renderAssignmentChipsView(container, {
      assignmentsList,
      selectedAssignmentId: 'assign-2',
      isSwitching: true,
      onToggleSwitch: (switching) => { switchedTo = switching; },
      onSelect: (id) => { selectedId = id; }
    });

    const expandedChips = container.querySelectorAll('.assignment-chip');
    assert.equal(expandedChips.length, 3, 'All 3 cards should be rendered when switching');

    const closeBtn = container.querySelector('#close-switcher-btn');
    assert.ok(closeBtn, '#close-switcher-btn should be present in expanded view');
    closeBtn.click();
    assert.equal(switchedTo, false);

    // Clicking another card triggers onSelect
    expandedChips[2].click();
    assert.equal(selectedId, 'assign-3');

    // 3. When no assignment is selected: all cards are rendered without switcher header
    renderAssignmentChipsView(container, {
      assignmentsList,
      selectedAssignmentId: '',
      isSwitching: false
    });
    const unselectedChips = container.querySelectorAll('.assignment-chip');
    assert.equal(unselectedChips.length, 3);
    assert.equal(container.querySelector('#switch-assignment-btn'), null);
    assert.equal(container.querySelector('#close-switcher-btn'), null);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('teacher dashboard styles.css and index.html provide wide attempt-detail drawer and compact question column layout', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  const css = await readDashboardCss();

  // Drawer width should be min(1560px, 98vw)
  assert.match(css, /width:\s*min\(1560px,\s*98vw\)/);

  // Colgroup in index.html should allocate fixed 50-60px for question number
  assert.match(html, /<col style="width:\s*55px;">/);

  // white-space nowrap on question position, score fraction, and verdict badge
  assert.match(css, /\.col-pos-cell[^}]*white-space:\s*nowrap/);
  assert.match(css, /\.verdict-badge[^}]*white-space:\s*nowrap/);
  assert.match(css, /\.table-grade-score-wrap[^}]*white-space:\s*nowrap/);
  assert.match(css, /\.q-pos-num[^}]*white-space:\s*nowrap/);
});

test('teacher dashboard provides modern exam-mode toggle switch, slider, and status pill', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  const css = await readDashboardCss();

  assert.match(html, /id="exam-mode-toggle"/);
  assert.match(html, /class="toggle-slider"/);
  assert.match(html, /id="exam-mode-status-pill"/);
  assert.match(css, /\.toggle-slider/);
  assert.match(css, /\.exam-mode-status-pill/);
});

test('teacher dashboard provides role capabilities popover and tooltip trigger', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  const css = await readDashboardCss();
  const code = readDashboardSource();

  assert.match(html, /id="role-capabilities-popover"/);
  assert.match(html, /Quản lý lớp phụ trách|Kiểm tra toàn bộ các lớp/);
  assert.match(css, /\.role-capabilities-popover/);
  assert.match(code, /roleCapabilitiesPopover/);
  assert.match(code, /getRoleCapabilities/);
  assert.match(code, /roleCapsList\.replaceChildren/);
});

test('getRoleCapabilities returns role-appropriate capabilities and scopes', () => {
  // 1. Teacher role: class-scoped management, manual grading, retake grants, but NO exam editing & publishing
  const teacherCaps = getRoleCapabilities('teacher');
  assert.equal(teacherCaps.length, 3);
  assert.equal(teacherCaps[0].title, 'Quản lý lớp phụ trách');
  assert.match(teacherCaps[0].description, /phân công giảng dạy/);
  assert.ok(!teacherCaps.some(cap => cap.title.includes('đề thi') || cap.description.includes('Test Studio')));
  assert.ok(!teacherCaps.some(cap => cap.title.includes('toàn bộ khối') || cap.description.includes('toàn bộ các lớp trong khối')));

  assert.equal(teacherCaps[1].title, 'Chấm thi & Phê duyệt điểm');
  assert.equal(teacherCaps[2].title, 'Quản trị quyền làm bài');

  // 2. Lead role: includes "Quản lý & Xuất bản đề thi", course-wide supervision with course codes
  const leadCaps34 = getRoleCapabilities('lead', ['34']);
  assert.equal(leadCaps34.length, 4);
  assert.equal(leadCaps34[0].title, 'Quản lý & Xuất bản đề thi');
  assert.match(leadCaps34[0].description, /Khối 34/);
  assert.equal(leadCaps34[1].title, 'Giám sát toàn bộ khối');
  assert.match(leadCaps34[1].description, /Khối 34/);
  assert.match(leadCaps34[1].description, /Lớp tôi dạy/);
  assert.match(leadCaps34[1].description, /Toàn bộ khối/);

  // 3. Admin role: includes full system authority
  const adminCaps = getRoleCapabilities('admin');
  assert.equal(adminCaps.length, 4);
  assert.equal(adminCaps[0].title, 'Quản lý & Xuất bản đề thi');
  assert.equal(adminCaps[1].title, 'Giám sát toàn bộ hệ thống');
  assert.match(adminCaps[1].description, /toàn hệ thống IZONE/);
});

test('teacher dashboard role-capabilities-popover houses teacher-role-badge inside popover and lists lead/admin exam editing & publication capabilities', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  const css = await readDashboardCss();
  const code = readDashboardSource();

  // Verify role badge is inside the popover, not exposed directly outside on the navbar
  assert.match(html, /<div id="role-capabilities-popover"[^>]*>[\s\S]*id="teacher-role-badge"/);
  assert.match(code, /Quản lý & Xuất bản đề thi/);
  assert.match(css, /\.popover-user-summary/);
});

test('teacher dashboard lead-scope-filters provides 1-row nowrap layout and concise labels', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  const css = await readDashboardCss();
  const code = readDashboardSource();

  assert.match(html, /Lớp tôi dạy/);
  assert.match(css, /#lead-scope-filters[^{]*\{[^}]*flex-wrap:\s*nowrap/);
  assert.match(code, /Toàn bộ khối/);
});

test('readDashboardTab parses valid hash and defaults to dashboard', () => {
  assert.equal(readDashboardTab('#grading'), 'grading');
  assert.equal(readDashboardTab('https://example.test/?classId=101#grading'), 'grading');
  assert.equal(readDashboardTab('#exams'), 'exams');
  // Liên kết cũ #reports (khung báo cáo độc lập đã gỡ) chuyển về màn Chấm điểm & Đánh giá.
  assert.equal(readDashboardTab('#reports'), 'grading');
  assert.equal(readDashboardTab('#dashboard'), 'dashboard');
  assert.equal(readDashboardTab(''), 'dashboard');
  assert.equal(readDashboardTab('#unknown'), 'dashboard');
  assert.equal(readDashboardTab(null), 'dashboard');
  assert.deepEqual(SUPPORTED_DASHBOARD_TABS, ['dashboard', 'exams', 'grading']);
});

test('switchDashboardTab updates view visibility and nav active class', () => {
  const views = {
    dashboard: { hidden: false },
    exams: { hidden: true },
    grading: { hidden: true }
  };
  const navItems = [
    { getAttribute: (attr) => attr === 'href' ? '#dashboard' : null, classList: { add: () => {}, remove: () => {}, contains: (c) => c === 'active' }, setAttribute: () => {} },
    { getAttribute: (attr) => attr === 'href' ? '#exams' : null, classList: { add: () => {}, remove: () => {}, contains: () => false }, setAttribute: () => {} },
    { getAttribute: (attr) => attr === 'href' ? '#grading' : null, classList: { add: () => {}, remove: () => {}, contains: () => false }, setAttribute: () => {} }
  ];

  let activeClassTarget = null;
  navItems.forEach(item => {
    item.classList.add = (cls) => { if (cls === 'active') activeClassTarget = item.getAttribute('href'); };
  });

  const activeTab = switchDashboardTab('grading', { views, navItems });
  assert.equal(activeTab, 'grading');
  assert.equal(views.dashboard.hidden, true);
  assert.equal(views.grading.hidden, false);
  assert.equal(activeClassTarget, '#grading');

  // Verify it handles #grading with the hash symbol directly from href or window.location.hash
  const activeTabWithHash = switchDashboardTab('#grading', { views, navItems });
  assert.equal(activeTabWithHash, 'grading');
  assert.equal(views.grading.hidden, false);
});

test('teacher dashboard index.html provides view-dashboard, view-grading containers and CTA button', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');

  assert.match(html, /id="view-dashboard"/);
  assert.match(html, /id="view-grading"/);
  assert.match(html, /id="view-exams"/);
  assert.doesNotMatch(html, /id="view-reports"/, 'khung báo cáo cũ đã gỡ, báo cáo nằm trong màn Chấm điểm');
  assert.match(html, /id="assessment-tab-distribution"/);
  assert.match(html, /id="assessment-tab-items"/);
  assert.match(html, /id="go-to-grading-btn"/);
  assert.match(html, /id="grading-empty-placeholder"/);
});
















test('export xlsx button is hidden until an assignment is selected', async () => {
  const fs = await import('node:fs/promises');
  const html = await fs.readFile(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');
  assert.match(html, /<button id="export-xlsx-btn"[^>]*hidden[^>]*>[\s\S]*?<svg[\s\S]*?Tải xlsx/);
  const button = { hidden: true };
  toggleExportXlsxButton(button, '');
  assert.equal(button.hidden, true);
  toggleExportXlsxButton(button, '11111111-1111-4111-8111-111111111111');
  assert.equal(button.hidden, false);
});

function fakeExportButton() {
  const label = { textContent: 'Tải xlsx' };
  return { disabled: false, label, querySelector: () => label };
}

test('export xlsx downloads the whole list with the Bearer token and locks the button while waiting', async () => {
  const button = fakeExportButton();
  const status = { textContent: '' };
  const calls = [];
  const saved = [];
  let respond;
  const fetchImpl = (url, options) => {
    calls.push({ url, options });
    return new Promise(resolve => { respond = resolve; });
  };
  const pending = downloadResultsXlsx({
    url: 'https://api.test/api/teacher/classes/101/assignments/a1/results/export',
    headers: { Authorization: 'Bearer tok' },
    button,
    status,
    fetchImpl,
    save: (blob, filename) => saved.push({ blob, filename })
  });
  assert.deepEqual(calls, [{
    url: 'https://api.test/api/teacher/classes/101/assignments/a1/results/export',
    options: { headers: { Authorization: 'Bearer tok' } }
  }]);
  assert.equal(button.disabled, true);
  assert.equal(button.label.textContent, 'Đang xuất…');
  respond(new Response('xlsx-bytes', {
    status: 200,
    headers: { 'Content-Disposition': 'attachment; filename="KetQua_Lop-101_Buoi3.xlsx"' }
  }));
  await pending;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].filename, 'KetQua_Lop-101_Buoi3.xlsx');
  assert.equal(await saved[0].blob.text(), 'xlsx-bytes');
  assert.equal(button.disabled, false);
  assert.equal(button.label.textContent, 'Tải xlsx');
  assert.equal(
    assignmentResultsExportPath('101', '11111111-1111-4111-8111-111111111111'),
    '/api/teacher/classes/101/assignments/11111111-1111-4111-8111-111111111111/results/export'
  );
});

test('export xlsx failure is shown in the dashboard status line and unlocks the button', async () => {
  const button = fakeExportButton();
  const status = { textContent: '' };
  const saved = [];
  await downloadResultsXlsx({
    url: 'https://api.test/x',
    headers: {},
    button,
    status,
    fetchImpl: async () => new Response(JSON.stringify({ ok: false, error: 'TEACHER_ASSIGNMENT_FORBIDDEN', message: 'Không có quyền xem bài được giao này.' }), { status: 403 }),
    save: () => saved.push(1)
  });
  assert.equal(saved.length, 0);
  assert.match(status.textContent, /Không có quyền xem bài được giao này\./);
  assert.equal(button.disabled, false);
  assert.equal(button.label.textContent, 'Tải xlsx');
});

test('export xlsx 401 ends the session like other dashboard requests', async () => {
  const button = fakeExportButton();
  const status = { textContent: '' };
  let loggedOut = 0;
  await downloadResultsXlsx({
    url: 'https://api.test/x',
    headers: {},
    button,
    status,
    fetchImpl: async () => new Response(JSON.stringify({ ok: false, message: 'Yêu cầu đăng nhập.' }), { status: 401 }),
    save: () => assert.fail('không được lưu file'),
    onUnauthorized: () => { loggedOut += 1; }
  });
  assert.equal(loggedOut, 1);
  assert.equal(button.disabled, false);
});

test('export xlsx success after a failure clears the export error from the status line', async () => {
  const button = fakeExportButton();
  const status = { textContent: '' };
  const responses = [
    new Response(JSON.stringify({ message: 'Lỗi máy chủ.' }), { status: 500 }),
    new Response('xlsx-bytes', { status: 200 })
  ];
  const run = () => downloadResultsXlsx({
    url: 'https://api.test/x', headers: {}, button, status,
    fetchImpl: async () => responses.shift(),
    save: () => {}
  });
  await run();
  assert.match(status.textContent, /Lỗi xuất xlsx/);
  await run();
  assert.equal(status.textContent, '');
});
