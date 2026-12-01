// Parity fixture cho các phần tử ẩn/hiện bằng JS trong Test Studio (chuyển display:none inline -> hidden).
// Mỗi nhóm chụp computed style + ảnh ở cả trạng thái đóng và mở, và khẳng định isVisible() từng bước.
//   TOGGLE_GROUPS=vocab[,rubric,...] ARTIFACT_DIR=<dir> [FRONTEND_ROOT=<root>] node tests/browser/toggle-visibility-parity.mjs
//   node tests/browser/grading-modal-parity.mjs --compare <dirBefore> <dirAfter>   (dùng chung bộ so sánh)
// Dữ liệu hoàn toàn tổng hợp; không gọi API thật. Chạy cùng một kịch bản trên baseline và sau thay đổi.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createImportantAudit, importantAuditEnabled } from './helpers/important-audit.mjs';

const localPlaywright = 'C:/Users/OS/.nuget/packages/microsoft.playwright/1.63.0/.playwright/package/index.mjs';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || localPlaywright).href);
const root = process.env.FRONTEND_ROOT || fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.SMOKE_PORT || 18333);
const artifacts = process.env.ARTIFACT_DIR;
assert.ok(artifacts, 'ARTIFACT_DIR is required');
const groups = (process.env.TOGGLE_GROUPS || 'vocab').split(',');
const server = spawn(process.execPath, ['serve.mjs', String(port), '127.0.0.1'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });

const baseForm = items => ({
  id: 'toggle-form', formVersionId: 'toggle-form', title: 'Synthetic toggle form', status: 'draft', version: 1, durationMinutes: 45,
  blocks: [{ blockId: 'b1', title: 'Synthetic block', checkpoint: 1,
    exercises: [{ exerciseId: 'ex1', exerciseNumber: 1, title: 'Synthetic exercise', itemIds: items.map(i => i.itemVersionId) }],
    items }],
  gradingKey: { items: Object.fromEntries(items.map(i => [i.itemVersionId, { graderType: i.graderType, accepted: [i.targetWord || 'x'], expectedOptionId: 'opt_1' }])), groups: {} }
});
const rubricForm = () => {
  const rubric = { scoringVersion: 'rubric-comprehension-v1', maxScore: 4, criteria: [{ id: 'meaning', label: 'Synthetic meaning', maxScore: 2, requiredConcepts: ['alpha'] }, { id: 'keywords', label: 'Synthetic keywords', maxScore: 2, requiredConcepts: [] }] };
  const item = (id, exerciseId, position, extra = {}) => ({ itemVersionId: id, exerciseId, position, prompt: 'Synthetic comprehension', interactionType: 'long_text', pedagogicalTypeCode: 'writing', graderType: 'rubric_async', maxScore: 4, options: [], ...extra });
  const form = baseForm([item('r1', 'ex1', 1), item('r2', 'ex2', 2), item('r3', 'ex2', 3, { referenceContext: 'Synthetic item-level context.' })]);
  form.blocks[0].exercises = [
    { exerciseId: 'ex1', exerciseNumber: 1, title: 'Synthetic context exercise', referenceContext: 'Synthetic shared context.', itemIds: ['r1'] },
    { exerciseId: 'ex2', exerciseNumber: 2, title: 'Synthetic plain exercise', itemIds: ['r2', 'r3'] }
  ];
  form.gradingKey.items = Object.fromEntries(['r1', 'r2', 'r3'].map(id => [id, { graderType: 'rubric_async', rubricCode: 'rubric_comprehension_v1', rubric: structuredClone(rubric) }]));
  return form;
};
const pictorialForm = () => {
  const item = (id, position, image) => ({ itemVersionId: id, exerciseId: 'ex1', position, prompt: 'Synthetic picture', interactionType: 'short_text', pedagogicalTypeCode: 'pictorial_vocabulary', layoutType: 'pictorial_card', graderType: 'accepted_text', maxScore: 1, options: [], targetWord: 'synthetic', ...(image ? { image } : {}) });
  return baseForm([item('p1', 1, '../../tests/browser/fixtures/pixel.png'), item('p2', 2, null)]);
};
const vocabItems = () => ['v1', 'v2'].map((id, index) => ({
  itemVersionId: id, exerciseId: 'ex1', position: index + 1, prompt: 'Synthetic vocabulary', targetWord: index ? 'second-word' : 'full-time',
  interactionType: 'text_select_pair', graderType: 'accepted_text_exact_option', maxScore: 1,
  options: ['one', 'two', 'three'].map((label, option) => ({ id: `opt_${option + 1}`, label: `Synthetic ${label}` }))
}));

const importantAudit = importantAuditEnabled() ? createImportantAudit() : null;
let browser;
try {
  await mkdir(artifacts, { recursive: true });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timeout')), 5000);
    server.once('error', error => { clearTimeout(timer); reject(error); });
    server.stdout.on('data', data => { if (String(data).includes(`:${port}/`)) { clearTimeout(timer); resolve(); } });
  });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  importantAudit?.attach(browser);
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await page.addInitScript(() => { const openShortcuts = () => document.querySelectorAll('.add-item-shortcuts').forEach(details => { details.open = true; }); new MutationObserver(openShortcuts).observe(document, { childList: true, subtree: true }); });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); if (process.env.TOGGLE_DEBUG) console.error('PAGEERROR', e.message); });
    page.on('console', m => { if (process.env.TOGGLE_DEBUG && m.type() === 'error') console.error('CONSOLE', m.text()); });
    await page.addInitScript(() => sessionStorage.setItem('izone_teacher_token', 'synthetic-token'));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/forms/preview-sandbox')) {
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ ok: true, scoreEarned: 1, maxScore: 4, criteria: [{ id: 'meaning', score: 1, maxScore: 2 }], errors: [{ code: 'SYNTHETIC_CODE', message: 'Synthetic error message' }] }) });
      }
      if (url.pathname.startsWith('/api/teacher/')) {
        let payload = {};
        if (url.pathname.endsWith('/auth/me')) payload = { teacher: { name: 'Synthetic teacher', role: 'admin', courseCodes: ['34'] } };
        else if (url.pathname.endsWith('/classes')) payload = { classes: [] };
        else if (url.pathname.endsWith('/assignments')) payload = { assignments: [] };
        else if (url.pathname.endsWith('/retake-forms')) payload = { forms: [] };
        else if (url.pathname.endsWith('/course-test-catalog')) payload = { catalog: [] };
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
      }
      if (url.hostname !== '127.0.0.1' || Number(url.port) !== port) return route.abort();
      return route.continue();
    });
    await page.goto(`http://127.0.0.1:${port}/term-tests/teacher-dashboard/index.html#dashboard`);
    await page.waitForFunction(() => document.querySelector('#status')?.textContent?.length > 0);
    await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}' });
    await page.evaluate(async () => {
      const entry = document.querySelector('script[type="module"][src]').src;
      window.toggleApp = await import(new URL('./app.js', entry).href);
      window.addEventListener('unhandledrejection', e => console.error('UNHANDLED', String(e.reason && e.reason.stack || e.reason)));
    });
    const mount = async (id, form) => {
      await page.evaluate(({ id, form }) => {
        const host = document.createElement('section'); host.id = id; document.body.prepend(host);
        window[`${id}Handle`] = toggleApp.mountBuilder(host, form);
      }, { id, form });
      return page.locator(`#${id}`);
    };
    const capture = async (name, locator) => {
      await page.mouse.move(-1, -1);
      await page.evaluate(async () => { await document.fonts.ready; document.activeElement?.blur?.(); });
      const handle = await locator.elementHandle();
      const styles = await page.evaluate(host => {
        const allPropsHash = el => { const cs = getComputedStyle(el); let h = 2166136261; for (const name of [...cs].sort()) { const s = name + ':' + cs.getPropertyValue(name) + ';'; for (let j = 0; j < s.length; j++) { h ^= s.charCodeAt(j); h = Math.imul(h, 16777619); } } return (h >>> 0).toString(36); };
        const props = ['display', 'position', 'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'line-height', 'width', 'height', 'padding', 'margin', 'border', 'border-radius', 'overflow', 'visibility', 'flex-direction', 'justify-content', 'align-items', 'gap', 'text-align', 'object-fit'];
        return [host, ...host.querySelectorAll('*')].map(el => ({ tag: el.tagName, class: el.getAttribute('class'), styles: Object.fromEntries(props.map(k => [k, getComputedStyle(el).getPropertyValue(k)])), hash: allPropsHash(el) }));
      }, handle);
      await writeFile(`${artifacts}/${viewport.width}-${name}-computed.json`, JSON.stringify(styles));
      await locator.screenshot({ path: `${artifacts}/${viewport.width}-${name}.png`, animations: 'disabled', caret: 'hide' });
      if (importantAudit) await importantAudit.observe(page, name);
    };
    const expectVisible = async (locator, expected, message) => assert.equal(await locator.isVisible(), expected, message);

    if (groups.includes('vocab')) {
      const host = await mount('toggle-vocab', baseForm(vocabItems()));
      const card = host.locator('[data-item-id="v1"]');
      const bank = card.locator('.vocab-bank-collapsible');
      const bulk = card.locator('.vocab-bulk-paste-panel');
      await expectVisible(bank, false, 'bank starts closed');
      await expectVisible(bulk, false, 'bulk panel starts closed');
      await capture('vocab-closed', card);
      await card.locator('.btn-toggle-vocab-bank').click();
      await expectVisible(bank, true, 'bank opens');
      await capture('vocab-bank-open', card);
      await card.locator('.btn-bulk-paste-vocab-options').click();
      await expectVisible(bulk, true, 'bulk panel opens');
      assert.equal(await bulk.locator('.input-bulk-vocab-options').evaluate(el => el === document.activeElement), true, 'bulk textarea gets focus when opened');
      await capture('vocab-bulk-open', card);
      await card.locator('.btn-bulk-paste-vocab-options').click();
      await expectVisible(bulk, false, 'bulk button toggles the panel closed');
      await card.locator('.btn-bulk-paste-vocab-options').click();
      await expectVisible(bulk, true, 'bulk panel reopens');
      await card.locator('.btn-cancel-bulk-vocab-options').click();
      await expectVisible(bulk, false, 'cancel closes the bulk panel');
      await card.locator('.btn-toggle-vocab-bank').click();
      await expectVisible(bank, false, 'bank closes');
      await capture('vocab-closed-again', card);
      // Bank panel hiển thị lại sau khi bank đã đóng/mở lần hai (kiểm đối xứng toggle).
      await card.locator('.btn-toggle-vocab-bank').click();
      await expectVisible(bank, true, 'bank reopens');
      await page.evaluate(() => { window['toggle-vocabHandle'].dispose?.(); });
    }
    if (groups.includes('rubric')) {
      const host = await mount('toggle-rubric', rubricForm());
      const r1 = host.locator('[data-item-id="r1"]');
      const r2 = host.locator('[data-item-id="r2"]');
      const r3 = host.locator('[data-item-id="r3"]');
      // Ngữ cảnh AI: r1 kế thừa từ Bài tập (ẩn), r2 comprehension không có ngữ cảnh (hiện), r3 có ngữ cảnh riêng (hiện).
      await expectVisible(r1.locator('.ai-reference-context-group'), false, 'inherited exercise context hides the item context');
      await expectVisible(r2.locator('.ai-reference-context-group'), true, 'comprehension item without context shows the field');
      await expectVisible(r3.locator('.ai-reference-context-group'), true, 'item with its own context shows the field');
      await capture('rubric-ctx-inherited', r1);
      await capture('rubric-ctx-plain', r2);
      await capture('rubric-ctx-own', r3);
      const pane = name => r1.locator(`.pane-${name}`);
      const tab = name => r1.locator(`.btn-rubric-tab[data-tab="${name}"]`);
      const expectOnly = async which => {
        for (const name of ['criteria', 'guidance', 'sandbox']) await expectVisible(pane(name), name === which, `${name} pane visibility on the ${which} tab`);
      };
      await expectOnly('criteria');
      await tab('guidance').click();
      await expectOnly('guidance');
      await capture('rubric-tab-guidance', r1);
      await tab('sandbox').click();
      await expectOnly('sandbox');
      await expectVisible(r1.locator('.sandbox-results-container'), false, 'sandbox results start hidden');
      await capture('rubric-tab-sandbox', r1);
      await r1.locator('.input-sandbox-sample').fill('Synthetic sample answer');
      await r1.locator('.btn-trigger-sandbox').click();
      await r1.locator('.sandbox-errors-breakdown .error-pill').waitFor();
      await expectVisible(r1.locator('.sandbox-results-container'), true, 'sandbox results show after a run');
      await page.waitForTimeout(200);
      await capture('rubric-sandbox-results', r1);
      await tab('criteria').click();
      await expectOnly('criteria');
      await capture('rubric-tab-criteria', r1);
      await tab('sandbox').click();
      await expectOnly('sandbox');
      await expectVisible(r1.locator('.sandbox-results-container'), true, 'sandbox results persist across tab switches');
      await page.evaluate(() => { window['toggle-rubricHandle'].dispose?.(); });
    }
    if (groups.includes('pictorial')) {
      const host = await mount('toggle-pictorial', pictorialForm());
      const good = '../../tests/browser/fixtures/pixel.png';
      const bad = '../../tests/browser/fixtures/missing-image.png';
      const settled = locator => locator.evaluate(img => img.complete || new Promise(resolve => { img.addEventListener('load', resolve, { once: true }); img.addEventListener('error', resolve, { once: true }); }));
      const p1 = host.locator('[data-item-id="p1"]');
      const p2 = host.locator('[data-item-id="p2"]');
      const state = card => ({ img: card.locator('.pictorial-preview-img'), err: card.locator('.pictorial-preview-error'), input: card.locator('.input-pictorial-image'), btn: card.locator('.btn-preview-drive-image') });
      const a = state(p1), b = state(p2);
      await settled(a.img);
      await expectVisible(a.img, true, 'item with an image starts with the preview visible');
      await expectVisible(a.err, false, 'no error badge initially');
      await expectVisible(b.img, false, 'item without an image starts with the preview hidden');
      // Đã sửa: không gắn src rỗng nên onerror không chạy và huy hiệu lỗi không hiện ở thẻ chưa có ảnh (trước đây <img src=""> phát error).
      await page.waitForTimeout(150);
      await expectVisible(b.err, false, 'no error badge on a card without an image');
      assert.equal(await b.img.evaluate(img => img.hasAttribute('src')), false, 'card without an image has no src attribute');
      await capture('pictorial-with-image', p1);
      await capture('pictorial-no-image', p2);
      // Nhập URL hợp lệ vào câu chưa có ảnh: ảnh hiện sau khi tải.
      await b.input.fill(good);
      await settled(b.img);
      await expectVisible(b.img, true, 'a valid URL shows the preview');
      await expectVisible(b.err, false, 'no error badge for a valid URL');
      await capture('pictorial-typed-valid', p2);
      // URL lỗi: onerror ẩn ảnh và hiện huy hiệu lỗi.
      await b.input.fill(bad);
      await b.err.waitFor({ state: 'visible' });
      await expectVisible(b.img, false, 'a broken URL hides the preview');
      await expectVisible(b.err, true, 'a broken URL shows the error badge');
      await capture('pictorial-typed-broken', p2);
      // Xóa URL: ảnh và huy hiệu lỗi đều ẩn.
      await b.input.fill('');
      await expectVisible(b.img, false, 'clearing the URL hides the preview');
      // Đã sửa: xóa URL gỡ thuộc tính src thay vì gán src rỗng nên huy hiệu lỗi không hiện lại.
      await page.waitForTimeout(150);
      await expectVisible(b.err, false, 'clearing the URL does not raise the error badge');
      assert.equal(await b.img.evaluate(img => img.hasAttribute('src')), false, 'clearing the URL removes the src attribute');
      await capture('pictorial-cleared', p2);
      // Nút xem trước với URL hợp lệ.
      await b.input.fill(good);
      await b.input.fill('');
      await b.input.evaluate((el, value) => { el.value = value; }, good);
      await b.btn.click();
      await settled(b.img);
      await expectVisible(b.img, true, 'the preview button shows a valid image');
      await expectVisible(b.err, false, 'the preview button leaves no error badge');
      await capture('pictorial-preview-button', p2);
      await page.evaluate(() => { window['toggle-pictorialHandle'].dispose?.(); });
    }
    // Form nhiều Phần/Bài tập cho các nhóm điều hướng và chuyển bài tập.
    const multiBlockForm = layout => {
      const choice = (id, exerciseId, position) => ({ itemVersionId: id, exerciseId, position, prompt: `Synthetic question ${position}`, interactionType: 'single_choice', pedagogicalTypeCode: 'multiple_choice', graderType: 'exact_option', maxScore: 1, options: [{ id: 'A', label: 'Synthetic A' }, { id: 'B', label: 'Synthetic B' }] });
      let position = 0;
      const blocks = layout.map((exerciseIds, blockIndex) => {
        const items = exerciseIds.map(exerciseId => choice(`${exerciseId}-q`, exerciseId, ++position));
        return { blockId: `b${blockIndex + 1}`, title: `Synthetic block ${blockIndex + 1}`, checkpoint: blockIndex + 1,
          exercises: exerciseIds.map((exerciseId, index) => ({ exerciseId, exerciseNumber: index + 1, title: `Synthetic exercise ${exerciseId}`, itemIds: [`${exerciseId}-q`] })), items };
      });
      const all = blocks.flatMap(block => block.items);
      return { id: 'multi-form', formVersionId: 'multi-form', title: 'Synthetic multi form', status: 'draft', version: 1, durationMinutes: 45, blocks,
        gradingKey: { items: Object.fromEntries(all.map(item => [item.itemVersionId, { graderType: 'exact_option', expectedOptionId: 'A' }])), groups: {} } };
    };
    if (groups.includes('blocktab')) {
      const host = await mount('toggle-blocktab', multiBlockForm([['e1'], ['e2'], ['e3']]));
      const block = index => host.locator(`#builder-block-${index}`);
      const expectOnly = async which => { for (const index of [0, 1, 2]) await expectVisible(block(index), index === which, `block ${index} visibility with block ${which} active`); };
      await expectOnly(0);
      await capture('blocktab-first', host);
      await host.locator('.btn-block-jump-chip[data-block-idx="1"]').first().click();
      await expectOnly(1);
      await capture('blocktab-second', host);
      await host.locator('.btn-block-jump-chip[data-block-idx="2"]').first().click();
      await expectOnly(2);
      await capture('blocktab-third', host);
      await host.locator('.btn-block-jump-chip[data-block-idx="0"]').first().click();
      await expectOnly(0);
      await page.evaluate(() => { window['toggle-blocktabHandle'].dispose?.(); });
    }
    if (groups.includes('rubricmodal')) {
      const host = await mount('toggle-rubricmodal', baseForm(vocabItems()));
      const modal = page.locator('#generic-batch-modal');
      const context = modal.locator('.batch-rubric-context-group');
      await host.locator('.btn-add-rubric-async').first().click();
      await modal.waitFor({ state: 'visible' });
      await modal.locator('.modal-batch-tab-btn[data-tab="stepper"]').click();
      await expectVisible(context, true, 'comprehension preset shows the shared context field');
      await page.waitForTimeout(300);
      await capture('rubricmodal-comprehension', modal.locator('.modal-batch-vocab-card').first());
      await modal.locator('.select-batch-rubric-type').selectOption('translation');
      await expectVisible(context, false, 'translation preset hides the shared context field');
      await page.waitForTimeout(150);
      await capture('rubricmodal-translation', modal.locator('.modal-batch-vocab-card').first());
      await modal.locator('.select-batch-rubric-type').selectOption('comprehension');
      await expectVisible(context, true, 'comprehension preset shows the field again');
      await modal.locator('.btn-close-batch-modal-btn').click();
      await expectVisible(modal, false, 'the modal closes');
      await host.locator('.btn-add-rubric-async').first().click();
      await modal.waitFor({ state: 'visible' });
      await modal.locator('.modal-batch-tab-btn[data-tab="stepper"]').click();
      await expectVisible(context, true, 'the field is visible again after reopening');
      await modal.locator('.btn-close-batch-modal-btn').click();
      await page.evaluate(() => { window['toggle-rubricmodalHandle'].dispose?.(); });
    }
    if (groups.includes('moveex')) {
      const host = await mount('toggle-moveex', multiBlockForm([['e1', 'e2'], ['e3'], ['e4']]));
      const modal = page.locator('#modal-move-exercise');
      const row = modal.locator('.target-exercise-row');
      await host.locator('.btn-move-exercise-to-block').first().click();
      await modal.waitFor({ state: 'visible' });
      await expectVisible(row, false, 'anchor row hidden for the default end position');
      await page.waitForTimeout(150);
      await capture('moveex-end', modal.locator('.move-layout-dialog'));
      await modal.locator('.select-target-position').selectOption('before_ex');
      await expectVisible(row, true, 'anchor row shows for before_ex');
      await capture('moveex-before', modal.locator('.move-layout-dialog'));
      await modal.locator('.select-target-position').selectOption('end');
      await expectVisible(row, false, 'anchor row hides again for end');
      await modal.locator('.select-target-position').selectOption('after_ex');
      await expectVisible(row, true, 'anchor row shows for after_ex');
      await capture('moveex-after', modal.locator('.move-layout-dialog'));
      await modal.locator('.select-target-block').selectOption('1');
      await expectVisible(row, true, 'anchor row stays visible for a block with exercises');
      await modal.locator('.select-target-block').selectOption('2');
      await expectVisible(row, true, 'anchor row stays visible for another block with exercises');
      await capture('moveex-other-block', modal.locator('.move-layout-dialog'));
      await modal.locator('.btn-cancel-move-modal').click();
      await expectVisible(modal, false, 'cancel closes the modal');
      // Phần chỉ có đúng bài tập đang chuyển: không có bài tập mốc nào khác để chọn.
      await host.locator('.btn-block-jump-chip[data-block-idx="1"]').first().click();
      await host.locator('#builder-block-1 .btn-move-exercise-to-block').first().click();
      await modal.waitFor({ state: 'visible' });
      await expectVisible(row, false, 'anchor row hidden when the source block has only the moved exercise');
      await modal.locator('.select-target-position').selectOption('after_ex');
      await expectVisible(row, false, 'anchor row stays hidden because there is no other exercise to anchor to');
      assert.equal(await modal.locator('.select-target-position').inputValue(), 'end', 'position resets to end when the target has no other exercise');
      await capture('moveex-no-anchor', modal.locator('.move-layout-dialog'));
      await modal.locator('.btn-cancel-move-modal').click();
      await page.evaluate(() => { window['toggle-moveexHandle'].dispose?.(); });
    }
    if (groups.includes('batchimport')) {
      const csv = '"Which TWO activities are free of charge?","A, C","Swimming pool | Tennis court | Fitness center | Sauna | Yoga class",2';
      const openGeneric = () => page.evaluate(() => toggleApp.openMultiGroupBatchModal({}));
      const modal = page.locator('#generic-batch-modal');
      const panel = name => modal.locator(`.modal-batch-tab-panel[data-panel="${name}"]`);
      const preview = modal.locator('.csv-preview-summary');
      const card = modal.locator('.modal-batch-vocab-card');
      await openGeneric();
      await modal.waitFor({ state: 'visible' });
      await expectVisible(panel('csv'), true, 'csv panel visible by default');
      await expectVisible(panel('stepper'), false, 'stepper panel hidden by default');
      await expectVisible(preview, false, 'csv preview hidden by default');
      await page.waitForTimeout(300);
      await capture('batchimport-open', card);
      await modal.locator('.textarea-batch-csv').fill(csv);
      await expectVisible(preview, true, 'csv preview shows for parsed input');
      await page.waitForTimeout(150);
      await capture('batchimport-preview', card);
      await modal.locator('.textarea-batch-csv').fill('');
      await expectVisible(preview, false, 'clearing the input hides the preview');
      await modal.locator('.modal-batch-tab-btn[data-tab="stepper"]').click();
      await expectVisible(panel('stepper'), true, 'stepper panel shows on its tab');
      await expectVisible(panel('csv'), false, 'csv panel hides on the stepper tab');
      await page.waitForTimeout(150);
      await capture('batchimport-stepper', card);
      await modal.locator('.modal-batch-tab-btn[data-tab="csv"]').click();
      await expectVisible(panel('csv'), true, 'csv panel returns');
      await expectVisible(panel('stepper'), false, 'stepper panel hides again');
      await modal.locator('.btn-close-batch-modal-btn').click();
      await expectVisible(modal, false, 'the generic modal closes');
      await openGeneric();
      await modal.waitFor({ state: 'visible' });
      await expectVisible(panel('csv'), true, 'csv panel is the default again after reopening');
      await expectVisible(panel('stepper'), false, 'stepper panel is hidden again after reopening');
      await expectVisible(preview, false, 'preview is hidden again after reopening');
      await modal.locator('.btn-close-batch-modal-btn').click();
      // Modal tải CSV theo Phần: hộp xem trước và hộp lỗi.
      await page.evaluate(() => toggleApp.openBlockCsvUploadModal({ block: { title: 'Synthetic block' }, blockIdx: 0, onImport: () => {} }));
      const blockModal = page.locator('#modal-block-csv-upload');
      await blockModal.waitFor({ state: 'visible' });
      const previewBox = blockModal.locator('.block-csv-preview-box');
      const errorBox = blockModal.locator('.block-csv-error-box');
      const area = blockModal.locator('.block-csv-textarea');
      await expectVisible(previewBox, false, 'block preview hidden initially');
      await expectVisible(errorBox, false, 'block error hidden initially');
      await page.waitForTimeout(300);
      await capture('batchimport-block-open', blockModal.locator('.csv-layout-upload-dialog'));
      await area.fill(await page.evaluate(() => toggleApp.generateBlockExercisesTemplateCsv()));
      await expectVisible(previewBox, true, 'block preview shows for valid CSV');
      await expectVisible(errorBox, false, 'block error stays hidden for valid CSV');
      await capture('batchimport-block-preview', blockModal.locator('.csv-layout-upload-dialog'));
      await area.fill('x');
      await expectVisible(errorBox, true, 'block error shows for invalid CSV');
      await expectVisible(previewBox, false, 'block preview hides for invalid CSV');
      await capture('batchimport-block-error', blockModal.locator('.csv-layout-upload-dialog'));
      await area.fill('');
      await expectVisible(previewBox, false, 'clearing hides the block preview');
      await expectVisible(errorBox, false, 'clearing hides the block error');
      await blockModal.locator('.btn-cancel-block-csv').click();
      assert.equal(await page.locator('#modal-block-csv-upload').count(), 0, 'cancel removes the block CSV modal');
    }
    if (groups.includes('simulation')) {
      const form = multiBlockForm([['e1'], ['e2']]);
      const picture = (id, position, image) => ({ itemVersionId: id, exerciseId: 'e1', position, prompt: 'Synthetic picture', interactionType: 'short_text', pedagogicalTypeCode: 'pictorial_vocabulary', layoutType: 'pictorial_card', graderType: 'accepted_text', maxScore: 1, options: [], targetWord: 'synthetic', image });
      form.blocks[0].items.push(picture('p-good', 90, '../../tests/browser/fixtures/pixel.png'), picture('p-bad', 91, '../../tests/browser/fixtures/missing-image.png'));
      form.blocks[0].exercises[0].itemIds.push('p-good', 'p-bad');
      form.gradingKey.items['p-good'] = { graderType: 'accepted_text', accepted: ['synthetic'] };
      form.gradingKey.items['p-bad'] = { graderType: 'accepted_text', accepted: ['synthetic'] };
      const host = await mount('toggle-simulation', form);
      const modal = page.locator('#candidate-simulation-modal');
      const results = modal.locator('#simulation-results-modal');
      const navButtons = target => modal.locator(`.btn-qnav[data-section-target="${target}"]`);
      await host.locator('#btn-preview-test').click();
      await modal.waitFor({ state: 'visible' });
      await expectVisible(results, false, 'results modal starts hidden');
      await page.waitForFunction(() => [...document.querySelectorAll('#candidate-simulation-modal .candidate-pictorial-thumb img')].every(img => img.complete));
      await page.waitForTimeout(250);
      const thumbs = modal.locator('.candidate-pictorial-card .candidate-pictorial-thumb');
      assert.equal(await thumbs.count(), 2, 'both pictorial cards render a thumbnail wrapper');
      await expectVisible(thumbs.nth(0), true, 'a loadable picture keeps its wrapper visible');
      await expectVisible(thumbs.nth(1), false, 'a broken picture hides its wrapper');
      await expectVisible(navButtons('sim-block-0').first(), true, 'section 1 navigator buttons visible initially');
      await capture('simulation-open', modal);
      const goTo = target => modal.locator(`.section-tab[data-section-target="${target}"], .simulation-nav-pill[data-section-target="${target}"], .side-section-btn[data-section-target="${target}"]`).first().dispatchEvent('click');
      await goTo('sim-block-1');
      await expectVisible(navButtons('sim-block-1').first(), true, 'section 2 navigator buttons show on section 2');
      await expectVisible(navButtons('sim-block-0').first(), false, 'section 1 navigator buttons hide on section 2');
      await page.waitForTimeout(150);
      await capture('simulation-section2', modal);
      await goTo('sim-block-0');
      await expectVisible(navButtons('sim-block-0').first(), true, 'section 1 navigator buttons return');
      await expectVisible(navButtons('sim-block-1').first(), false, 'section 2 navigator buttons hide again');
      await modal.locator('#btn-submit-simulation').dispatchEvent('click');
      await results.waitFor({ state: 'visible' });
      await page.waitForTimeout(250);
      await capture('simulation-results', modal);
      await modal.locator('#btn-close-sim-results').dispatchEvent('click');
      await expectVisible(results, false, 'closing the results hides the results modal');
      await modal.locator('#btn-close-simulation').dispatchEvent('click');
      await expectVisible(modal, false, 'closing the simulation hides the overlay');
      await host.locator('#btn-preview-test').click();
      await modal.waitFor({ state: 'visible' });
      await expectVisible(results, false, 'results modal is hidden again after reopening');
      await modal.locator('#btn-close-simulation').dispatchEvent('click');
      await expectVisible(modal, false, 'the overlay hides again');
      await page.evaluate(() => { window['toggle-simulationHandle'].dispose?.(); });
    }
    if (groups.includes('richeditor')) {
      const clozeItem = { itemVersionId: 'c1', exerciseId: 'ex1', position: 1, prompt: 'Synthetic (1) _____ prompt', interactionType: 'short_text', pedagogicalTypeCode: 'inline_cloze', layoutType: 'inline_cloze', graderType: 'accepted_text', maxScore: 1, options: [], clozeAnswers: { 1: { targetWord: 'alpha', accepted: ['alpha'] } } };
      const matchItem = { itemVersionId: 'm1', exerciseId: 'ex1', position: 2, prompt: 'Synthetic heading', interactionType: 'single_choice', pedagogicalTypeCode: 'reading_matching', layoutType: 'split_pane_matching', graderType: 'exact_option', maxScore: 1, options: [{ id: 'A', label: 'Synthetic heading A' }, { id: 'B', label: 'Synthetic heading B' }] };
      const form = baseForm([clozeItem, matchItem]);
      form.blocks[0].readingPassage = 'Paragraph A: Synthetic opening.\nParagraph B: Synthetic detail.';
      form.gradingKey.items.c1 = { graderType: 'accepted_text', accepted: ['alpha'] };
      form.gradingKey.items.m1 = { graderType: 'exact_option', expectedOptionId: 'A' };
      await page.evaluate(data => {
        const host = document.createElement('section'); host.id = 'toggle-richeditor'; document.body.prepend(host);
        window.richSaved = [];
        window.richHandle = toggleApp.mountBuilder(host, data, { onSaveDraft: async payload => { window.richSaved.push(JSON.parse(JSON.stringify(payload))); return { version: 2 }; } });
      }, form);
      const host = page.locator('#toggle-richeditor');
      const lastSaved = async () => { const list = await page.evaluate(() => window.richSaved); return list[list.length - 1]; };
      const save = async () => { if (process.env.TOGGLE_DEBUG) console.error('SAVE-STATE', JSON.stringify(await page.evaluate(() => { const b = document.querySelector('#toggle-richeditor #btn-save-draft'); return { disabled: b?.disabled, text: b?.innerText, saved: window.richSaved.length, status: document.querySelector('#toggle-richeditor #builder-status-msg')?.innerText }; }))); const count = (await page.evaluate(() => window.richSaved.length)); if (process.env.TOGGLE_DEBUG) console.error('HIT', JSON.stringify(await page.evaluate(() => { const b = document.querySelector('#toggle-richeditor #btn-save-draft'); const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { same: hit === b || b.contains(hit), hit: hit && (hit.id || hit.className), buttons: document.querySelectorAll('#btn-save-draft').length, connected: b.isConnected }; }))); await host.locator('#btn-save-draft').scrollIntoViewIfNeeded(); await host.locator('#btn-save-draft').dispatchEvent('click'); if (process.env.TOGGLE_DEBUG) { await page.waitForTimeout(600); console.error('AFTER-CLICK', JSON.stringify(await page.evaluate(() => ({ saved: window.richSaved.length, status: document.querySelector('#toggle-richeditor #builder-status-msg')?.innerText, alerts: document.querySelector('#toggle-richeditor .builder-error')?.innerText })))); } await page.waitForFunction(n => window.richSaved.length > n, count); await host.locator('#btn-save-draft:not([disabled])').waitFor(); await page.waitForTimeout(120); return lastSaved(); };

      const scenario = async (name, card) => {
        const wrap = card.locator('.rich-html-editor-wrap').first();
        const visual = wrap.locator('.rich-editor-visual');
        const code = wrap.locator('.rich-editor-code');
        const tableBtn = wrap.locator('.btn-rich-insert-table');
        const tableMenu = wrap.locator('.table-presets-menu');
        const imageBtn = wrap.locator('.btn-rich-insert-image');
        const imagePopup = wrap.locator('.image-insert-popup');
        const imageError = wrap.locator('.popup-image-error');
        const toggle = wrap.locator('.btn-toggle-html-mode');
        await expectVisible(visual, true, `${name}: visual editor visible initially`);
        await expectVisible(code, false, `${name}: code editor hidden initially`);
        await expectVisible(tableMenu, false, `${name}: table menu hidden initially`);
        await expectVisible(imagePopup, false, `${name}: image popup hidden initially`);
        await expectVisible(imageError, false, `${name}: image error hidden initially`);
        await capture(`${name}-closed`, wrap);
        await tableBtn.click();
        await expectVisible(tableMenu, true, `${name}: table menu opens`);
        await capture(`${name}-table-menu`, wrap);
        await tableBtn.click();
        await expectVisible(tableMenu, false, `${name}: the table button toggles the menu closed`);
        await imageBtn.click();
        await expectVisible(imagePopup, true, `${name}: image popup opens`);
        await expectVisible(imageError, false, `${name}: image error hidden on open`);
        await capture(`${name}-image-popup`, wrap);
        await wrap.locator('.btn-confirm-insert-image').click();
        await expectVisible(imageError, true, `${name}: empty URL shows the image error`);
        await capture(`${name}-image-error`, wrap);
        await imageBtn.click();
        await expectVisible(imagePopup, false, `${name}: the image button toggles the popup closed`);
        await expectVisible(imageError, false, `${name}: closing the popup hides the image error`);
        await imageBtn.click();
        await expectVisible(imagePopup, true, `${name}: image popup reopens`);
        await expectVisible(imageError, false, `${name}: reopening clears the image error`);
        await tableBtn.click();
        await expectVisible(tableMenu, true, `${name}: opening the table menu`);
        await expectVisible(imagePopup, false, `${name}: opening one popup closes the other`);
        await page.mouse.click(3, 3);
        await expectVisible(tableMenu, false, `${name}: an outside click closes the table menu`);
        // Chuyển chế độ khi popup đang mở: popup đóng, code hiện, visual ẩn.
        await tableBtn.click();
        await expectVisible(tableMenu, true, `${name}: table menu open before switching mode`);
        if (process.env.TOGGLE_DEBUG) console.error('TOGGLE-DEBUG', name, JSON.stringify(await wrap.evaluate(w => { const b = w.querySelector('.btn-toggle-html-mode'); const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); return { rect: [r.x, r.y, r.width, r.height], display: cs.display, vis: cs.visibility, wraps: w.ownerDocument.querySelectorAll('#toggle-richeditor [data-item-id="m1"] .rich-html-editor-wrap').length, toggles: w.querySelectorAll('.btn-toggle-html-mode').length, parentHidden: !!b.closest('[hidden]') }; })));
        await toggle.dispatchEvent('click');
        await expectVisible(tableMenu, false, `${name}: switching to code mode closes popups`);
        await expectVisible(code, true, `${name}: code editor visible in code mode`);
        await expectVisible(visual, false, `${name}: visual editor hidden in code mode`);
        await capture(`${name}-code-mode`, wrap);
        await toggle.dispatchEvent('click');
        await expectVisible(visual, true, `${name}: visual editor returns`);
        await expectVisible(code, false, `${name}: code editor hides again`);
        await capture(`${name}-visual-again`, wrap);
      };

      await scenario('rich-prompt', host.locator('[data-item-id="c1"]'));
      await scenario('rich-passage', host.locator('[data-item-id="m1"]'));

      // Ngăn mất dữ liệu: nguồn lưu phải là editor đang hiển thị.
      const card = host.locator('[data-item-id="c1"]');
      const wrap = card.locator('.rich-html-editor-wrap').first();
      const visual = wrap.locator('.rich-editor-visual');
      const code = wrap.locator('.rich-editor-code');
      const toggle = wrap.locator('.btn-toggle-html-mode');
      const setVisual = html => visual.evaluate((el, value) => { el.innerHTML = value; el.dispatchEvent(new Event('input', { bubbles: true })); }, html);
      await setVisual('<p>VISUAL ONE (1) ____</p>');
      let payload = await save();
      assert.ok(payload.blocks[0].items.find(i => i.itemVersionId === 'c1').prompt.includes('VISUAL ONE'), 'saving from visual mode keeps the visual edit');
      await toggle.dispatchEvent('click');
      await code.fill('<p>CODE ONLY (1) ____</p>');
      payload = await save();
      const afterCode = payload.blocks[0].items.find(i => i.itemVersionId === 'c1').prompt;
      assert.ok(afterCode.includes('CODE ONLY') && !afterCode.includes('VISUAL ONE'), 'saving from code mode keeps the code edit, not the stale visual content');
      await toggle.dispatchEvent('click');
      await expectVisible(visual, true, 'visual editor returns after the data-safety scenario');
      assert.ok((await visual.innerHTML()).includes('CODE ONLY'), 'switching back to visual shows the code edit');
      await setVisual('<p>VISUAL TWO (1) ____</p>');
      payload = await save();
      const afterVisual = payload.blocks[0].items.find(i => i.itemVersionId === 'c1').prompt;
      assert.ok(afterVisual.includes('VISUAL TWO') && !afterVisual.includes('CODE ONLY'), 'saving after returning to visual keeps the visual edit, not the stale code');
      await setVisual('<p>VISUAL THREE (1) ____</p>');
      await toggle.dispatchEvent('click');
      assert.ok((await code.inputValue()).includes('VISUAL THREE'), 'switching to code mode syncs the latest visual edit into the code view');
      payload = await save();
      assert.ok(payload.blocks[0].items.find(i => i.itemVersionId === 'c1').prompt.includes('VISUAL THREE'), 'saving right after switching to code keeps the synced edit');
      await toggle.dispatchEvent('click');
      // Đoạn văn đọc hiểu (editor thứ hai) cũng lưu theo editor đang hiển thị.
      const passageWrap = host.locator('[data-item-id="m1"] .rich-html-editor-wrap').first();
      await passageWrap.locator('.rich-editor-visual').evaluate(el => { el.innerHTML = '<p>PASSAGE VISUAL EDIT</p>'; el.dispatchEvent(new Event('input', { bubbles: true })); });
      payload = await save();
      assert.ok((payload.blocks[0].readingPassage || '').includes('PASSAGE VISUAL EDIT'), 'the reading passage saves its visual edit');
      await passageWrap.locator('.btn-toggle-html-mode').dispatchEvent('click');
      await passageWrap.locator('.rich-editor-code').fill('<p>PASSAGE CODE EDIT</p>');
      payload = await save();
      assert.ok((payload.blocks[0].readingPassage || '').includes('PASSAGE CODE EDIT'), 'the reading passage saves its code edit');
      await page.evaluate(() => { richHandle.dispose(); document.querySelector('#toggle-richeditor').remove(); });
    }
    if (groups.includes('audiowarn')) {
      const host = await mount('toggle-audiowarn', baseForm(vocabItems()));
      const input = host.locator('.block-audio-input').first();
      const warning = host.locator('.audio-drive-warning').first();
      await expectVisible(warning, false, 'drive warning hidden for an empty audio URL');
      await capture('audiowarn-closed', warning.locator('xpath=ancestor::div[contains(@class,"block-field")][1]'));
      await input.fill('https://drive.google.com/file/d/synthetic/view');
      await expectVisible(warning, true, 'drive warning shows for a Google Drive link');
      await capture('audiowarn-shown', warning.locator('xpath=ancestor::div[contains(@class,"block-field")][1]'));
      await input.fill('assets/synthetic.mp3');
      await expectVisible(warning, false, 'drive warning hides again for an asset path');
      await page.evaluate(() => { window['toggle-audiowarnHandle'].dispose?.(); });
    }
    if (groups.includes('publishing')) {
      await page.evaluate(data => {
        const host = document.createElement('section'); host.id = 'toggle-publishing'; document.body.prepend(host);
        window.publishingGate = {};
        window.publishingHandle = toggleApp.mountBuilder(host, data, {
          courseId: 2,
          catalog: [{ testKey: 'synthetic-test', title: 'Synthetic test', sessionNumber: 1 }],
          classes: [{ classId: '101', name: 'Synthetic class A', courseCode: '34' }, { classId: '102', name: 'Synthetic class B', courseCode: '34', submissionCount: 3 }],
          onPublishPreview: () => new Promise(resolve => { publishingGate.preview = resolve; }),
          onPublish: () => new Promise(resolve => { publishingGate.publish = resolve; })
        });
      }, baseForm(vocabItems()));
      const modal = page.locator('#smart-publishing-modal');
      const dialog = modal.locator('.publishing-dialog');
      const open = async () => { await page.locator('#toggle-publishing #btn-publish-test').click(); await modal.waitFor({ state: 'visible' }); };
      const sub = id => modal.locator(`#${id}`);
      await open();
      await expectVisible(sub('replace-subfields'), true, 'replace subfields visible by default');
      await expectVisible(sub('add-subfields'), false, 'add subfields hidden by default');
      await expectVisible(sub('specific-classes-container'), false, 'class list hidden by default');
      await expectVisible(sub('publishing-error-msg'), false, 'error message hidden by default');
      await capture('publishing-default', dialog);
      await modal.locator('label.purpose-radio-card:has(#radio-purpose-add)').click();
      await expectVisible(sub('replace-subfields'), false, 'replace subfields hide for add_new');
      await expectVisible(sub('add-subfields'), true, 'add subfields show for add_new');
      await capture('publishing-purpose-add', dialog);
      await modal.locator('label.purpose-radio-card:has(#radio-purpose-replace)').click();
      await expectVisible(sub('replace-subfields'), true, 'replace subfields return');
      await expectVisible(sub('add-subfields'), false, 'add subfields hide again');
      await modal.locator('label.scope-radio-card:has(#radio-scope-classes)').click();
      await expectVisible(sub('specific-classes-container'), true, 'class list shows for specific classes');
      await capture('publishing-scope-classes', dialog);
      await capture('publishing-classes-container', sub('specific-classes-container'));
      await modal.locator('label.scope-radio-card:has(#radio-scope-whole)').click();
      await expectVisible(sub('specific-classes-container'), false, 'class list hides for whole course');
      await modal.locator('label.scope-radio-card:has(#radio-scope-classes)').click();
      await expectVisible(sub('specific-classes-container'), true, 'class list shows again');
      await capture('publishing-scope-classes-again', dialog);
      await modal.locator('#btn-deselect-all-classes').click();
      await modal.locator('#btn-step1-next').click();
      await expectVisible(sub('publishing-error-msg'), true, 'error message shows when no class is selected');
      await capture('publishing-step1-error', dialog);
      // Đóng bằng nút X rồi mở lại: modal phải hiện lại và thông báo lỗi còn nguyên trạng thái do render lại.
      await modal.locator('#btn-close-publish-modal').click();
      await expectVisible(modal, false, 'the close button hides the modal');
      await open();
      await expectVisible(modal, true, 'the modal reopens');
      await expectVisible(sub('publishing-error-msg'), false, 'error message is hidden again after reopening');
      await modal.locator('label.scope-radio-card:has(#radio-scope-classes)').click();
      await modal.locator('#btn-select-all-classes').click();
      await modal.locator('#btn-step1-next').click();
      await modal.locator('#btn-step1-next svg.spin').waitFor();
      await page.evaluate(() => publishingGate.preview({ totalChecked: 2, updatedCount: 1, skippedCount: 1, targetTestTitle: 'Synthetic test' }));
      await modal.locator('#input-confirm-title').waitFor();
      await modal.locator('#btn-auto-fill-confirm').click();
      await modal.locator('#confirm-match-status .status-matched svg').waitFor();
      await expectVisible(sub('publishing-error-msg'), false, 'step 2 error message starts hidden');
      await modal.locator('#btn-final-publish').click();
      await modal.locator('#btn-final-publish svg.spin').waitFor();
      await page.evaluate(() => publishingGate.publish({ ok: false, message: 'Synthetic publish failure' }));
      await modal.locator('#publishing-error-msg').waitFor({ state: 'visible' });
      await page.evaluate(() => document.getAnimations().forEach(animation => { animation.pause(); animation.currentTime = 0; }));
      await capture('publishing-step2-error', dialog);
      // Quay lại bước 1: phạm vi 'specific_classes' được render lại ngay từ đầu (không qua nút radio).
      await modal.locator('#btn-step2-back').click();
      await expectVisible(sub('specific-classes-container'), true, 'class list is visible when step 1 re-renders with specific classes');
      await capture('publishing-classes-after-back', sub('specific-classes-container'));
      await modal.locator('#btn-step1-next').click();
      await modal.locator('#btn-step1-next svg.spin').waitFor();
      await page.evaluate(() => publishingGate.preview({ totalChecked: 2, updatedCount: 1, skippedCount: 1, targetTestTitle: 'Synthetic test' }));
      await modal.locator('#input-confirm-title').waitFor();
      await modal.locator('#btn-auto-fill-confirm').click();
      await modal.locator('#confirm-match-status .status-matched svg').waitFor();
      await modal.locator('#btn-final-publish').click();
      await modal.locator('#btn-final-publish svg.spin').waitFor();
      await page.evaluate(() => publishingGate.publish({ ok: true, updatedClasses: [{ classId: '101', name: 'Synthetic class A' }], skippedClasses: [] }));
      const report = page.locator('#publish-report-dialog');
      await report.waitFor({ state: 'visible' });
      await expectVisible(modal, false, 'the wizard modal hides after a successful publish');
      await page.waitForTimeout(150);
      await capture('publishing-report', report.locator('.publish-report-dialog'));
      await report.locator('#btn-close-report').click();
      await expectVisible(report, false, 'the report dialog closes');
      await page.evaluate(() => { publishingHandle.dispose(); document.querySelector('#toggle-publishing').remove(); });
    }
    if (groups.includes('vocabbatch')) {
      const host = await mount('toggle-vocabbatch', baseForm(vocabItems()));
      await host.locator('.btn-add-vocab-pair').first().click();
      const modal = page.locator('#batch-vocab-pair-modal');
      await modal.waitFor({ state: 'visible' });
      const area = modal.locator('.textarea-batch-vocab-csv');
      const preview = modal.locator('.vocab-preview-summary');
      await expectVisible(preview, false, 'vocab preview starts hidden');
      await page.waitForTimeout(300);
      await capture('vocabbatch-empty', modal.locator('.modal-batch-vocab-card'));
      await area.fill('only-one-column');
      await expectVisible(preview, true, 'vocab preview shows for invalid input');
      await page.waitForTimeout(150);
      await capture('vocabbatch-invalid', modal.locator('.modal-batch-vocab-card'));
      await area.fill('destination\tđiểm đến\nbad-line\nitinerary\tlịch trình');
      await expectVisible(preview, true, 'vocab preview shows for mixed input');
      await capture('vocabbatch-mixed', modal.locator('.modal-batch-vocab-card'));
      await area.fill('');
      await expectVisible(preview, false, 'clearing the input hides the preview');
      await modal.locator('.btn-close-batch-modal-btn').click();
      await expectVisible(modal, false, 'the vocab batch modal closes');
      await host.locator('.btn-add-vocab-pair').first().click();
      await expectVisible(modal, true, 'the vocab batch modal reopens');
      await expectVisible(preview, false, 'vocab preview is hidden after reopening');
      await modal.locator('.btn-close-batch-modal-btn').click();
      await page.evaluate(() => { window['toggle-vocabbatchHandle'].dispose?.(); });
    }
    if (groups.includes('media')) {
      await page.route('**/__fixture/silence.wav', route => {
        const rate = 8000, samples = 2400, data = Buffer.alloc(samples, 128);
        const header = Buffer.alloc(44);
        header.write('RIFF', 0); header.writeUInt32LE(36 + samples, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16);
        header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate, 28);
        header.writeUInt16LE(1, 32); header.writeUInt16LE(8, 34); header.write('data', 36); header.writeUInt32LE(samples, 40);
        return route.fulfill({ status: 200, contentType: 'audio/wav', body: Buffer.concat([header, data]) });
      });
      await page.evaluate(port => {
        const host = document.createElement('section'); host.id = 'toggle-media'; document.body.prepend(host);
        host.innerHTML = toggleApp.renderStrictCandidateAudioDock(null, { audioUrl: `http://127.0.0.1:${port}/__fixture/silence.wav`, label: 'Synthetic listening' });
        toggleApp.initStrictCandidateAudioDocks(host);
      }, port);
      const dock = page.locator('#toggle-media .strict-audio-dock');
      const start = dock.locator('.btn-start-listening');
      const live = dock.locator('.audio-live-status');
      const ended = dock.locator('.audio-ended-notice');
      await expectVisible(start, true, 'start button visible initially');
      await expectVisible(live, false, 'live status hidden initially');
      await expectVisible(ended, false, 'ended notice hidden initially');
      await capture('media-initial', dock);
      // Làm chậm phát để chụp trạng thái đang phát trước khi kết thúc.
      await page.evaluate(() => { document.querySelector('#toggle-media audio').playbackRate = 0.1; });
      await start.click();
      await expectVisible(start, false, 'start button hides after starting');
      await expectVisible(live, true, 'live status shows while playing');
      await expectVisible(ended, false, 'ended notice still hidden while playing');
      await capture('media-playing', dock);
      await page.evaluate(() => { document.querySelector('#toggle-media audio').playbackRate = 16; });
      await ended.waitFor({ state: 'visible' });
      await expectVisible(live, false, 'live status hides when playback ends');
      await page.waitForTimeout(100);
      await capture('media-ended', dock);
      await page.evaluate(() => document.querySelector('#toggle-media').remove());
    }
    assert.deepEqual(errors, [], `browser errors at ${viewport.width}`);
    await page.close();
  }
  console.log(`captured to ${artifacts} (${groups.join(',')})`);
  if (importantAudit) importantAudit.write(process.env.IMPORTANT_AUDIT_OUT);
} finally {
  await browser?.close();
  server.kill();
}
