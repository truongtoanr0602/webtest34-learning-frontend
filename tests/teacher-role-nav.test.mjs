// "Quản lý bài thi" chỉ dành cho Lead Khối và Admin/QM (backend đã chặn giáo viên: 403 ở danh mục, tạo, sửa, phát hành đề).
// Giao diện ẩn mục menu với giáo viên và đưa đường vào thẳng #test-studio về Dashboard.
// Việc ẩn mục menu trên trình duyệt thật: tests/browser/teacher-role-tooltip-smoke.mjs (fixture DOM ở đây không có querySelectorAll).
import { createDOMFixture } from './helpers/dashboard-fixture.mjs';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountDashboard } from '../term-tests/teacher-dashboard/shell/dashboard.js';
import { canManageTests } from '../term-tests/teacher-dashboard/results/presentation.js';

const flushReads = () => new Promise(resolve => setImmediate(resolve));
const jsonResponse = payload => ({ ok: true, status: 200, json: async () => payload });
const html = readFileSync(new URL('../term-tests/teacher-dashboard/index.html', import.meta.url), 'utf8');

test('chỉ Lead Khối và Admin quản lý bài thi', () => {
  assert.equal(canManageTests('admin'), true);
  assert.equal(canManageTests('lead'), true);
  assert.equal(canManageTests('teacher'), false);
  assert.equal(canManageTests(undefined), false);
});

test('mục "Quản lý bài thi" ẩn sẵn trong HTML cho tới khi biết vai trò (không nháy với giáo viên)', () => {
  assert.match(html, /<a href="#test-studio" class="nav-item"[^>]*\bdata-author-only\b[^>]*\bhidden\b[^>]*>Quản lý bài thi<\/a>/);
});

async function mountAs(t, role) {
  const { document, get } = createDOMFixture(t);
  const savedStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  globalThis.sessionStorage = { getItem: key => key === 'izone_teacher_token' ? 'synthetic-token' : null, setItem() {}, removeItem() {} };
  t.after(() => {
    if (savedStorage) Object.defineProperty(globalThis, 'sessionStorage', savedStorage);
    else delete globalThis.sessionStorage;
  });
  const calls = { catalog: 0 };
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).includes('/course-test-catalog')) { calls.catalog++; return jsonResponse({ catalog: [] }); }
    if (String(url).includes('/auth/me')) return jsonResponse({ teacher: { name: 'Synthetic', email: 'x@example.test', role } });
    return jsonResponse({ classes: [], assignments: [] });
  });
  const handle = mountDashboard(document);
  t.after(() => handle.dispose());
  await flushReads();
  return { document, get, calls };
}

test('giáo viên: vào thẳng #test-studio thì về Dashboard, không gọi danh mục đề', async t => {
  const { document, calls } = await mountAs(t, 'teacher');
  document.defaultView.location.hash = '#test-studio';
  document.defaultView.dispatchEvent(new Event('hashchange'));
  await flushReads();
  assert.equal(document.defaultView.location.hash, '#dashboard');
  assert.equal(calls.catalog, 0);
});

test('Lead Khối: mở được danh mục đề', async t => {
  const { document, calls } = await mountAs(t, 'lead');
  document.defaultView.location.hash = '#test-studio';
  document.defaultView.dispatchEvent(new Event('hashchange'));
  await flushReads();
  assert.equal(document.defaultView.location.hash, '#test-studio');
  assert.equal(calls.catalog, 1);
});
