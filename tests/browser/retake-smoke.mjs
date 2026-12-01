// Smoke Buổi thi lại: màn đầu học viên qua link chung `#retake=` và trang quản lý của QM (retake.html).
//   node tests/browser/retake-smoke.mjs   (không nằm trong `npm test`; cần Chrome và Playwright cục bộ; API giả)
// Học viên: chỉ thấy họ tên, ô email đứng sau ô chọn tên, sai email báo lỗi, đúng email mới bật Bắt đầu,
// lệnh bắt đầu đi bằng publicToken (không testToken/mã lớp), không có nút "Xem kết quả".
// QM: tạo buổi gửi đúng thân yêu cầu, thêm học viên theo chuỗi lớp → bài gốc → học viên → đề → loại, phòng thi và kết quả hiển thị.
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
        return json(route, 200, { ok: true, session: { title: 'Thi lại – Sáng T7 06/12/2026', status: 'open', mode: 'self', students: [{ entryId: ENTRY_ID, name: 'Học Viên Thi Lại' }] } });
      }
      if (path === '/retake-sessions/resolve') {
        return body.email === 'hv@example.test'
          ? json(route, 200, { ok: true, entry: { publicToken: PUBLIC_TOKEN, studentRef: STUDENT_REF, sessionStatus: 'open' } })
          : json(route, 403, { ok: false, error: 'RETAKE_IDENTITY_MISMATCH', message: 'Tên hoặc email không khớp với danh sách buổi thi lại.' });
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
    // Ô email nằm sau ô chọn tên và mang nhãn email.
    const order = await page.evaluate(() => {
      const fields = [...document.querySelectorAll('.cbt-intro-field')];
      return fields.map(f => f.querySelector('label')?.textContent?.trim());
    });
    assert.deepEqual(order.slice(0, 2), ['Họ và tên học viên', 'Email đăng ký học tại IZONE']);
    assert.equal(await page.locator('#startExamBtn').isDisabled(), true);

    await page.selectOption('#studentSelectInput', ENTRY_ID);
    await page.fill('#classCodeInput', 'sai@example.test');
    await page.click('#loadRosterBtn');
    await waitFor(async () => /không khớp/.test(await page.locator('#classCodeStatus').textContent()), 'sai email báo lỗi');
    assert.equal(await page.locator('#startExamBtn').isDisabled(), true, 'sai email không bật Bắt đầu');

    await page.fill('#classCodeInput', 'hv@example.test');
    await page.click('#loadRosterBtn');
    await waitFor(async () => !(await page.locator('#startExamBtn').isDisabled()), 'đúng email bật Bắt đầu');
    assert.match(await page.locator('#classCodeStatus').textContent(), /Đã xác minh: Học Viên Thi Lại · Lớp IC-1/);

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

  // ---------- 2. Trang Buổi thi lại của QM ----------
  {
    const calls = [];
    let sessions = [];
    let students = [];
    const session = () => ({
      sessionId: SESSION_ID, publicToken: SESSION_TOKEN, sessionDate: '2026-12-06', slotLabel: 'Sáng T7 (9h15 - 12h00)',
      title: 'Thi lại – Sáng T7 (9h15 - 12h00) 06/12/2026', mode: 'exam', exitLimit: null, closesAt: null, status: 'open', students
    });
    const page = await newPage(browser, (route, url) => {
      const method = route.request().method();
      const path = url.pathname.replace(/^.*\/api\/teacher/, '');
      let body = {};
      try { body = route.request().postDataJSON() || {}; } catch { body = {}; }
      calls.push({ method, path, body, search: url.search });
      if (path === '/retake-sessions' && method === 'GET') return json(route, 200, { ok: true, sessions });
      if (path === '/retake-sessions' && method === 'POST') {
        sessions = [{ ...session(), studentCount: 0, createdBy: 'qm@izone.test' }];
        return json(route, 201, { ok: true, session: session() });
      }
      if (path === `/retake-sessions/${SESSION_ID}` && method === 'GET') return json(route, 200, { ok: true, session: session() });
      if (path === '/classes') return json(route, 200, { ok: true, classes: [{ classId: '101', name: 'IC-1', courseCode: '34' }] });
      if (path === '/classes/101/assignments') return json(route, 200, { ok: true, assignments: [{ assignmentId: ORIGINAL_ID, title: 'Test 1 · IC-1' }] });
      if (path === '/retake-forms') return json(route, 200, { ok: true, forms: [{ formVersionId: FORM_ID, title: 'Test 1 – Đề thi lại', courseCode: '34', version: 1 }] });
      if (path === `/classes/101/assignments/${ORIGINAL_ID}/results`) return json(route, 200, { ok: true, students: [{ studentRef: STUDENT_REF, name: 'Học Viên A', status: 'not_started' }] });
      if (path === `/retake-sessions/${SESSION_ID}/students` && method === 'POST') {
        students = [{ entryId: ENTRY_ID, studentRef: STUDENT_REF, name: 'Học Viên A', retakeType: body.retakeType, classId: '101', className: 'IC-1', originalTitle: 'Test 1 · IC-1', formTitle: 'Test 1 – Đề thi lại', hasAttempt: false, hasRealEmail: true }];
        return json(route, 201, { ok: true, student: { entryId: ENTRY_ID, retakeAssignmentId: RETAKE_ID } });
      }
      if (path === `/retake-sessions/${SESSION_ID}/exam/room`) {
        return json(route, 200, { ok: true, room: { readyCount: 0, totalCount: 1, assignments: [{ ok: true, assignmentId: RETAKE_ID, status: 'waiting', className: 'IC-1', formTitle: 'Test 1 – Đề thi lại' }],
          students: [{ name: 'Học Viên A', status: 'not_entered', connectionStatus: 'disconnected', incidentCount: 0, className: 'IC-1', originalTitle: 'Test 1 · IC-1', formTitle: 'Test 1 – Đề thi lại' }] } });
      }
      if (path === `/retake-sessions/${SESSION_ID}/results`) {
        return json(route, 200, { ok: true, assignments: [{ ok: true, assignmentId: RETAKE_ID, classId: '101', className: 'IC-1', originalTitle: 'Test 1 · IC-1', formTitle: 'Test 1 – Đề thi lại',
          results: { students: [{ studentRef: STUDENT_REF, name: 'Học Viên A', retakeType: 'nang_diem', status: 'complete', attemptId: 'att-9', total: { earned: 18, maximum: 25, status: 'final' } }] } }] });
      }
      return json(route, 404, { ok: false, error: 'NOT_MOCKED', message: `${method} ${path}` });
    }, () => sessionStorage.setItem('izone_teacher_token', 'smoke-token'));

    await page.goto(`${origin}/term-tests/teacher-dashboard/retake.html`);
    await page.locator('#retake-list-view').waitFor({ state: 'visible' });
    await waitFor(async () => /Chưa có buổi thi lại/.test(await page.locator('#retake-session-rows').textContent()), 'danh sách trống');

    await page.fill('#retake-date', '2026-12-06');
    await page.selectOption('#retake-slot', 'Sáng T7 (9h15 - 12h00)');
    await page.click('#retake-create-form button[type="submit"]');
    await waitFor(() => calls.some(c => c.method === 'POST' && c.path === '/retake-sessions'), 'gửi lệnh tạo buổi');
    assert.deepEqual(calls.find(c => c.method === 'POST' && c.path === '/retake-sessions').body, { sessionDate: '2026-12-06', slotLabel: 'Sáng T7 (9h15 - 12h00)', mode: 'exam' });
    await page.locator('#retake-detail-view').waitFor({ state: 'visible' });
    await waitFor(async () => (await page.locator('#retake-title').textContent()) === 'Thi lại – Sáng T7 (9h15 - 12h00) 06/12/2026', 'tiêu đề buổi');
    const link = await page.locator('#retake-student-link').inputValue();
    assert.equal(link, `${origin}/term-tests/webtest-34-demo/index.html#retake=${SESSION_TOKEN}`);

    await waitFor(async () => (await page.locator('#retake-add-class option').count()) > 1, 'tải lớp');
    await page.selectOption('#retake-add-class', '101');
    await waitFor(async () => !(await page.locator('#retake-add-original').isDisabled()), 'tải bài gốc');
    assert.equal(calls.find(c => c.path === '/retake-forms').search, '?courseCode=34', 'chỉ lấy đề thi lại cùng khối');
    await page.selectOption('#retake-add-original', ORIGINAL_ID);
    await waitFor(async () => !(await page.locator('#retake-add-student').isDisabled()), 'tải học viên bài gốc');
    await page.selectOption('#retake-add-student', STUDENT_REF);
    await page.selectOption('#retake-add-form-version', FORM_ID);
    await page.check('input[name="retake-type"][value="nang_diem"]');
    await page.click('#retake-add-form button[type="submit"]');
    await waitFor(async () => /Học Viên A/.test(await page.locator('#retake-student-rows').textContent()), 'học viên hiện trong buổi');
    assert.deepEqual(calls.find(c => c.method === 'POST' && c.path.endsWith('/students')).body,
      { originalAssignmentId: ORIGINAL_ID, studentRef: STUDENT_REF, formVersionId: FORM_ID, retakeType: 'nang_diem' });
    assert.match(await page.locator('#retake-student-rows').textContent(), /Thi nâng điểm/);

    await page.click('[data-retake-tab="room"]');
    await waitFor(async () => /Chưa vào/.test(await page.locator('#retake-room-body').textContent()), 'phòng thi hiện trạng thái');
    assert.equal(await page.locator('#retake-start-btn').isDisabled(), false, 'có bài đang chờ thì bật Bắt đầu cả buổi');

    await page.click('[data-retake-tab="results"]');
    await waitFor(async () => /18\/25/.test(await page.locator('#retake-results-body').textContent()), 'điểm dạng đạt/tối đa');
    assert.equal(/%/.test(await page.locator('#retake-results-body').textContent()), false, 'không hiện phần trăm');
    const gradingHref = await page.locator('#retake-results-body a', { hasText: 'Chấm chi tiết' }).getAttribute('href');
    assert.match(gradingHref, new RegExp(`index\\.html\\?classId=101&assignmentId=${RETAKE_ID}&attemptId=att-9#grading$`));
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
