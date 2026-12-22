// Smoke không gian làm bài trên máy tính: giao diện phủ hết bề ngang, thu gọn cột phải, gập thẻ, Reading chia đôi kéo được.
// Chạy tay: PLAYWRIGHT_MODULE=<đường dẫn playwright index.mjs> [SMOKE_SHOTS=<thư mục ảnh>] node tests/browser/candidate-workspace-smoke.mjs
// Không nằm trong `npm test`. Dùng chung đề và API giả lập với candidate-mobile-smoke.mjs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { smokeServerArgs } from './helpers/smoke-server.mjs';
import { openExamShell } from './candidate-mobile-smoke.mjs';

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const root = fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.SMOKE_PORT) || 18322;
const shots = process.env.SMOKE_SHOTS || '';
if (shots) mkdirSync(shots, { recursive: true });

const VIEWPORTS = [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }];
const box = (page, selector) => page.locator(selector).first().boundingBox();
const asideState = page => page.evaluate(() => document.querySelector('.cbt-exam-shell').dataset.aside);
const goToSection = (page, index) => page.evaluate(i => document.querySelectorAll('.cbt-nav-pill')[i].click(), index);
const shot = async (page, vp, name) => {
  if (!shots) return;
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: path.join(shots, `${vp.width}-${name}.png`), animations: 'disabled', caret: 'hide' });
};
const savedPrefs = page => page.evaluate(() => JSON.parse(localStorage.getItem('izone_cbt_workspace_s1') || 'null'));

async function checkViewport(browser, vp) {
  const page = await openExamShell(browser, vp);
  const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);

  // 1. Phủ hết bề ngang: chỉ còn đệm 16px hai bên.
  const layout = await box(page, '.cbt-exam-layout');
  assert.ok(layout.x <= 17, `lề trái ${layout.x}px ở ${vp.width}px`);
  assert.ok(clientWidth - (layout.x + layout.width) <= 17, `lề phải ${clientWidth - layout.x - layout.width}px ở ${vp.width}px`);
  const topbar = await box(page, '.cbt-topbar-inner');
  assert.ok(topbar.x <= 1 && clientWidth - (topbar.x + topbar.width) <= 1, `thanh trên chưa phủ hết bề ngang ở ${vp.width}px`);
  assert.equal(await asideState(page), 'open');
  const mainOpen = (await box(page, '#examMainViewport')).width;
  assert.ok(Math.abs((await box(page, '.cbt-side-panel')).width - 280) <= 1, 'cột phải không rộng 280px');
  await shot(page, vp, '1-cot-mo');

  // Cột phải hiện đủ mọi thẻ, không có thanh cuộn riêng, và bám theo khi cuộn bài.
  const sideBox = () => page.evaluate(() => {
    const side = document.querySelector('#examSidePanelContainer');
    const cards = [...side.querySelectorAll('.cbt-panel-card')];
    return {
      side: side.getBoundingClientRect().toJSON(),
      innerScroll: side.scrollHeight - side.clientHeight,
      lastBottom: cards.at(-1).getBoundingClientRect().bottom,
      topbarBottom: document.querySelector('.cbt-topbar').getBoundingClientRect().bottom,
    };
  });
  const scrollPage = async top => {
    await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), top);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  };
  await page.evaluate(() => {
    const filler = document.createElement('div');
    filler.id = 'smokeScrollFiller';
    filler.style.height = '3000px';
    document.querySelector('#examMainViewport').append(filler);
  });
  const atTop = await sideBox();
  assert.ok(atTop.innerScroll <= 1, `cột phải còn thanh cuộn riêng (${atTop.innerScroll}px)`);
  const tall = atTop.side.height > vp.height - atTop.topbarBottom - 24;
  // Cuộn xuống từng nấc: cột trôi theo tới khi lộ hết thẻ cuối rồi bám.
  for (const y of [200, 600, 1500]) await scrollPage(y);
  const down = await sideBox();
  assert.ok(down.lastBottom <= vp.height + 1, `thẻ cuối bị che khi cuộn xuống (đáy ${down.lastBottom}, màn ${vp.height})`);
  if (tall) {
    assert.ok(Math.abs(down.side.bottom - (vp.height - 12)) <= 2, `cột cao chưa bám ở đáy màn (đáy ${down.side.bottom})`);
    // Cuộn ngược lên: cột trôi về, đầu cột lại nằm dưới thanh trên.
    for (const y of [1400, 1200, 1000]) await scrollPage(y);
    const up = await sideBox();
    assert.ok(Math.abs(up.side.top - (up.topbarBottom + 12)) <= 2, `cuộn lên nhưng đầu cột chưa về dưới thanh trên (top ${up.side.top})`);
  } else {
    assert.ok(Math.abs(down.side.top - (down.topbarBottom + 12)) <= 2, `cột phải không bám dưới thanh trên (top ${down.side.top})`);
  }
  await page.evaluate(() => document.querySelector('#smokeScrollFiller').remove());
  await scrollPage(0);

  // 2. Thu gọn cột phải: dải hẹp 56px, vùng làm bài rộng thêm.
  await page.click('.cbt-aside-collapse');
  assert.equal(await asideState(page), 'collapsed');
  assert.ok(await page.locator('.cbt-aside-rail').isVisible(), 'không thấy dải hẹp');
  assert.ok(!(await page.locator('.cbt-qnav-card').isVisible()), 'bảng câu hỏi vẫn hiện khi đã thu gọn');
  assert.ok(Math.abs((await box(page, '.cbt-aside-rail')).width - 56) <= 1, 'dải hẹp không rộng 56px');
  assert.ok((await box(page, '#examMainViewport')).width - mainOpen >= 200, 'vùng làm bài không rộng thêm khi thu gọn');
  assert.match(await page.locator('#cbtRailCount').innerText(), /^0\/\d+$/);
  assert.equal((await savedPrefs(page)).asideCollapsed, true, 'không lưu trạng thái thu gọn');
  await shot(page, vp, '2-cot-thu');

  // Trả lời một câu: số trên dải hẹp cập nhật.
  await page.locator('#sim-block-0 input[type="radio"]').first().check({ force: true });
  await page.waitForFunction(() => /^1\//.test(document.querySelector('#cbtRailCount').textContent));

  // 3. Bấm dải hẹp mở lại; gập riêng thẻ Tiến độ.
  await page.click('.cbt-aside-rail');
  assert.equal(await asideState(page), 'open');
  await page.click('[data-card-toggle="progress"]');
  assert.ok(!(await page.locator('.cbt-progress-track').isVisible()), 'thẻ Tiến độ chưa gập');
  assert.ok(await page.locator('#progressRatioDisplay').isVisible(), 'gập thẻ mà mất số tiến độ ở đầu thẻ');
  assert.ok(await page.locator('.cbt-qnav-legend').isVisible(), 'gập thẻ Tiến độ làm ẩn Bảng câu hỏi');
  assert.deepEqual((await savedPrefs(page)).cards, { progress: true, qnav: false });
  await page.click('[data-card-toggle="progress"]');

  // 4. Vào Reading chia đôi (Phần D): tự thu cột phải, hai nửa bằng nhau.
  await goToSection(page, 3);
  assert.equal(await asideState(page), 'collapsed', 'Reading chia đôi không tự thu cột phải');
  const reading = await box(page, '#sim-block-3 .cbt-reading-col');
  const questions = await box(page, '#sim-block-3 .cbt-matching-col');
  assert.ok(Math.abs(reading.width - questions.width) <= 2, `chia đôi lệch ${reading.width} / ${questions.width}`);
  const viewportWidth = (await box(page, '#examMainViewport')).width;
  assert.ok(reading.width >= (viewportWidth - 16) / 2 - 40, `nửa bài đọc chỉ rộng ${reading.width}px / vùng làm bài ${viewportWidth}px ở ${vp.width}px`);
  await shot(page, vp, '3-reading-chia-doi');

  // Kéo thanh giữa ra mép trái: dừng ở 35%. Bấm đúp về 50/50. Mũi tên phải: 52%.
  const pane = await box(page, '#sim-block-3 .cbt-split-pane');
  const divider = await box(page, '#sim-block-3 .cbt-split-divider');
  await page.mouse.move(divider.x + divider.width / 2, divider.y + 40);
  await page.mouse.down();
  await page.mouse.move(pane.x + 20, divider.y + 40, { steps: 5 });
  await page.mouse.up();
  const dragged = await box(page, '#sim-block-3 .cbt-reading-col');
  assert.ok(Math.abs(dragged.width / (pane.width - 16) - 0.35) <= 0.01, `kéo không dừng ở 35% (${dragged.width}/${pane.width})`);
  assert.equal((await savedPrefs(page)).splitRatio, 0.35);
  await page.dblclick('#sim-block-3 .cbt-split-divider');
  assert.equal(await page.getAttribute('#sim-block-3 .cbt-split-divider', 'aria-valuenow'), '50');
  await page.focus('#sim-block-3 .cbt-split-divider');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getAttribute('#sim-block-3 .cbt-split-divider', 'aria-valuenow'), '52');
  await page.keyboard.press('Home');

  // 5. Mở lại trong Reading chỉ có hiệu lực trong phần đó; rời phần thì về lựa chọn của học viên (đang mở).
  await page.click('.cbt-aside-rail');
  assert.equal(await asideState(page), 'open');
  assert.equal((await savedPrefs(page)).asideCollapsed, false, 'mở lại trong Reading ghi đè lựa chọn đã lưu');
  await goToSection(page, 0);
  assert.equal(await asideState(page), 'open');
  await goToSection(page, 3);
  assert.equal(await asideState(page), 'collapsed', 'quay lại Reading không tự thu nữa');

  assert.deepEqual(page.errors, [], `lỗi trang ở ${vp.width}px`);
  await page.close();
}

const child = spawn(process.execPath, smokeServerArgs(port), { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
let browser;
try {
  await new Promise((resolve, reject) => {
    child.stdout.on('data', resolve);
    child.on('error', reject);
    setTimeout(resolve, 1500);
  });
  browser = await chromium.launch();
  for (const vp of VIEWPORTS) await checkViewport(browser, vp);
  console.log('candidate-workspace-smoke: OK');
} finally {
  await browser?.close();
  child.kill();
}
