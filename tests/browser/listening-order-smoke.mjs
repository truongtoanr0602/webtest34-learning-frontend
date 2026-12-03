// Smoke bài sắp xếp thứ tự nghe trên shell học viên thật: ô "Thứ tự" ngay trên từng câu/sự kiện.
//   node tests/browser/listening-order-smoke.mjs   (không nằm trong `npm test`; cần Chrome và Playwright cục bộ; API giả)
// Kiểm: không còn khu chọn riêng bên dưới; chọn thứ tự ghi đáp án dạng {thứ tự: nhãn} lên /attempts/draft;
// chọn trùng thì sự kiện kia về "—"; dòng "Thứ tự của bạn" cập nhật; bảng câu hỏi đánh dấu đúng câu và nhảy tới đúng ô;
// bản nháp cũ khôi phục đúng; trên điện thoại ô chọn đủ rộng để chạm.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { smokeOrigin, smokeServerArgs } from './helpers/smoke-server.mjs';

process.env.PLAYWRIGHT_MODULE ||= 'C:/Users/OS/.nuget/packages/microsoft.playwright/1.63.0/.playwright/package/index.mjs';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);

const root = fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.SMOKE_PORT) || 18346;
const origin = smokeOrigin(port);
const TOKEN = '3401-order-smoke-token';
const ITEM = 'lo-1';

const definition = {
  title: 'Order Smoke',
  timing: { totalMinutes: 60 },
  blocks: [
    { blockId: 'b1', title: 'Phần A', items: [{ itemVersionId: 'it-1', position: 1, interactionType: 'short_text', prompt: 'Câu 1?', points: 1 }] },
    {
      blockId: 'b2', title: 'Listening', items: [{
        itemVersionId: ITEM, position: 11, pedagogicalTypeCode: 'listening_order', layoutType: 'timeline_sequence', points: 5,
        prompt: 'Nghe và sắp xếp thứ tự từ A đến E:',
        events: ['A', 'B', 'C', 'D', 'E'].map(label => ({ label, text: `Sự kiện ${label}` }))
      }]
    }
  ]
};

function createApi(serverDraft) {
  const api = { drafts: [] };
  api.handler = route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/learning/, '');
    let body = {};
    try { body = request.postDataJSON() || {}; } catch { body = {}; }
    let payload = {};
    if (path === '/test-access/resolve') {
      payload = { assignment: { title: definition.title, class: { name: 'Lớp Smoke' }, definition, roster: [{ studentRef: 's1', name: 'Học Viên Smoke' }] } };
    } else if (path === '/attempts/start') {
      payload = { attempt: { attemptToken: 'order-attempt', definitionHash: 'h', draftRevision: serverDraft ? 3 : 0, status: 'active',
        expiresAt: new Date(Date.now() + 3600_000).toISOString(), definition, ...(serverDraft ? { draft: serverDraft } : {}) } };
    } else if (path === '/attempts/draft') {
      api.drafts.push(body.responses || {});
      payload = { ok: true };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  };
  return api;
}

async function openExam(browser, viewport, serverDraft) {
  const api = createApi(serverDraft);
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(10000);
  page.errors = [];
  page.on('pageerror', error => page.errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname.includes('/api/learning/')) return api.handler(route);
    return url.origin === new URL(origin).origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/term-tests/webtest-34-demo/index.html?demoCourse=34&class=TEST-34#test=${TOKEN}`);
  await page.waitForFunction(() => document.querySelector('#studentSelectInput')?.disabled === false);
  await page.selectOption('#studentSelectInput', 's1');
  await page.click('#startExamBtn');
  await page.waitForSelector('.cbt-exam-shell');
  await page.evaluate(() => document.querySelectorAll('.cbt-nav-pill')[1].click());
  await page.waitForSelector('.section-page.active .cbt-listening-order-wrap');
  return { page, api };
}

const orderSelect = (page, label) => page.locator(`.cbt-event-order-select[data-event-label="${label}"]`);
const values = page => page.$$eval('.cbt-event-order-select', selects => Object.fromEntries(selects.map(s => [s.dataset.eventLabel, s.value])));
const chips = page => page.$$eval('.cbt-order-chip', list => list.map(c => c.textContent.replace(/\s+/g, ' ').trim()));
const lastDraft = async (page, api) => {
  const deadline = Date.now() + 5000;
  const before = api.drafts.length;
  while (api.drafts.length === before && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
  return api.drafts.at(-1)?.[ITEM];
};
const navButton = (page, position) => page.locator(`.btn-qnav[data-item-id="${ITEM}"][data-pos="${position}"]`).first();

const child = spawn(process.execPath, smokeServerArgs(port), { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let browser;
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timeout')), 5000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.stdout.on('data', data => { if (String(data).includes(`:${port}/`)) { clearTimeout(timer); resolve(); } });
  });
  browser = await chromium.launch({ channel: 'chrome', headless: true });

  // ---------- 1. Máy tính: chọn, chọn trùng, bỏ chọn, nhảy câu ----------
  {
    const { page, api } = await openExam(browser, { width: 1440, height: 900 });
    assert.equal(await page.locator('.cbt-timeline-slots, .cbt-sequence-select').count(), 0, 'còn khu chọn riêng bên dưới');
    assert.equal(await page.locator('.cbt-event-order-select').count(), 5);
    assert.deepEqual(await chips(page), ['Câu 11 —', 'Câu 12 —', 'Câu 13 —', 'Câu 14 —', 'Câu 15 —']);

    await orderSelect(page, 'C').selectOption('1');
    assert.deepEqual(await lastDraft(page, api), { 1: 'C', 2: '', 3: '', 4: '', 5: '' }, 'đáp án gửi lên giữ dạng {thứ tự: nhãn}');
    await orderSelect(page, 'A').selectOption('2');
    await lastDraft(page, api);
    assert.deepEqual(await chips(page), ['Câu 11 C', 'Câu 12 A', 'Câu 13 —', 'Câu 14 —', 'Câu 15 —']);
    assert.equal(await page.locator('.cbt-event-card[data-event-label="C"]').evaluate(el => el.classList.contains('is-selected-event')), true);

    // Chọn trùng: B lấy thứ 1 của C, C về "—".
    await orderSelect(page, 'B').selectOption('1');
    assert.deepEqual(await lastDraft(page, api), { 1: 'B', 2: 'A', 3: '', 4: '', 5: '' });
    assert.deepEqual(await values(page), { A: '2', B: '1', C: '', D: '', E: '' }, 'sự kiện bị chiếm thứ tự phải về "—"');
    assert.equal(await page.locator('.cbt-event-card[data-event-label="C"]').evaluate(el => el.classList.contains('is-selected-event')), false);

    // Bỏ chọn A.
    await orderSelect(page, 'A').selectOption('');
    assert.deepEqual(await lastDraft(page, api), { 1: 'B', 2: '', 3: '', 4: '', 5: '' });
    assert.deepEqual(await chips(page), ['Câu 11 B', 'Câu 12 —', 'Câu 13 —', 'Câu 14 —', 'Câu 15 —']);

    // Bảng câu hỏi: Câu 11 đã làm, Câu 12 chưa; bấm Câu 11 tới ô đang giữ thứ 1 (B), Câu 13 tới ô trống đầu tiên.
    assert.equal(await navButton(page, 11).evaluate(el => el.classList.contains('answered')), true, 'Câu 11 chưa được đánh dấu đã làm');
    assert.equal(await navButton(page, 12).evaluate(el => el.classList.contains('answered')), false, 'Câu 12 bị đánh dấu nhầm');
    await page.evaluate(() => scrollTo(0, 0));
    await navButton(page, 11).click();
    await page.waitForFunction(() => document.activeElement?.classList.contains('cbt-event-order-select'));
    assert.equal(await page.evaluate(() => document.activeElement.dataset.eventLabel), 'B', 'Câu 11 không nhảy tới sự kiện giữ thứ 1');
    await navButton(page, 13).click();
    await page.waitForFunction(() => document.activeElement?.dataset.eventLabel === 'A');
    assert.deepEqual(page.errors, []);
    await page.close();
  }

  // ---------- 2. Khôi phục bản nháp cũ (khoá chuỗi) và điện thoại ----------
  {
    const { page } = await openExam(browser, { width: 390, height: 844 }, { [ITEM]: { '1': 'D', '2': 'E', '3': '', '4': '', '5': '' } });
    assert.deepEqual(await values(page), { A: '', B: '', C: '', D: '1', E: '2' }, 'bản nháp không được khôi phục');
    assert.deepEqual(await chips(page), ['Câu 11 D', 'Câu 12 E', 'Câu 13 —', 'Câu 14 —', 'Câu 15 —']);
    const select = await orderSelect(page, 'A').boundingBox();
    assert.ok(select.height >= 44, `ô Thứ tự quá thấp để chạm: ${select.height}px`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'trang tràn ngang trên điện thoại');
    if (process.env.ORDER_SCREENSHOT_DIR) {
      await page.locator('.cbt-listening-order-wrap').screenshot({ path: `${process.env.ORDER_SCREENSHOT_DIR}/order-mobile.png` });
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  }

  process.stdout.write(JSON.stringify({ status: 'passed' }) + '\n');
} finally {
  if (browser) await browser.close();
  child.kill();
}
