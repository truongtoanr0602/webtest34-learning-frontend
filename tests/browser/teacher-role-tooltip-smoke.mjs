// Smoke Teacher Dashboard: mục menu theo quyền và tooltip ⓘ khu Chế độ thi.
//   node tests/browser/teacher-role-tooltip-smoke.mjs   (không nằm trong `npm test`; cần Chrome và Playwright cục bộ; API giả)
//   RETAKE_SCREENSHOT_DIR=<thư mục> để lưu ảnh chụp.
// Giáo viên: không thấy "Quản lý bài thi" và "Buổi thi lại"; vào thẳng #test-studio thì về Dashboard, không gọi danh mục đề.
// Admin: thấy cả hai mục. Tooltip hiện khi hover/focus, bấm để ghim, Esc và bấm ra ngoài để đóng; ghi chú tĩnh không còn nằm ngoài.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { smokeOrigin, smokeServerArgs } from './helpers/smoke-server.mjs';

process.env.PLAYWRIGHT_MODULE ||= 'C:/Users/OS/.nuget/packages/microsoft.playwright/1.63.0/.playwright/package/index.mjs';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);

const root = fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.SMOKE_PORT) || 18342;
const origin = smokeOrigin(port);
const CLASS_ID = '101';
const ASSIGNMENT_ID = '11111111-1111-4111-8111-111111111111';
const shot = async (page, name) => { if (process.env.RETAKE_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.RETAKE_SCREENSHOT_DIR}/${name}.png` }); };

async function openDashboard(browser, role, hash = '#dashboard') {
  const calls = [];
  const teacher = { name: 'Synthetic', email: 'synthetic@example.test', role, courseCodes: ['34'] };
  const assignment = {
    assignmentId: ASSIGNMENT_ID, classId: CLASS_ID, title: 'Test 1', courseCode: '34', phase: 1, opensAt: null, closesAt: null, status: 'published',
    publicToken: null, studentUrl: null, examMode: true, exitLimit: null,
    examSession: { status: 'running', startedAt: '2026-10-21T02:00:00.000Z', deadlineAt: '2026-10-21T04:30:00.000Z' }
  };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
  await context.addInitScript(() => sessionStorage.setItem('izone_teacher_token', 'smoke-token'));
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.errors = [];
  page.on('pageerror', error => page.errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === new URL(origin).origin ? route.continue() : route.abort();
    const path = url.pathname.replace(/^.*\/api\/teacher/, '');
    calls.push(path);
    const reply = body => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/auth/me') return reply({ teacher });
    if (path === '/classes') return reply({ classes: [{ classId: CLASS_ID, name: 'IC34-A', courseCode: '34', status: 'on_going', isTeaching: true, assignmentCount: 1 }] });
    if (path === `/classes/${CLASS_ID}/assignments`) return reply({ class: { classId: CLASS_ID, name: 'IC34-A', courseCode: '34' }, serverNow: '2026-10-21T03:00:00.000Z', assignments: [assignment] });
    if (path.endsWith('/results')) return reply({ assignment: { assignmentId: ASSIGNMENT_ID, classId: CLASS_ID, className: 'IC34-A', courseCode: '34', title: 'Test 1' }, skills: [], students: [], pagination: { page: 1, pageSize: 50, totalItems: 0, totalPages: 1 } });
    if (path.includes('course-test-catalog')) return reply({ catalog: [] });
    return reply({});
  });
  await page.goto(`${origin}/term-tests/teacher-dashboard/index.html?classId=${CLASS_ID}&assignmentId=${ASSIGNMENT_ID}${hash}`);
  await page.locator('#teacher-profile-name').filter({ hasText: 'Synthetic' }).waitFor();
  return { page, calls };
}

const visible = (page, selector) => page.locator(selector).isVisible();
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

  // ---------- 1. Giáo viên ----------
  {
    const { page, calls } = await openDashboard(browser, 'teacher', '#test-studio');
    await waitFor(async () => new URL(page.url()).hash === '#dashboard', 'vào thẳng #test-studio thì về Dashboard');
    assert.equal(await visible(page, '.navbar-menu a[href="#test-studio"]'), false, 'giáo viên không thấy Quản lý bài thi');
    assert.equal(await visible(page, '.navbar-menu a[href="./retake.html"]'), false, 'giáo viên không thấy Buổi thi lại');
    assert.equal(await visible(page, '#view-exams'), false);
    assert.equal(calls.some(c => c.includes('course-test-catalog')), false, 'không gọi danh mục đề');
    // Nút Back không bị kẹt: đi tới #test-studio rồi bị đưa về thì mục #test-studio đã bị thay (replace), không còn trong lịch sử.
    const before = await page.evaluate(() => history.length);
    await page.evaluate(() => { location.hash = '#test-studio'; });
    await waitFor(async () => new URL(page.url()).hash === '#dashboard', 'lần thứ hai cũng về Dashboard');
    assert.equal(await page.evaluate(() => history.length), before + 1, 'chỉ một mục mới (đã thay #test-studio bằng #dashboard)');
    await page.goBack();
    assert.equal(new URL(page.url()).hash, '#dashboard', 'Back về Dashboard trước đó, không quay lại #test-studio');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }

  // ---------- 2. Admin: menu và tooltip Chế độ thi ----------
  {
    const { page } = await openDashboard(browser, 'admin');
    assert.equal(await visible(page, '.navbar-menu a[href="#test-studio"]'), true, 'admin thấy Quản lý bài thi');
    assert.equal(await visible(page, '.navbar-menu a[href="./retake.html"]'), true, 'admin thấy Buổi thi lại');
    // Điện thoại: menu vẫn hiện (một hàng cuộn ngang), QM/Admin vào được Buổi thi lại.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const href of ['#dashboard', '#test-studio', '#grading', './retake.html']) {
      assert.equal(await visible(page, `.navbar-menu a[href="${href}"]`), true, `điện thoại: thấy mục ${href}`);
    }
    const retakeLink = page.locator('.navbar-menu a[href="./retake.html"]');
    await retakeLink.scrollIntoViewIfNeeded();
    const box = await retakeLink.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 390 + 1, 'điện thoại: cuộn tới được mục Buổi thi lại');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 391), 'điện thoại: trang không bị tràn ngang');
    await shot(page, 'mobile-navbar');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('#selected-assignment-card').waitFor({ state: 'visible' });
    await page.locator('#exam-switch-controls').waitFor({ state: 'visible' });

    // Ghi chú tĩnh không còn hiện ngoài; trạng thái động (hint) vẫn hiện.
    assert.equal(await page.locator('.exam-switch-note').count(), 0);
    assert.match(await page.locator('#exam-switch-hint').textContent(), /hạn nộp/);
    for (const id of ['tip-exam-mode', 'tip-self-proctoring', 'tip-exam-switch']) {
      assert.equal(await visible(page, `#${id}`), false, `${id} ẩn mặc định`);
      assert.equal(await page.locator(`[aria-describedby="${id}"]`).count(), 1, `${id} gắn với nút ⓘ`);
    }
    assert.match(await page.locator('#tip-exam-switch').textContent(), /Giữ nguyên link, điểm/);

    // Hover hiện, rời chuột ẩn.
    const btn = page.locator('[aria-describedby="tip-self-proctoring"]');
    await btn.hover();
    assert.equal(await visible(page, '#tip-self-proctoring'), true, 'hover hiện tooltip');
    await shot(page, 'tooltip-hover');
    await page.mouse.move(5, 880);
    await waitFor(async () => !(await visible(page, '#tip-self-proctoring')), 'rời chuột thì ẩn');

    // Focus bàn phím hiện, Esc ẩn.
    await btn.focus();
    assert.equal(await visible(page, '#tip-self-proctoring'), true, 'focus hiện tooltip');
    await page.keyboard.press('Escape');
    assert.equal(await visible(page, '#tip-self-proctoring'), false, 'Esc ẩn tooltip');
    await page.locator('#exam-mode-toggle').focus();

    // Bấm ghim mở (cho màn cảm ứng), bấm ra ngoài thì đóng; bấm ⓘ không bật/tắt công tắc.
    const checked = await page.locator('#exam-mode-toggle').isChecked();
    await page.locator('[aria-describedby="tip-exam-mode"]').click();
    await page.mouse.move(5, 880);
    assert.equal(await visible(page, '#tip-exam-mode'), true, 'bấm thì ghim mở');
    assert.equal(await page.locator('[aria-describedby="tip-exam-mode"]').getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('#exam-mode-toggle').isChecked(), checked, 'bấm ⓘ không đổi công tắc');
    await page.mouse.click(5, 880);
    assert.equal(await visible(page, '#tip-exam-mode'), false, 'bấm ra ngoài thì đóng');
    assert.equal(await page.locator('[aria-describedby="tip-exam-mode"]').getAttribute('aria-expanded'), 'false');
    await shot(page, 'exam-controls');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }

  process.stdout.write(JSON.stringify({ status: 'passed' }) + '\n');
} finally {
  if (browser) await browser.close();
  child.kill();
}
