// Smoke Buổi thi lại: màn đầu học viên qua link chung `#retake=` và trang quản lý của QM (retake.html).
//   node tests/browser/retake-smoke.mjs   (không nằm trong `npm test`; cần Chrome và Playwright cục bộ; API giả)
// Học viên: chỉ thấy họ tên, ô email đứng sau ô chọn tên, sai email báo lỗi, đúng email mới bật Bắt đầu,
// lệnh bắt đầu đi bằng publicToken (không testToken/mã lớp), không có nút "Xem kết quả".
// QM: tạo buổi qua hộp thoại, tìm và thêm học viên (gợi ý loại thi, đề tự chọn), bảng trung tâm, chặn điểm mặc định (Vượt trần), đẩy Portal theo lô, chế độ coi thi.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { smokeOrigin, smokeServerArgs } from './helpers/smoke-server.mjs';

process.env.PLAYWRIGHT_MODULE ||= 'C:/Users/OS/.nuget/packages/microsoft.playwright/1.63.0/.playwright/package/index.mjs';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);

const root = fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.SMOKE_PORT) || 18341;
const origin = smokeOrigin(port);
const SESSION_TOKEN = '12121212-1212-4212-8212-121212121212';
const SESSION_ID = '13131313-1313-4313-8313-131313131313';
const ENTRY_ID = '34343434-3434-4434-8434-343434343434';
const PUBLIC_TOKEN = '56565656-5656-4656-8656-565656565656';
const STUDENT_REF = '78787878-7878-4878-8878-787878787878';
const ORIGINAL_ID = '90909090-9090-4090-8090-909090909090';
const RETAKE_ID = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const FORM_ID = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';

const definition = {
  title: 'Đề thi lại',
  timing: { totalMinutes: 45 },
  blocks: [{ blockId: 'b1', title: 'Phần A', items: [
    { itemVersionId: 'it-1', position: 1, interactionType: 'single_choice', prompt: 'Câu 1?', points: 1, options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] }
  ] }]
};

function json(route, status, payload) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(payload) });
}

async function newPage(browser, handler, init) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.errors = [];
  page.on('pageerror', error => page.errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return handler(route, url);
    return url.origin === new URL(origin).origin ? route.continue() : route.abort();
  });
  return page;
}

const waitFor = async (predicate, message, timeout = 9000) => {
  const deadline = Date.now() + timeout;
  while (!(await predicate()) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(await predicate(), message);
};

const shot = async (page, name) => { if (process.env.RETAKE_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.RETAKE_SCREENSHOT_DIR}/${name}.png`, fullPage: true }); };

const child = spawn(process.execPath, smokeServerArgs(port), { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let browser;
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timeout')), 5000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.stdout.on('data', data => { if (String(data).includes(`:${port}/`)) { clearTimeout(timer); resolve(); } });
  });
  browser = await chromium.launch({ channel: 'chrome', headless: true });

  // ---------- 1. Học viên vào bằng link chung ----------
  {
    const calls = [];
    const page = await newPage(browser, (route, url) => {
      const path = url.pathname.replace(/^.*\/api\/learning/, '');
      let body = {};
      try { body = route.request().postDataJSON() || {}; } catch { body = {}; }
      calls.push({ path, body });
      if (path === '/retake-sessions/open') {
        return json(route, 200, { ok: true, session: { title: 'Thi lại – Sáng T7 06/12/2026', status: 'open', mode: 'self', students: [
          { entryId: ENTRY_ID, name: 'Học Viên Thi Lại', className: 'IC-1', email: 'hv@example.test' },
          { entryId: '45454545-4545-4545-8545-454545454545', name: 'Học Viên Khác', className: 'IC-2', email: null }
        ] } });
      }
      if (path === '/retake-sessions/resolve') {
        return json(route, 200, { ok: true, entry: { publicToken: PUBLIC_TOKEN, studentRef: STUDENT_REF, sessionStatus: 'open' } });
      }
      if (path === '/assignments/open') {
        return json(route, 200, { ok: true, assignment: { title: 'Đề thi lại · Thi lại · IC-1', class: { name: 'IC-1' }, definition, roster: [{ studentRef: STUDENT_REF, name: 'Học Viên Thi Lại' }] } });
      }
      if (path === '/attempts/start') {
        return json(route, 201, { ok: true, attempt: { attemptToken: 'att-1', definitionHash: 'h', draftRevision: 0, status: 'active', definition, expiresAt: new Date(Date.now() + 3_600_000).toISOString() } });
      }
      return json(route, 200, { ok: true });
    });
    await page.goto(`${origin}/term-tests/webtest-34-demo/index.html?c=34#retake=${SESSION_TOKEN}`);
    await page.waitForFunction(() => document.querySelector('#studentSelectInput')?.disabled === false);
    assert.equal(calls[0].path, '/retake-sessions/open');
    assert.deepEqual(calls[0].body, { sessionToken: SESSION_TOKEN });
    assert.equal(await page.locator('h1').first().textContent(), 'Thi lại – Sáng T7 06/12/2026');
    assert.equal(await page.locator('#viewResultBtn').isHidden(), true, 'không có nút Xem kết quả theo mã lớp');
    // Không có ô mã lớp/email; danh sách hiện "Tên - Lớp - Email".
    assert.equal(await page.locator('#classCodeInput').isHidden(), true, 'không nhập mã lớp hay email');
    const labels = await page.locator('#studentSelectInput option').allTextContents();
    assert.deepEqual(labels.slice(1), ['Học Viên Thi Lại - IC-1 - hv@example.test', 'Học Viên Khác - IC-2 - Chưa có email']);
    assert.equal(await page.locator('#startExamBtn').isDisabled(), true);

    // Chọn rồi bấm "Chọn lại" trên pop-up: không gọi máy chủ, ô chọn trở về trống.
    await page.selectOption('#studentSelectInput', ENTRY_ID);
    await page.locator('#retakeConfirmDialog').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#retakeConfirmName').textContent(), 'Học Viên Thi Lại');
    assert.equal(await page.locator('#retakeConfirmClass').textContent(), 'IC-1');
    assert.equal(await page.locator('#retakeConfirmEmail').textContent(), 'hv@example.test');
    await page.click('#retakeConfirmCancel');
    await waitFor(async () => (await page.locator('#studentSelectInput').inputValue()) === '', 'chọn lại thì bỏ lựa chọn');
    assert.equal(calls.some(c => c.path === '/retake-sessions/resolve'), false, 'chưa xác nhận thì không mở bài');
    assert.equal(await page.locator('#startExamBtn').isDisabled(), true);

    // Chọn và xác nhận: mở đúng bài thi lại, bật Bắt đầu.
    await page.selectOption('#studentSelectInput', ENTRY_ID);
    await page.click('#retakeConfirmOk');
    await waitFor(async () => !(await page.locator('#startExamBtn').isDisabled()), 'xác nhận xong bật Bắt đầu');
    assert.deepEqual(calls.find(c => c.path === '/retake-sessions/resolve').body, { sessionToken: SESSION_TOKEN, entryId: ENTRY_ID });
    assert.match(await page.locator('#studentSelectStatus').textContent(), /Đã xác nhận: Học Viên Thi Lại · Lớp IC-1/);

    await page.click('#startExamBtn');
    await waitFor(() => calls.some(c => c.path === '/attempts/start'), 'gọi lệnh bắt đầu');
    const start = calls.find(c => c.path === '/attempts/start').body;
    assert.equal(start.publicToken, PUBLIC_TOKEN);
    assert.equal(start.studentRef, STUDENT_REF);
    assert.equal(start.identityConfirmed, true);
    assert.equal('testToken' in start, false);
    assert.equal('courseCode' in start, false);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }

  // ---------- 2. Trang Buổi thi lại của QM (thiết kế v2) ----------
  {
    const calls = [];
    let sessions = [];
    let students = [];
    let linked = false;
    let synced = false;
    let sessionStatus = 'open';
    let deleted = false;
    const baseRoomStudents = [{ name: 'Học Viên A', status: 'not_entered', connectionStatus: 'disconnected', incidentCount: 1, className: 'IC-1', originalTitle: 'Test 1 · IC-1', formTitle: 'Test 1 – Đề thi lại' }];
    let roomStudents = baseRoomStudents;
    // Buổi có học viên Tự giám sát: thêm bài Tự giám sát vào phòng thi; only = buổi toàn Tự giám sát.
    let roomSelf = null;
    let sessionMode = 'exam';
    const session = () => ({
      sessionId: SESSION_ID, publicToken: SESSION_TOKEN, sessionDate: '2026-12-06', slotLabel: 'Sáng T7 (9h15 - 12h00)',
      title: 'Thi lại – Sáng T7 (9h15 - 12h00) 06/12/2026', mode: sessionMode, exitLimit: sessionMode === 'self' ? 3 : null, closesAt: null, status: sessionStatus, createdBy: 'qm@izone.test', students
    });
    // Thi nâng điểm bị chặn theo mức trần: 18/25 quy đổi 72 > trần 60 → ghi 60. Chưa gắn cột vẫn có điểm tính trước.
    const converted = () => 60;
    const page = await newPage(browser, (route, url) => {
      const method = route.request().method();
      const path = url.pathname.replace(/^.*\/api\/teacher/, '');
      let body = {};
      try { body = route.request().postDataJSON() || {}; } catch { body = {}; }
      calls.push({ method, path, body, search: url.search });
      if (path === '/retake-sessions' && method === 'GET') return json(route, 200, { ok: true, sessions });
      if (path === '/retake-sessions' && method === 'POST') {
        sessions = [{ ...session(), studentCount: 0, submittedCount: 0, syncedCount: 0 }];
        return json(route, 201, { ok: true, session: session() });
      }
      if (path === `/retake-sessions/${SESSION_ID}` && method === 'GET') return json(route, 200, { ok: true, session: session() });
      if (path === '/retake-students') return json(route, 200, { ok: true, students: [{ studentRef: STUDENT_REF, name: 'Học Viên A', classId: '101', className: 'IC-1', courseCode: '34', email: 'hva@example.test' }] });
      if (path === `/retake-sessions/${SESSION_ID}/student-options`) {
        return json(route, 200, { ok: true, options: [{ assignmentId: ORIGINAL_ID, title: 'Test 1 · IC-1', courseCode: '34', resultLabel: 'Đã có điểm chính thức', suggestedType: 'nang_diem', alreadyInSession: students.length > 0 }] });
      }
      if (path === '/retake-forms') return json(route, 200, { ok: true, forms: [{ formVersionId: FORM_ID, title: 'Test 1 – Đề thi lại', courseCode: '34', version: 1 }] });
      if (path === `/retake-sessions/${SESSION_ID}/students/import` && method === 'POST') {
        const accepted = body.choices?.['3']?.studentRef === STUDENT_REF;
        const resolved = { studentRef: STUDENT_REF, studentName: 'Học Viên A', classId: '101', className: 'IC-1', originalAssignmentId: ORIGINAL_ID, originalTitle: 'Test 1 · IC-1', testKey: '34-p1t1', formVersionId: FORM_ID, formTitle: 'Test 1 – Đề thi lại', retakeType: 'thi_bu' };
        const rowsOut = [
          { row: 2, status: 'warning', messages: [{ level: 'warning', code: 'EMAIL_MISMATCH', text: 'Gmail trong file khác email đã đăng ký: hva@example.test.' }], resolved },
          accepted
            ? { row: 3, status: 'duplicate', messages: [], resolved }
            : { row: 3, status: 'error', messages: [{ level: 'error', code: 'STUDENT_NOT_FOUND', text: 'Không có "A Học" trong lớp IC-1. Gmail này là của Học Viên A (lớp IC-1).' }], suggestion: { studentRef: STUDENT_REF, name: 'Học Viên A', classId: '101', className: 'IC-1' } }
        ];
        const summary = { total: 2, ok: 0, warning: 1, error: accepted ? 0 : 1, already: 0, duplicate: accepted ? 1 : 0, importable: 1 };
        return json(route, 200, { ok: true, rows: rowsOut, summary, dryRun: body.dryRun !== false, ...(body.dryRun === false ? { added: 1 } : {}) });
      }
      if (path === `/retake-sessions/${SESSION_ID}/students` && method === 'POST') {
        students = [{ entryId: ENTRY_ID, studentRef: STUDENT_REF, name: 'Học Viên A', retakeType: body.retakeType, classId: '101', className: 'IC-1', originalTitle: 'Test 1 · IC-1', formTitle: 'Test 1 – Đề thi lại', retakeAssignmentId: RETAKE_ID, hasAttempt: true, scoreCap: 60 }];
        return json(route, 201, { ok: true, student: { entryId: ENTRY_ID, retakeAssignmentId: RETAKE_ID } });
      }
      if (path === `/retake-sessions/${SESSION_ID}/results`) {
        return json(route, 200, { ok: true, assignments: students.length ? [{ ok: true, assignmentId: RETAKE_ID, classId: '101', className: 'IC-1', originalTitle: 'Test 1 · IC-1', formTitle: 'Test 1 – Đề thi lại', retakeType: 'nang_diem',
          results: { students: [{ studentRef: STUDENT_REF, name: 'Học Viên A', email: 'hva@example.test', status: 'complete', attemptId: 'att-9', total: { earned: 18, maximum: 25, status: 'final' } }] } }] : [] });
      }
      if (path === `/classes/101/assignments/${RETAKE_ID}/portal-sync/preview`) {
        const scored = { webtestEarned: 18, webtestMaximum: 25 };
        const row = synced
          ? { studentRef: STUDENT_REF, status: 'matched', convertedScore: converted(), portalScore: converted(), ...scored }
          : (linked ? { studentRef: STUDENT_REF, status: 'ready', convertedScore: converted(), portalScore: null, ...scored } : { studentRef: STUDENT_REF, status: 'blocked', reason: 'link_missing', portalScore: null, ...scored });
        if (!synced) Object.assign(row, { scoreCap: 60, uncappedScore: 72 });
        if (!linked) Object.assign(row, { convertedScore: converted() });
        return json(route, 200, { ok: true, preview: { mode: 'write', fingerprint: 'f'.repeat(64), rows: [row], summary: {} } });
      }
      if (path === `/classes/101/assignments/${RETAKE_ID}/portal-retake-suggestion`) {
        return json(route, 200, { ok: true, assignmentId: RETAKE_ID, retakeType: 'nang_diem', suggested: { portalClassTestId: 7, name: 'Test 1', maxScore: 100 },
          suggestionSource: { kind: 'peers', classes: 4 }, peerTests: [{ portalClassTestId: 7, name: 'Test 1', maxScore: 100, classes: 4 }],
          candidates: [{ portalClassTestId: 7, name: 'Test 1', maxScore: 100 }, { portalClassTestId: 8, name: 'Test 2', maxScore: 100 }], linkedPortalClassTestId: linked ? 7 : null });
      }
      if (path === `/classes/101/assignments/${RETAKE_ID}/portal-retake-link` && method === 'POST') { linked = true; return json(route, 201, { ok: true, portalLink: { portalClassTestId: 7 } }); }
      if (path === `/classes/101/assignments/${RETAKE_ID}/portal-sync` && method === 'POST') {
        synced = true;
        return json(route, 200, { ok: true, sync: { batchId: 'b1', rows: [], summary: { synced: 1 }, stopped: null } });
      }
      if (path === `/retake-sessions/${SESSION_ID}/exam/start` && method === 'POST') return json(route, 200, { ok: true, assignments: [{ ok: true, assignmentId: RETAKE_ID }] });
      if (path === `/retake-sessions/${SESSION_ID}/exam/self-proctoring` && method === 'POST') return json(route, 200, { ok: true, assignments: [{ ok: true, assignmentId: RETAKE_ID }] });
      if (path === `/retake-sessions/${SESSION_ID}/close` && method === 'POST') { sessionStatus = 'closed'; return json(route, 200, { ok: true, sessionId: SESSION_ID, status: 'closed' }); }
      if (path === `/retake-sessions/${SESSION_ID}` && method === 'DELETE') { deleted = true; sessions = []; return json(route, 200, { ok: true, sessionId: SESSION_ID, deleted: true, deletedAt: '2026-12-22T03:00:00.000Z' }); }
      if (path === `/retake-sessions/${SESSION_ID}/exam/room`) {
        const examAssignment = { ok: true, assignmentId: RETAKE_ID, status: 'waiting', className: 'IC-1', formTitle: 'Test 1 – Đề thi lại' };
        const assignments = roomSelf ? [...(roomSelf.only ? [] : [examAssignment]), ...roomSelf.assignments] : [examAssignment];
        return json(route, 200, { ok: true, room: { readyCount: 0, totalCount: roomSelf?.only ? 0 : 1, selfCount: roomSelf?.selfCount || 0, assignments, students: roomStudents } });
      }
      return json(route, 404, { ok: false, error: 'NOT_MOCKED', message: `${method} ${path}` });
    }, () => sessionStorage.setItem('izone_teacher_token', 'smoke-token'));

    // Danh sách buổi trống → tạo buổi qua hộp thoại.
    await page.goto(`${origin}/term-tests/teacher-dashboard/retake.html`);
    await page.locator('#retake-list-view').waitFor({ state: 'visible' });
    await page.hover('[data-status-filter="closed"]');
    assert.equal(await page.locator('[data-status-filter="closed"]').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)', 'hover chip không đỏ đậm');
    await waitFor(async () => /Chưa có buổi nào đang mở/.test(await page.locator('#retake-session-cards').textContent()), 'danh sách trống');
    assert.equal(calls.find(c => c.path === '/retake-sessions').search, '?status=open', 'mặc định lọc buổi đang mở');
    await page.click('#retake-new-btn');
    await page.locator('#retake-create-dialog').waitFor({ state: 'visible' });
    await page.fill('#retake-date', '2026-12-06');
    await page.selectOption('#retake-slot', 'Sáng T7 (9h15 - 12h00)');
    await page.click('#retake-create-form button[type="submit"]');
    await waitFor(() => calls.some(c => c.method === 'POST' && c.path === '/retake-sessions'), 'gửi lệnh tạo buổi');
    assert.deepEqual(calls.find(c => c.method === 'POST' && c.path === '/retake-sessions').body, { sessionDate: '2026-12-06', slotLabel: 'Sáng T7 (9h15 - 12h00)', mode: 'exam' });
    await page.locator('#retake-detail-view').waitFor({ state: 'visible' });
    await waitFor(async () => (await page.locator('#retake-title').textContent()) === 'Thi lại – Sáng T7 (9h15 - 12h00) 06/12/2026', 'tiêu đề buổi');
    assert.equal(await page.locator('#retake-student-link').inputValue(), `${origin}/term-tests/webtest-34-demo/index.html#retake=${SESSION_TOKEN}`);
    assert.equal(await page.locator('#retake-open-student').getAttribute('href'), `${origin}/term-tests/webtest-34-demo/index.html#retake=${SESSION_TOKEN}`);

    // Thêm học viên: tìm → chọn → bài gốc gợi ý "Thi nâng điểm" → đề tự chọn.
    await page.click('#retake-add-btn');
    await page.fill('#retake-search', 'Học');
    await page.locator('[data-hit="0"]').waitFor({ state: 'visible' });
    assert.equal(calls.find(c => c.path === '/retake-students').search, `?q=${encodeURIComponent('Học')}`);
    assert.equal(await page.locator('[data-hit="0"]').textContent(), 'Học Viên A - IC-1 - hva@example.test');
    await page.click('[data-hit="0"]');
    await waitFor(async () => !(await page.locator('#retake-add-ok').isDisabled()), 'đề tự chọn thì bật Thêm');
    await shot(page, 'add');
    assert.match(await page.locator('#retake-add-suggest').textContent(), /Gợi ý: Thi nâng điểm/);
    assert.equal(await page.locator('input[name="retake-type"][value="nang_diem"]').isChecked(), true, 'chọn sẵn loại thi gợi ý');
    assert.equal(calls.find(c => c.path === '/retake-forms').search, `?courseCode=34&originalAssignmentId=${ORIGINAL_ID}`, 'lấy đề thi lại của đúng bài gốc');
    assert.match(await page.locator('#retake-add-form-info').textContent(), /Đề thi lại: Test 1 – Đề thi lại/);
    // Thi bù làm lại đúng đề bài gốc, không dùng đề thi lại.
    await page.check('input[name="retake-type"][value="thi_bu"]');
    assert.match(await page.locator('#retake-add-form-info').textContent(), /đề gốc/);
    assert.equal(await page.locator('#retake-add-ok').isDisabled(), false);
    await page.check('input[name="retake-type"][value="nang_diem"]');
    assert.match(await page.locator('#retake-add-form-info').textContent(), /Đề thi lại: Test 1 – Đề thi lại/);
    await page.click('#retake-add-ok');
    await waitFor(async () => /Học Viên A/.test(await page.locator('#retake-rows').textContent()), 'học viên hiện trong bảng');
    assert.deepEqual(calls.find(c => c.method === 'POST' && c.path.endsWith('/students')).body,
      { originalAssignmentId: ORIGINAL_ID, studentRef: STUDENT_REF, formVersionId: FORM_ID, retakeType: 'nang_diem' });

    // Nhập từ file: đọc CSV ở trình duyệt → máy chủ giải (dry-run) → chấp nhận gợi ý → thêm.
    await page.click('#retake-import-btn');
    await page.locator('#retake-import-dialog').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#retake-import-ok').isDisabled(), true);
    await page.setInputFiles('#retake-import-file', { name: 'hoc-vien.csv', mimeType: 'text/csv',
      buffer: Buffer.from('﻿Họ tên,Gmail,Lớp,Bài test,Loại thi\nHọc Viên A,cu@gmail.com,ic 1,P1T1,\nA Học,hva@example.test,IC-1,Test 1,bù\n') });
    await waitFor(() => calls.some(c => c.path.endsWith('/students/import')), 'gửi dry-run');
    const dry = calls.find(c => c.path.endsWith('/students/import')).body;
    assert.equal(dry.dryRun, true);
    assert.deepEqual(dry.rows, [
      { row: 2, name: 'Học Viên A', email: 'cu@gmail.com', className: 'ic 1', test: 'P1T1', retakeType: '' },
      { row: 3, name: 'A Học', email: 'hva@example.test', className: 'IC-1', test: 'Test 1', retakeType: 'bù' }
    ]);
    await page.locator('[data-import-accept="3"]').waitFor({ state: 'visible' });
    const preview = await page.locator('#retake-import-table').textContent();
    assert.match(preview, /Cảnh báo/);
    assert.match(preview, /email đã đăng ký: hva@example\.test/);
    assert.equal(await page.locator('#retake-import-errors').isHidden(), false, 'có lỗi thì cho tải dòng lỗi');
    await shot(page, 'import-preview');
    await page.click('[data-import-accept="3"]');
    await waitFor(() => calls.filter(c => c.path.endsWith('/students/import')).length === 2, 'giải lại sau khi chấp nhận gợi ý');
    assert.deepEqual(calls.filter(c => c.path.endsWith('/students/import'))[1].body.choices, { 3: { studentRef: STUDENT_REF } });
    await waitFor(async () => /Trùng trong file/.test(await page.locator('#retake-import-table').textContent()), 'dòng 3 thành trùng');
    assert.equal(await page.locator('#retake-import-errors').isHidden(), true);
    assert.equal(await page.locator('#retake-import-ok').textContent(), 'Thêm 1 học viên vào buổi');
    await page.click('#retake-import-ok');
    // Hộp thoại xác nhận trong trang, nổi trên hộp thoại nhập file.
    await page.locator('#retake-confirm-dialog').waitFor({ state: 'visible' });
    assert.match(await page.locator('#retake-confirm-title').textContent(), /Thêm 1 học viên vào buổi/);
    await shot(page, 'confirm-import');
    await page.click('#retake-confirm-dialog [data-confirm-ok]');
    await waitFor(() => calls.some(c => c.path.endsWith('/students/import') && c.body.dryRun === false), 'gửi lệnh thêm');
    await waitFor(async () => /Đã thêm 1 học viên từ file/.test(await page.locator('#retake-flash').textContent()), 'báo đã thêm');
    assert.equal(await page.locator('#retake-import-ok').isDisabled(), true, 'thêm xong không bấm lại được');
    await page.click('#retake-import-dialog [data-dialog-close]');

    // Dán từ Google Sheet: không tiêu đề → đọc theo thứ tự cột, dòng đánh số từ 1; thiếu cột thì báo, không gửi.
    const importCalls = () => calls.filter(c => c.path.endsWith('/students/import')).length;
    await page.click('#retake-import-btn');
    await page.locator('#retake-import-dialog').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#retake-import-paste').inputValue(), '', 'mở lại thì ô dán trống');
    const before = importCalls();
    await page.fill('#retake-import-paste', 'Học Viên A\thva@example.test\tIC-1');
    await page.click('#retake-import-paste-btn');
    await waitFor(async () => /Dòng 1 thiếu cột: Bài test/.test(await page.locator('#retake-import-error').textContent()), 'báo thiếu cột');
    assert.equal(importCalls(), before, 'dữ liệu dán sai thì không gửi máy chủ');
    await page.fill('#retake-import-paste', 'Học Viên A\thva@example.test\tIC-1\tTest 1\tnâng điểm\nA Học\thva@example.test\tIC-1\tTest 1\t');
    await page.click('#retake-import-paste-btn');
    await waitFor(() => importCalls() === before + 1, 'gửi dry-run từ dữ liệu dán');
    assert.deepEqual(calls.filter(c => c.path.endsWith('/students/import')).at(-1).body.rows, [
      { row: 1, name: 'Học Viên A', email: 'hva@example.test', className: 'IC-1', test: 'Test 1', retakeType: 'nâng điểm' },
      { row: 2, name: 'A Học', email: 'hva@example.test', className: 'IC-1', test: 'Test 1', retakeType: '' }
    ]);
    await waitFor(async () => !(await page.locator('#retake-import-table').isHidden()), 'hiện bảng xem trước');
    assert.equal(await page.locator('#retake-import-error').isHidden(), true);
    await shot(page, 'import-paste');
    // Bôi đen thẳng tab Form_Responses từ cột C đến cột K: lấy C, E, G, J, K.
    await page.fill('#retake-import-paste', 'Học Viên A\t0900000000\tIC 1\tSơ sinh 0 - 3.0\tTest 1 phase 1\tSáng thứ 7 (9h15 - 12h00)\t06/12/2026\thva@example.test\tThi nâng điểm');
    await page.click('#retake-import-paste-btn');
    await waitFor(() => importCalls() === before + 2, 'gửi dry-run từ vùng copy của sheet');
    assert.deepEqual(calls.filter(c => c.path.endsWith('/students/import')).at(-1).body.rows, [
      { row: 1, name: 'Học Viên A', email: 'hva@example.test', className: 'IC 1', test: 'Test 1 phase 1', retakeType: 'Thi nâng điểm' }
    ]);
    await page.click('#retake-import-dialog [data-dialog-close]');

    // Bảng: điểm dạng đạt/tối đa, trạng thái Đã chấm, chưa gắn cột vẫn chọn được để đẩy; vượt trần thì nhắc.
    await waitFor(async () => /chặn trần 60 \(từ 72\)/.test(await page.locator('#retake-rows').textContent()), 'điểm đẩy lên Portal từ bản xem trước');
    const table = await page.locator('#retake-rows').textContent();
    assert.match(table, /18\/25/);
    assert.match(table, /Đã chấm/);
    assert.match(table, /Vượt trần/);
    assert.equal(/%/.test(table), false, 'không hiện phần trăm');
    assert.match(await page.locator('#retake-stats').textContent(), /1Chờ đẩy Portal/);
    await page.click('[data-filter="error"]');
    await waitFor(async () => /Không có học viên ở trạng thái này/.test(await page.locator('#retake-rows').textContent()), 'lọc theo thanh tiến độ');
    await page.click('[data-filter="error"]');
    await waitFor(async () => /Học Viên A/.test(await page.locator('#retake-rows').textContent()), 'bỏ lọc');

    await shot(page, 'detail');
    // Thi nâng điểm: không còn công tắc; điểm đẩy lên Portal lấy từ máy chủ (60, chặn trần từ 72) kèm nhãn Vượt trần.
    assert.match(await page.locator('thead', { has: page.locator('#retake-select-all') }).textContent(), /Điểm đẩy lên Portal/);
    await waitFor(async () => /60chặn trần 60 \(từ 72\)/.test(await page.locator('#retake-rows').textContent()), 'điểm sau chặn');
    assert.match(await page.locator('#retake-rows').textContent(), /Vượt trần/);
    assert.equal(await page.locator('[data-cap]').count(), 0, 'không còn nút bật/tắt chặn điểm');
    assert.equal(calls.some(c => c.path.endsWith('/score-cap')), false);

    // Menu ⋯: chấm chi tiết mở Teacher Dashboard; đã vào thi thì không đổi loại / xoá được.
    await page.click('[data-menu]');
    const gradingHref = await page.locator('.retake-menu.open a', { hasText: 'Chấm chi tiết' }).getAttribute('href');
    assert.match(gradingHref, new RegExp(`index\\.html\\?classId=101&assignmentId=${RETAKE_ID}&attemptId=att-9#grading$`));
    assert.equal(await page.locator('.retake-menu.open [data-remove]').isDisabled(), true);
    await page.click('#retake-title');

    // Đẩy Portal: gắn cột gợi ý → xem trước mới → đồng bộ đúng học viên đã chọn.
    await page.check(`[data-select="${ENTRY_ID}"]`);
    await page.click('#retake-push-btn');
    await page.locator('#retake-push-dialog').waitFor({ state: 'visible' });
    await waitFor(async () => /Test 1 \(Thi lại\)/.test(await page.locator('#retake-push-body').textContent()), 'ô đích "(Thi lại)"');
    const pushText = await page.locator('#retake-push-body').textContent();
    assert.match(pushText, /Ghi vào cột "Test 1 \(Thi lại\)" trên Portal/);
    const compact = pushText.replace(/\s+/g, '');
    assert.match(compact, /ĐiểmbàiWebtestQuyđổiĐiểmđẩylênPortalPortalhiệncó/);
    assert.match(compact, /18\/257260chặntrần60Trống/, 'điểm bài, quy đổi, điểm đẩy (chặn trần), Portal đang trống');
    assert.match(await page.locator('#retake-push-body').textContent(), /Theo 4 lớp khác đã gắn bài này\. Sẽ gắn khi xác nhận\./);
    assert.equal(await page.locator('[data-column="0"]').inputValue(), '7', 'cột gợi ý được chọn sẵn, QM đổi được');
    await page.selectOption('[data-column="0"]', '8');
    assert.match(await page.locator('[data-push-hint="0"]').textContent(), /^Sẽ gắn khi xác nhận\.$/);
    assert.match(await page.locator('#retake-push-body').textContent(), /Test 2 \(Thi lại\)/);
    await page.selectOption('[data-column="0"]', '7');
    await shot(page, 'push');
    await page.click('#retake-push-ok');
    await waitFor(async () => /Đã đồng bộ 1/.test(await page.locator('#retake-push-body').textContent()), 'kết quả đồng bộ');
    assert.deepEqual(calls.find(c => c.path.endsWith('/portal-retake-link')).body, { portalClassTestId: 7 });
    assert.deepEqual(calls.find(c => c.method === 'POST' && c.path.endsWith('/portal-sync')).body, { fingerprint: 'f'.repeat(64), studentRefs: [STUDENT_REF], confirm: true });
    await page.click('#retake-push-dialog [data-dialog-close]');
    await waitFor(async () => /Đã đẩy Portal/.test(await page.locator('#retake-rows').textContent()), 'dòng chuyển sang Đã đẩy Portal');

    // Chế độ coi thi: gộp theo lớp, có số lần rời màn hình, bật Bắt đầu cả buổi.
    // Hover thẻ tiến độ/chip không được ra nền đỏ đậm của style nút chung.
    await page.hover('[data-filter="toPush"]');
    assert.equal(await page.locator('[data-filter="toPush"]').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');

    // Tab nhỏ Coi thi trong cùng trang buổi: không tải lại bảng, đầu buổi vẫn hiện.
    assert.equal(await page.locator('#retake-tab-detail').getAttribute('aria-current'), 'page');
    await page.click('#retake-tab-proctor');
    await page.locator('#retake-panel-proctor').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#retake-panel-detail').isHidden(), true);
    assert.equal(await page.locator('#retake-title').isVisible(), true, 'đầu buổi dùng chung cho hai tab');
    assert.equal(await page.locator('#retake-tab-proctor').getAttribute('aria-current'), 'page');
    await waitFor(async () => /Lớp IC-1/.test(await page.locator('#retake-room-body').textContent()), 'phòng thi gộp theo lớp');
    assert.match(await page.locator('#retake-room-body').textContent(), /Rời 1/);
    await shot(page, 'proctor');

    // Cảnh báo coi thi: bật cảnh báo, học viên rời bài → toast + âm báo + thông báo hệ điều hành + tiêu đề tab nhấp nháy.
    await page.evaluate(() => {
      window.__notes = [];
      window.__beeps = 0;
      window.Notification = class { static permission = 'granted'; static requestPermission() { return Promise.resolve('granted'); } constructor(title, options) { window.__notes.push(options.body); } close() {} };
      const original = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () { window.__beeps += 1; return original.call(this); };
    });
    assert.equal(await page.locator('#retake-alerts-btn').textContent(), 'Bật cảnh báo');
    await page.click('#retake-alerts-btn');
    await waitFor(async () => (await page.locator('#retake-alerts-btn').textContent()) === 'Tắt cảnh báo', 'bật cảnh báo');
    assert.match(await page.locator('#retake-alerts-status').textContent(), /Đang bật: âm báo · thông báo hệ điều hành/);
    await waitFor(() => page.evaluate(() => window.__beeps >= 2), 'kêu thử khi bật');
    assert.equal(await page.evaluate(() => localStorage.getItem('izone_retake_proctor_alerts')), '1');
    const beepsBefore = await page.evaluate(() => window.__beeps);
    const leftAt = new Date(Date.now() - 65_000).toISOString();
    const incident = { incidentId: 'inc-1', type: 'left_exam', startedAt: leftAt, endedAt: null };
    const inProgress = { ...baseRoomStudents[0], assignmentId: RETAKE_ID, studentRef: STUDENT_REF, status: 'in_progress', connectionStatus: 'connected', incidentCount: 2,
      incidents: [{ incidentId: 'inc-0', type: 'left_exam', startedAt: new Date(Date.now() - 600_000).toISOString(), endedAt: new Date(Date.now() - 590_000).toISOString() }] };
    const reloadRoom = async () => { await page.click('#retake-tab-detail'); await page.click('#retake-tab-proctor'); };
    roomStudents = [inProgress];
    await reloadRoom();
    await waitFor(async () => /Rời 1 lần/.test(await page.locator('#retake-room-body').textContent()), 'mốc so sánh đầu tiên');
    assert.equal(await page.locator('.retake-toast').count(), 0, 'lịch sử có sẵn không báo');
    roomStudents = [{ ...inProgress, incidents: [...inProgress.incidents, incident], openIncidents: [incident] }];
    await reloadRoom();
    await page.locator('.retake-toast').first().waitFor({ state: 'visible' });
    assert.match(await page.locator('.retake-toast').first().textContent(), /Lớp IC-1 · Học Viên A rời bài lúc \d\d:\d\d/);
    assert.deepEqual((await page.evaluate(() => window.__notes)).length, 1, 'thông báo hệ điều hành');
    assert.ok(await page.evaluate(n => window.__beeps > n, beepsBefore), 'kêu khi học viên rời');
    assert.match(await page.locator('#retake-room-body .retake-away').textContent(), /^Đang rời · 1 phút/);
    assert.match(await page.locator('#retake-room-body .retake-away').getAttribute('title'), /^Đang rời từ \d\d:\d\d · 1 phút/);
    // Tên không bị nút rời bài bóp: tên và nút nằm ở hai tầng khác nhau của dòng.
    const [nameBox, awayBox] = await Promise.all([page.locator('#retake-room-body .is-away .retake-room-name').boundingBox(), page.locator('#retake-room-body .is-away .retake-away').boundingBox()]);
    assert.ok(awayBox.y >= nameBox.y + nameBox.height - 1, 'nút rời bài phải nằm dưới tên');
    assert.equal(await page.locator('#retake-away-filter').textContent(), 'Đang rời (1)');
    await waitFor(() => page.evaluate(() => document.title === '(1) Học viên rời bài'), 'tiêu đề tab nhấp nháy', 3000);
    await shot(page, 'proctor-away');
    await page.click('#retake-room-body .retake-away');
    await page.locator('#retake-incident-dialog').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#retake-incident-body tbody tr').count(), 2);
    assert.match(await page.locator('#retake-incident-body tbody tr').first().textContent(), /Rời bài[\s\S]*Đang rời/);
    assert.match(await page.locator('#retake-incident-body tbody tr').nth(1).textContent(), /10 giây/);
    await shot(page, 'proctor-incidents');
    await page.click('#retake-incident-close');
    // Quay lại: cập nhật toast, không kêu thêm; bấm Đã thấy thì tắt nhấp nháy.
    const beepsAway = await page.evaluate(() => window.__beeps);
    roomStudents = [{ ...inProgress, incidents: [...inProgress.incidents, { ...incident, endedAt: new Date().toISOString() }], openIncidents: [] }];
    await reloadRoom();
    await waitFor(async () => /đã quay lại lúc/.test(await page.locator('.retake-toast').first().textContent()), 'toast cập nhật khi quay lại');
    assert.equal(await page.evaluate(() => window.__beeps), beepsAway, 'quay lại không kêu');
    await page.click('.retake-toast [data-ack]');
    assert.equal(await page.locator('.retake-toast').count(), 0);
    await waitFor(() => page.evaluate(() => !/Học viên rời bài/.test(document.title)), 'dừng nhấp nháy tiêu đề', 3000);
    await page.click('#retake-away-filter');
    assert.match(await page.locator('#retake-room-body').textContent(), /Không có học viên nào đang rời bài/);
    await page.click('#retake-away-filter');
    await page.click('#retake-alerts-btn');
    assert.equal(await page.locator('#retake-alerts-btn').textContent(), 'Bật cảnh báo');
    roomStudents = baseRoomStudents;
    await reloadRoom();
    await waitFor(async () => /Rời 1 lần/.test(await page.locator('#retake-room-body').textContent()), 'trả lại phòng thi ban đầu');

    // Tự giám sát trên tab Coi thi: nhãn chế độ, giờ hoạt động, tiến độ, Rời X/N, Bị tự nộp, lịch sử gộp 2 chế độ.
    const SELF_ID = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a';
    const ago = ms => new Date(Date.now() - ms).toISOString();
    const selfLong = { assignmentId: SELF_ID, studentRef: 'self-1', mode: 'self', name: 'Nguyễn Hoàng Bảo Ngọc Phương Thảo', className: 'IC-2', status: 'in_progress',
      lastActivityAt: ago(40_000), progress: { answered: 12, total: 40 }, deadlineAt: new Date(Date.now() + 86_400_000).toISOString(), exitCount: 1, exitLimit: 3, incidentCount: 2, openIncidents: [],
      incidents: [{ incidentId: 'ex-1', type: 'left_exam', mode: 'exam', startedAt: ago(900_000), endedAt: null }, { incidentId: 'sp-1', type: 'left_exam', mode: 'self', startedAt: ago(300_000), endedAt: ago(290_000) }] };
    const selfRisk = { assignmentId: SELF_ID, studentRef: 'self-2', mode: 'self', name: 'Trần B', className: 'IC-2', status: 'in_progress', lastActivityAt: ago(10_000),
      progress: { answered: 30, total: 40 }, deadlineAt: new Date(Date.now() + 86_400_000).toISOString(), exitCount: 3, exitLimit: 3, incidentCount: 3, openIncidents: [],
      incidents: [1, 2, 3].map(n => ({ incidentId: `sr-${n}`, type: 'left_exam', mode: 'self', startedAt: ago(200_000 - n * 20_000), endedAt: ago(195_000 - n * 20_000) })) };
    roomSelf = { selfCount: 2, assignments: [{ ok: true, assignmentId: SELF_ID, mode: 'self', className: 'IC-2', formTitle: 'Test 2', exitLimit: 3 }] };
    roomStudents = [...baseRoomStudents, selfLong, selfRisk];
    await reloadRoom();
    await waitFor(async () => /Rời 1\/3 lần/.test(await page.locator('#retake-room-body').textContent()), 'dòng Tự giám sát');
    assert.equal(await page.locator('#retake-room-summary').textContent(), '0/1 sẵn sàng · 2 học viên Tự giám sát');
    assert.equal(await page.locator('#retake-start-btn').isVisible(), true, 'buổi có Thi tập trung vẫn có nút điều khiển');
    const longRow = page.locator('.retake-room-row', { hasText: 'Phương Thảo' });
    assert.match(await longRow.textContent(), /Tự giám sát[\s\S]*Hoạt động lúc \d\d:\d\d[\s\S]*Đã làm 12\/40 câu[\s\S]*hạn \d\d:\d\d \d\d\/\d\d/);
    assert.equal(await longRow.locator('.retake-room-row').count(), 0);
    assert.equal(await longRow.evaluate(el => el.classList.contains('is-away')), false, 'lần rời Thi tập trung chưa khép không làm dòng đỏ');
    const [longName, longBadge] = await Promise.all([longRow.locator('.retake-room-name').boundingBox(), longRow.locator('.retake-badge').boundingBox()]);
    assert.ok(longName.width >= 180, `tên dài phải đủ rộng (${longName.width}px)`);
    assert.ok(longName.x + longName.width <= longBadge.x + 1, 'tên không chồng lên nhãn trạng thái');
    assert.equal(await page.locator('.retake-room-row', { hasText: 'Trần B' }).locator('.retake-away').textContent(), 'Rời 3/3 lần');
    // Trần B rời thêm lần nữa → bị tự nộp: một cảnh báo nằm lại, nhãn Bị tự nộp, không còn Đang rời.
    roomStudents = [...baseRoomStudents, selfLong, { ...selfRisk, status: 'submitted', autoSubmitted: true, exitCount: 4,
      incidents: [...selfRisk.incidents, { incidentId: 'sr-4', type: 'left_exam', mode: 'self', startedAt: ago(5_000), endedAt: null }] }];
    await reloadRoom();
    await page.locator('.retake-toast[data-kind="auto_submitted"]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.retake-toast').count(), 1, 'chỉ một cảnh báo, không kèm rời bài');
    assert.match(await page.locator('.retake-toast').textContent(), /Lớp IC-2 · Trần B bị tự nộp bài vì rời màn hình quá 3 lần/);
    const riskRow = page.locator('.retake-room-row', { hasText: 'Trần B' });
    assert.equal(await riskRow.locator('.retake-badge').textContent(), 'Bị tự nộp');
    assert.equal(await riskRow.locator('.retake-away').textContent(), 'Rời 4 lần');
    assert.equal(await page.locator('#retake-away-filter').textContent(), 'Đang rời (0)');
    await shot(page, 'proctor-self');
    await longRow.locator('.retake-away').click();
    await page.locator('#retake-incident-dialog').waitFor({ state: 'visible' });
    assert.match(await page.locator('#retake-incident-body thead').textContent(), /Chế độ/);
    assert.match(await page.locator('#retake-incident-body tbody tr').nth(1).textContent(), /Thi tập trung[\s\S]*Không quay lại/);
    assert.match(await page.locator('#retake-incident-body').textContent(), /Giới hạn Tự giám sát: 3 lần/);
    await shot(page, 'proctor-self-incidents');
    await page.click('#retake-incident-close');
    await page.click('.retake-toast [data-ack]');
    // Buổi Tự giám sát thật (chế độ của buổi là self): ẩn bộ đếm sẵn sàng và 2 nút điều khiển Thi tập trung,
    // ghi chú trải hết chiều ngang. Buổi chưa có bài nào cũng theo chế độ của buổi.
    sessionMode = 'self';
    roomSelf = { ...roomSelf, only: true };
    roomStudents = [selfLong, { ...selfRisk, studentRef: 'self-3', name: 'Lê C', exitCount: 0, incidents: [], incidentCount: 0 }];
    const proctorUrl = `${origin}/term-tests/teacher-dashboard/retake.html#session=${SESSION_ID}&view=proctor`;
    await page.goto(proctorUrl);
    await page.reload();
    await waitFor(async () => (await page.locator('#retake-room-summary').textContent()) === '2 học viên Tự giám sát', 'bộ đếm buổi toàn Tự giám sát');
    assert.equal(await page.locator('#retake-start-btn').isVisible(), false);
    assert.equal(await page.locator('#retake-self-btn').isVisible(), false);
    const [note, firstGroup] = await Promise.all([page.locator('#retake-room-body > p').first().boundingBox(), page.locator('.retake-room-group').first().boundingBox()]);
    assert.ok(note.y + note.height <= firstGroup.y, 'ghi chú Tự giám sát nằm trên, trải hết chiều ngang, không chiếm ô cạnh thẻ lớp');
    await shot(page, 'proctor-self-session');
    roomSelf = { only: true, selfCount: 0, assignments: [] };
    roomStudents = [];
    await page.click('#retake-tab-detail');
    await page.click('#retake-tab-proctor');
    await waitFor(async () => /Chưa có học viên trong phòng thi/.test(await page.locator('#retake-room-body').textContent()), 'phòng thi trống');
    assert.equal(await page.locator('#retake-start-btn').isVisible(), false, 'buổi Tự giám sát chưa có bài: không hiện nút Thi tập trung');
    assert.equal(await page.locator('#retake-room-summary').textContent(), '');
    sessionMode = 'exam';
    roomSelf = null;
    roomStudents = baseRoomStudents;
    await page.reload();
    await waitFor(async () => page.locator('#retake-start-btn').isVisible(), 'trả lại nút điều khiển');

    const resultCalls = calls.filter(c => c.path.endsWith('/results')).length;
    await page.click('#retake-tab-detail');
    await page.locator('#retake-panel-detail').waitFor({ state: 'visible' });
    assert.equal(calls.filter(c => c.path.endsWith('/results')).length, resultCalls, 'đổi tab không tải lại kết quả');
    assert.equal(await page.locator('#retake-start-btn').isDisabled(), false, 'có bài đang chờ thì bật Bắt đầu cả buổi');

    // Hộp thoại xác nhận trong trang (không dùng confirm/prompt của trình duyệt).
    const nativeDialogs = [];
    page.on('dialog', dialog => { nativeDialogs.push(dialog.message()); void dialog.dismiss(); });
    const confirmBox = page.locator('#retake-confirm-dialog');
    const posts = suffix => calls.filter(c => c.method === 'POST' && c.path.endsWith(suffix));
    await page.click('#retake-tab-proctor');
    await page.locator('#retake-panel-proctor').waitFor({ state: 'visible' });

    // Bắt đầu cả buổi: Huỷ thì không gửi lệnh; xác nhận thì gửi.
    await page.click('#retake-start-btn');
    await confirmBox.waitFor({ state: 'visible' });
    assert.match(await confirmBox.locator('h2').textContent(), /Bắt đầu cả buổi/);
    await shot(page, 'confirm-start');
    await confirmBox.locator('[data-confirm-cancel]').click();
    await confirmBox.waitFor({ state: 'hidden' });
    assert.equal(posts('/exam/start').length, 0, 'Huỷ thì không bắt đầu');
    await page.click('#retake-start-btn');
    await confirmBox.locator('[data-confirm-ok]').click();
    await waitFor(() => posts('/exam/start').length === 1, 'xác nhận thì bắt đầu');
    await waitFor(async () => /Đã bắt đầu bài cho cả buổi/.test(await page.locator('#retake-flash').textContent()), 'thông báo đã bắt đầu');

    // Tự giám sát: nhập số lần rời màn hình ngay trong hộp thoại, sai thì báo lỗi tại chỗ.
    await page.click('#retake-self-btn');
    await confirmBox.waitFor({ state: 'visible' });
    const limit = confirmBox.locator('[data-confirm-input]');
    assert.equal(await limit.inputValue(), '2', 'mặc định 2 lần');
    await limit.fill('51');
    await confirmBox.locator('[data-confirm-ok]').click();
    await waitFor(async () => /0 đến 50/.test(await confirmBox.locator('[data-confirm-error]').textContent()), 'báo lỗi giới hạn');
    assert.equal(await confirmBox.isVisible(), true, 'giá trị sai thì hộp thoại vẫn mở');
    assert.equal(posts('/exam/self-proctoring').length, 0);
    await limit.fill('1');
    await shot(page, 'confirm-self');
    await confirmBox.locator('[data-confirm-ok]').click();
    await waitFor(() => posts('/exam/self-proctoring').length === 1, 'chuyển Tự giám sát');
    assert.deepEqual(posts('/exam/self-proctoring')[0].body, { exitLimit: 1 });

    // Đóng buổi: nút xác nhận kiểu nguy hiểm; Esc huỷ; xác nhận thì gửi lệnh.
    await page.click('#retake-close-btn');
    await confirmBox.waitFor({ state: 'visible' });
    assert.equal(await confirmBox.getAttribute('data-tone'), 'danger');
    assert.match(await confirmBox.textContent(), /không bắt đầu được lần làm mới/);
    assert.equal(await confirmBox.locator('[data-confirm-cancel]').evaluate(el => el === document.activeElement), true, 'thao tác nguy hiểm: con trỏ đứng ở Huỷ');
    await shot(page, 'confirm-close');
    await page.keyboard.press('Escape');
    await confirmBox.waitFor({ state: 'hidden' });
    assert.equal(posts('/close').length, 0, 'Esc thì không đóng buổi');
    await page.click('#retake-close-btn');
    await confirmBox.locator('[data-confirm-ok]').click();
    await waitFor(() => posts('/close').length === 1, 'đóng buổi');

    // Xoá buổi đã đóng: chỉ hiện khi đã đóng; hộp xác nhận nêu số bài làm; xác nhận thì gửi DELETE và về danh sách.
    await page.locator('#retake-delete-btn').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#retake-close-btn').isHidden(), true);
    await page.click('#retake-delete-btn');
    await confirmBox.waitFor({ state: 'visible' });
    assert.equal(await confirmBox.getAttribute('data-tone'), 'danger');
    assert.match(await confirmBox.textContent(), /Buổi có 1 bài làm[\s\S]*không còn xem được trên giao diện/);
    await shot(page, 'confirm-delete');
    await page.keyboard.press('Escape');
    await confirmBox.waitFor({ state: 'hidden' });
    assert.equal(deleted, false, 'Esc thì không xoá');
    await page.click('#retake-delete-btn');
    await confirmBox.locator('[data-confirm-ok]').click();
    await page.locator('#retake-list-view').waitFor({ state: 'visible' });
    assert.equal(deleted, true);
    await waitFor(async () => /Đã xoá buổi thi lại/.test(await page.locator('#retake-flash').textContent()) && await page.locator('#retake-flash').isVisible(), 'thông báo đã xoá');
    assert.deepEqual(nativeDialogs, [], 'không còn hộp thoại gốc của trình duyệt');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }

  // ---------- 4. Test Studio: khu Đề thi lại ----------
  {
    const NEW_FORM = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';
    const item = (id, exerciseId, position) => ({
      itemVersionId: id, exerciseId, position, prompt: `Prompt ${id}`, interactionType: 'single_choice',
      pedagogicalTypeCode: 'multiple_choice', graderType: 'exact_option', maxScore: 1,
      options: [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }]
    });
    const studioForm = {
      id: NEW_FORM, formVersionId: NEW_FORM, title: 'Term test 1 – Thi lại', status: 'draft', version: 1, durationMinutes: 45,
      blocks: [{ blockId: 'b1', title: 'Block one', checkpoint: 1, exercises: [{ exerciseId: 'ex1', exerciseNumber: 1, title: 'Exercise', itemIds: ['i1'] }], items: [item('i1', 'ex1', 1)] }],
      gradingKey: { items: { i1: { graderType: 'exact_option', expectedOptionId: 'A' } }, groups: {} }
    };
    const calls = [];
    const OFFSET_FORM = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';
    let forms = [
      { formVersionId: FORM_ID, title: 'Đề thi lại đang dùng', status: 'published', version: 1, usedInSession: true },
      { formVersionId: OFFSET_FORM, title: 'Đề thi lại lệch số', status: 'draft', version: 1, usedInSession: false }
    ];
    const dialogs = [];
    const page = await newPage(browser, (route, url) => {
      const method = route.request().method();
      const path = url.pathname.replace(/^.*\/api\/teacher/, '');
      let body = {};
      try { body = route.request().postDataJSON() || {}; } catch { body = {}; }
      calls.push({ method, path, body, search: url.search });
      if (path === '/auth/me') return json(route, 200, { teacher: { name: 'QM', role: 'admin', courseCodes: [] } });
      if (path === '/classes') return json(route, 200, { classes: [{ classId: '101', name: 'IC-1', courseCode: '34', status: 'on_going' }] });
      if (path === '/course-test-catalog') return json(route, 200, { catalog: [{ testKey: 'k1', formVersionId: 'official-1', title: 'Đề lộ trình', status: 'published', sessionNumber: 1, phase: 'phase_1' }] });
      if (path === '/retake-forms') return json(route, 200, { ok: true, forms });
      if (path === '/forms/draft' && method === 'POST') {
        forms = [...forms, { formVersionId: NEW_FORM, title: body.title, status: 'draft', version: 1, usedInSession: false }];
        return json(route, 200, { ok: true, formVersionId: NEW_FORM, status: 'draft' });
      }
      if (path === `/forms/${NEW_FORM}`) return json(route, 200, { formVersion: studioForm });
      if (path === '/forms/official-1') return json(route, 200, { formVersion: { ...studioForm, id: 'official-1', formVersionId: 'official-1', title: 'Đề lộ trình' } });
      // Đề thi lại còn lại sau khi xoá 3 câu đầu: câu đầu đang mang số 4.
      if (path === `/forms/${OFFSET_FORM}`) return json(route, 200, { formVersion: { ...studioForm, id: OFFSET_FORM, formVersionId: OFFSET_FORM, title: 'Đề thi lại lệch số',
        blocks: [{ ...studioForm.blocks[0], exercises: [{ exerciseId: 'ex1', exerciseNumber: 1, title: 'Exercise', itemIds: ['i1', 'i2'] }],
          items: [{ ...item('i1', 'ex1', 4) }, { ...item('i2', 'ex1', 5) }] }] } });
      if (path === '/forms/publish' && method === 'POST') return json(route, 200, { ok: true, purpose: 'retake_only', formVersionId: NEW_FORM, courseCode: '34' });
      if (method === 'PUT' && path.startsWith('/forms/draft/')) return json(route, 200, { version: 1, formVersionId: NEW_FORM });
      if (path.endsWith('/assignments')) return json(route, 200, { assignments: [] });
      return json(route, 200, {});
    }, () => sessionStorage.setItem('izone_teacher_token', 'smoke-token'));
    page.on('dialog', dialog => { dialogs.push(dialog.message()); dialog.accept(); });
    await page.goto(`${origin}/term-tests/teacher-dashboard/index.html#exams`);
    await page.locator('.retake-forms-section').waitFor({ state: 'visible' });
    assert.ok(calls.some(c => c.path === '/retake-forms' && /^\?courseCode=(03|34|45)&scope=studio$/.test(c.search)), 'tải đề thi lại của khối kèm bản nháp');
    assert.equal(await page.locator(`[data-retake-form-delete="${FORM_ID}"]`).count(), 0, 'đề đang dùng trong buổi không có nút Xóa');
    assert.equal(await page.locator('#btn-add-test').isVisible(), true, 'lộ trình vẫn hiện');

    await page.click('#btn-add-retake-form');
    assert.deepEqual(await page.locator('#retake-form-test option').allTextContents(), ['— Chọn bài test trong lộ trình —', 'Đề lộ trình']);
    await page.click('#retake-form-create button[type="submit"]');
    assert.match(await page.locator('#retake-form-error').textContent(), /chọn bài test/, 'phải chọn bài test được thay thế');
    await page.selectOption('#retake-form-test', 'k1');
    assert.equal(await page.locator('#retake-form-title').inputValue(), 'Đề lộ trình – Đề thi lại', 'tên đề gợi ý theo bài test');
    await page.fill('#retake-form-title', 'Term test 1 – Thi lại');
    await page.fill('#retake-form-duration', '45');
    await page.click('#retake-form-create button[type="submit"]');
    await waitFor(() => calls.some(c => c.method === 'POST' && c.path === '/forms/draft'), 'tạo bản nháp');
    const draftBody = calls.find(c => c.method === 'POST' && c.path === '/forms/draft').body;
    assert.equal(draftBody.purpose, 'retake');
    assert.equal(draftBody.retakeTestKey, 'k1');
    assert.equal(draftBody.title, 'Term test 1 – Thi lại');
    assert.equal(draftBody.durationMinutes, 45);
    assert.equal('sessionNumber' in draftBody, false, 'không xin số buổi trong lộ trình');

    await page.locator('#btn-publish-test').waitFor({ state: 'visible' });
    await page.click('#btn-publish-test');
    await page.locator('#smart-publishing-modal').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#radio-purpose-retake').isChecked(), true, 'mặc định phát hành làm đề thi lại');
    assert.equal(await page.locator('#radio-purpose-replace').locator('xpath=ancestor::label').isHidden(), true, 'ẩn lựa chọn thay thế lộ trình');
    assert.equal(await page.locator('#radio-purpose-add').locator('xpath=ancestor::label').isHidden(), true, 'ẩn lựa chọn bổ sung lộ trình');
    assert.equal(await page.locator('#publish-scope-section').isHidden(), true, 'không chọn phạm vi lớp');
    await page.click('#btn-step1-next');
    await waitFor(() => calls.some(c => c.method === 'POST' && c.path === '/forms/publish'), 'phát hành');
    const publishBody = calls.find(c => c.method === 'POST' && c.path === '/forms/publish').body;
    assert.equal(publishBody.purpose, 'retake_only');
    assert.equal(publishBody.formVersionId, NEW_FORM);
    assert.ok(dialogs.some(d => /đề thi lại/.test(d)), 'hỏi xác nhận trước khi phát hành');
    assert.equal(calls.some(c => c.path === '/forms/publish-preview'), false, 'không phân tích tác động lên lớp');

    // Đề thi lại có câu đầu đang là Câu 4: mở ra rồi bấm "Đánh số lại từ Câu 1".
    await page.goto(`${origin}/term-tests/teacher-dashboard/index.html?reload=2#exams`);
    await page.locator(`[data-retake-form-edit="${OFFSET_FORM}"]`).click();
    await page.locator('#btn-renumber-from-one').waitFor({ state: 'visible' });
    const numbers = () => page.locator('.builder-item-card').evaluateAll(cards => cards.map(c => (c.textContent.match(/Câu (\d+)/) || [])[1]));
    assert.deepEqual(await numbers(), ['4', '5'], 'trước khi đánh số lại: bắt đầu từ Câu 4');
    await page.click('#btn-renumber-from-one');
    await waitFor(async () => JSON.stringify(await numbers()) === JSON.stringify(['1', '2']), 'đánh số lại từ Câu 1');

    // Đề trong lộ trình: hộp công bố không có lựa chọn "Phát hành làm đề thi lại".
    await page.goto(`${origin}/term-tests/teacher-dashboard/index.html?reload=1#exams`);
    await page.locator('.btn-edit-test[data-form-version-id="official-1"]').click();
    await page.locator('#btn-publish-test').waitFor({ state: 'visible' });
    await page.click('#btn-publish-test');
    await page.locator('#smart-publishing-modal').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#radio-purpose-retake').locator('xpath=ancestor::label').isHidden(), true, 'đề lộ trình không công bố thành đề thi lại');
    assert.equal(await page.locator('#radio-purpose-replace').isChecked(), true);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }

  // ---------- 3. Chưa đăng nhập ----------
  {
    const page = await newPage(browser, route => json(route, 500, {}));
    await page.goto(`${origin}/term-tests/teacher-dashboard/retake.html`);
    await page.locator('#retake-guard').waitFor({ state: 'visible' });
    assert.match(await page.locator('#retake-guard-text').textContent(), /đăng nhập/);
    await page.context().close();
  }

  process.stdout.write(JSON.stringify({ status: 'passed' }) + '\n');
} finally {
  if (browser) await browser.close();
  child.kill();
}
