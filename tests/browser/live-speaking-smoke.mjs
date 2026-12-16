import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Bấm thật trên Chrome với API giả: nhập điểm Speaking chấm trực tiếp (34 Phase 2) ngay trong bảng kết quả,
// giá trị sai bị chặn ở trình duyệt, Vắng, Tab sang học viên kế tiếp không mất focus, sửa trong chi tiết bài làm,
// và Hoàn tất chấm bị backend chặn khi chưa có Speaking thì hiện đúng thông báo.
const fallback = 'C:/Users/OS/.nuget/packages/microsoft.playwright/1.63.0/.playwright/package/index.mjs';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || fallback).href);
const root = fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.SMOKE_PORT || 18341);
const server = spawn(process.execPath, ['serve.mjs', String(port), '127.0.0.1'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });

const live = { 'att-1': null, 'att-2': null };
const totalFor = attemptId => {
  const entry = live[attemptId];
  return { earned: 72 + (entry ? (entry.absent ? 0 : entry.score) : 0), maximum: 100, status: entry ? 'final' : 'provisional' };
};
const speakingFor = attemptId => {
  const entry = live[attemptId];
  return entry ? { earned: entry.absent ? 0 : entry.score, maximum: 10, status: 'final', absent: Boolean(entry.absent) } : null;
};
const student = (ref, name, attemptId) => ({
  studentRef: ref, name, status: 'complete', attemptId, published: false, submittedAt: '2026-12-10T02:00:00Z',
  total: totalFor(attemptId), skills: { listening: { earned: 18, maximum: 20, status: 'final' }, speaking: speakingFor(attemptId) }
});
const detail = () => ({
  class: { name: 'Synthetic class', courseCode: '34' },
  assignment: { title: 'Synthetic Phase 2 test' },
  student: { name: 'Synthetic A' },
  attempt: { attemptId: 'att-1', formVersion: 1, status: 'submitted', startedAt: '2026-12-10T01:00:00Z', submittedAt: '2026-12-10T02:00:00Z', publication: { published: false } },
  incidents: [], attemptHistory: [], manualGrading: { revision: 0, status: 'none' },
  skills: [{ code: 'listening', maximum: 90 }, { code: 'speaking', maximum: 10, live: true }],
  scores: { total: totalFor('att-1'), skills: { listening: { earned: 72, maximum: 90, status: 'final' }, speaking: speakingFor('att-1') } },
  liveSpeaking: { enabled: true, maximum: 10, score: live['att-1'] && !live['att-1'].absent ? live['att-1'].score : null, absent: Boolean(live['att-1']?.absent), carriedOver: false },
  items: [{ itemVersionId: 'i1', position: 1, prompt: 'Synthetic listening item', interactionType: 'single_choice', graderType: 'exact_option', primarySkill: 'listening', maxScore: 90, scoreEarned: 72, canGrade: true, verdict: 'correct', studentAnswer: 'a' }]
});

let browser;
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timeout')), 5000);
    server.once('error', error => { clearTimeout(timer); reject(error); });
    server.once('exit', code => { clearTimeout(timer); reject(new Error(`Server exited ${code}`)); });
    server.stdout.on('data', data => { if (String(data).includes(`:${port}/`)) { clearTimeout(timer); resolve(); } });
  });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
  page.setDefaultTimeout(10000);
  const errors = [];
  const writes = [];
  const reads = { results: 0, detail: 0 };
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.addInitScript(() => { sessionStorage.setItem('izone_teacher_token', 'synthetic-speaking-token'); });
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path.startsWith('/api/teacher/')) {
      const method = request.method();
      let status = 200;
      let payload = {};
      const body = request.postData() ? JSON.parse(request.postData()) : null;
      if (method !== 'GET') writes.push({ method, path, body });
      if (path.endsWith('/auth/me')) payload = { teacher: { name: 'Synthetic teacher', role: 'admin', courseCodes: ['34'] } };
      else if (path.endsWith('/classes')) payload = { classes: [{ classId: '101', name: 'Synthetic class', courseCode: '34', status: 'on_going' }] };
      else if (path.endsWith('/assignments')) payload = { assignments: [{ assignmentId: 'assign-1', classId: '101', title: 'Synthetic Phase 2 test', courseCode: '34', status: 'published' }] };
      else if (path.endsWith('/results')) {
        reads.results++;
        payload = { assignment: { assignmentId: 'assign-1', title: 'Synthetic Phase 2 test' },
          skills: [{ code: 'listening', maximum: 90 }, { code: 'speaking', maximum: 10, live: true }],
          students: [student('s1', 'Synthetic A', 'att-1'), student('s2', 'Synthetic B', 'att-2'), { studentRef: 's3', name: 'Synthetic C', status: 'not_started', attemptId: null, total: null, skills: { listening: null, speaking: null } }],
          pagination: { page: 1, totalPages: 1, totalItems: 3, pageSize: 25 } };
      }
      else if (path.endsWith('/live-speaking') && method === 'PUT') {
        const attemptId = path.split('/').at(-2);
        live[attemptId] = body.absent ? { absent: true } : (body.score === null ? null : { score: body.score });
        const entry = live[attemptId];
        payload = { ok: true, total: totalFor(attemptId), liveSpeaking: { enabled: true, maximum: 10, score: entry && !entry.absent ? entry.score : null, absent: Boolean(entry?.absent), carriedOver: false, revision: 1 } };
      }
      else if (path.endsWith('/attempts/att-1') && method === 'GET') { reads.detail++; payload = detail(); }
      else if (path.endsWith('/manual-grading/complete')) { status = 400; payload = { ok: false, error: 'LIVE_SPEAKING_MISSING', message: 'Hãy nhập điểm Speaking (hoặc chọn Vắng) trước khi Hoàn tất chấm.' }; }
      else if (path.endsWith('/portal-tests')) payload = { tests: [] };
      else { errors.push(`Unexpected API fixture path ${method} ${path}`); status = 404; }
      return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(payload) });
    }
    if (url.hostname !== '127.0.0.1' || Number(url.port) !== port) return route.abort();
    return route.continue();
  });
  const speakingWrites = () => writes.filter(write => write.path.endsWith('/live-speaking'));

  await page.clock.install();
  await page.goto(`http://127.0.0.1:${port}/term-tests/teacher-dashboard/index.html?classId=101&assignmentId=assign-1#grading`);
  await page.waitForFunction(() => document.querySelector('#status')?.textContent === 'Đã cập nhật bảng kết quả');

  // Cột Speaking (/10) đứng sau các kỹ năng; học viên chưa nộp không có ô nhập.
  const headers = await page.locator('#results-content thead th').allTextContents();
  assert.ok(headers.findIndex(text => /Speaking/.test(text)) > headers.findIndex(text => /Listening/i.test(text)), headers.join(' | '));
  assert.ok(headers.some(text => /Tổng điểm.*\/100/s.test(text)), 'tổng điểm /100');
  const inputs = page.locator('.live-speaking-input');
  assert.equal(await inputs.count(), 2, 'chỉ học viên đã nộp mới nhập được Speaking');
  const firstRow = page.locator('#results-content tbody tr').first();
  assert.equal(await firstRow.locator('.score-total').textContent(), '72');
  assert.equal(await firstRow.locator('.score-provisional').textContent(), 'Tạm tính', '"Tạm tính" nằm dòng riêng dưới tổng');
  // Bảng gọn trong màn hình laptop 1024px (Windows scaling 125–150%): không cuộn ngang.
  await page.setViewportSize({ width: 1024, height: 800 });
  const fit = await page.evaluate(() => { const sc = document.querySelector('#results-content .results-scroll'); return sc.scrollWidth - sc.clientWidth; });
  assert.ok(fit <= 1, `bảng tràn ${fit}px ở 1024px`);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Giá trị sai: không gửi lên máy chủ, ô báo lỗi.
  await inputs.nth(0).fill('7.3');
  await inputs.nth(0).press('Enter');
  await page.waitForFunction(() => document.querySelector('.live-speaking-input')?.getAttribute('aria-invalid') === 'true');
  assert.equal(speakingWrites().length, 0);
  assert.match(await page.locator('#status').textContent(), /không hợp lệ/);

  // Nhập 7,5 rồi Enter: lưu, tổng cập nhật tại chỗ, focus xuống ô Speaking của học viên kế tiếp.
  const resultsBefore = reads.results;
  await inputs.nth(0).fill('7,5');
  await inputs.nth(0).press('Enter');
  await page.waitForFunction(() => document.querySelector('#results-content tbody tr .score-total')?.textContent === '79.5' && !document.querySelector('#results-content tbody tr:first-child .score-provisional'));
  assert.deepEqual(speakingWrites()[0].body, { score: 7.5 });
  assert.match(speakingWrites()[0].path, /\/classes\/101\/assignments\/assign-1\/attempts\/att-1\/live-speaking$/);
  assert.equal(await inputs.nth(0).inputValue(), '7.5');
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelectorAll('.live-speaking-input')[1]), true, 'focus ở ô học viên kế tiếp');
  assert.equal(await firstRow.locator('.score-total').textContent(), '79.5');
  assert.equal(reads.results, resultsBefore, 'không tải lại cả bảng sau mỗi lần nhập');

  if (process.env.SMOKE_SCREENSHOT_DIR) {
    await page.locator('#results-content').screenshot({ path: `${process.env.SMOKE_SCREENSHOT_DIR}/speaking-desktop.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#results-content tbody tr').first().screenshot({ path: `${process.env.SMOKE_SCREENSHOT_DIR}/speaking-mobile.png` });
    await page.setViewportSize({ width: 1440, height: 900 });
    await inputs.nth(1).focus();
  }

  // Vắng: gõ V.
  await page.keyboard.type('v');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.live-speaking-input')[1]?.value === 'Vắng');
  assert.deepEqual(speakingWrites()[1].body, { absent: true });

  // Polling 30 giây không được vẽ lại bảng khi đang gõ dở (mất giá trị đang nhập); gõ xong thì tải lại bình thường.
  const resultsBeforePoll = reads.results;
  await inputs.nth(0).fill('9');
  await page.clock.runFor(31000);
  await page.waitForTimeout(300);
  assert.equal(reads.results, resultsBeforePoll, 'đang gõ dở thì bỏ qua lượt tải lại tự động');
  assert.equal(await inputs.nth(0).inputValue(), '9');
  await inputs.nth(0).press('Escape');
  assert.equal(await inputs.nth(0).inputValue(), '7.5', 'Esc trả lại giá trị đã lưu');
  await page.clock.runFor(31000);
  const deadline = Date.now() + 5000;
  while (reads.results === resultsBeforePoll && Date.now() < deadline) await page.waitForTimeout(50);
  assert.equal(reads.results, resultsBeforePoll + 1, 'hết gõ thì polling chạy lại');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent === 'Đã cập nhật bảng kết quả');

  // Chi tiết bài làm: thẻ Speaking sửa được, tải lại chi tiết sau khi lưu.
  await page.locator('.btn-view-attempt').first().click();
  await page.waitForFunction(() => document.querySelector('#attempt-detail')?.classList.contains('drawer-open'));
  const detailInput = page.locator('#detail-live-speaking');
  await detailInput.waitFor();
  assert.equal(await detailInput.inputValue(), '7.5');
  assert.equal(await page.locator('#detail-scores .total-card .score-val').textContent(), '79.5/100');
  const detailReads = reads.detail;
  await detailInput.fill('');
  await detailInput.press('Enter');
  await page.waitForFunction(count => document.querySelector('#detail-live-speaking')?.value === '' && document.querySelector('#detail-scores .total-card .score-val')?.textContent === '72/100 · Tạm tính', detailReads);
  assert.deepEqual(speakingWrites().at(-1).body, { score: null });
  assert.ok(reads.detail > detailReads, 'tải lại chi tiết sau khi lưu Speaking');

  // Hoàn tất chấm bị chặn vì chưa có Speaking: hiện thông báo của backend.
  await page.locator('#complete-grading-btn').click();
  await page.waitForFunction(() => /Hãy nhập điểm Speaking/.test(document.querySelector('#draft-status-msg')?.textContent || ''));

  assert.equal(errors.length, 0, errors.join('\n'));
  process.stdout.write(JSON.stringify({ status: 'passed', speakingWrites: speakingWrites().map(write => write.body), reads, errors: 0 }) + '\n');
} finally {
  if (browser) await browser.close();
  server.kill();
}
