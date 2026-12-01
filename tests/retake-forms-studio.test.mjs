import assert from 'node:assert/strict';
import test from 'node:test';
import { courseCodeForStudio, retakeDraftBody, retakeFormStatusLabel, retakeFormsSectionHtml, retakeStudioFormsPath, retakeTestOptions } from '../term-tests/teacher-dashboard/studio/retake-forms.js';

test('khối Test Studio sang mã khối bài được giao', () => {
  assert.deepEqual([1, 2, 3, '2', undefined].map(courseCodeForStudio), ['03', '34', '45', '34', '34']);
  assert.equal(retakeStudioFormsPath('45'), '/api/teacher/retake-forms?courseCode=45&scope=studio');
});

test('bản nháp đề thi lại mang mục đích retake, bài test được thay thế, và kiểm tra tên, thời lượng', () => {
  assert.deepEqual(retakeDraftBody({ courseId: 3, retakeTestKey: '45-t1', title: '  Term test 1 – Thi lại  ', durationMinutes: '45' }),
    { ok: true, body: { courseId: 3, title: 'Term test 1 – Thi lại', durationMinutes: 45, purpose: 'retake', retakeTestKey: '45-t1' } });
  assert.deepEqual(retakeDraftBody({ courseId: 3, title: 'x', durationMinutes: 45 }), { ok: false, error: 'Hãy chọn bài test mà đề thi lại này thay thế.' });
  assert.equal(retakeDraftBody({ courseId: 3, retakeTestKey: 'k', title: ' ', durationMinutes: 45 }).ok, false);
  assert.equal(retakeDraftBody({ courseId: 3, retakeTestKey: 'k', title: 'x', durationMinutes: 0 }).ok, false);
  assert.equal(retakeDraftBody({ courseId: 3, retakeTestKey: 'k', title: 'x', durationMinutes: 'abc' }).ok, false);
});

test('chọn bài test: chỉ bài đã phát hành trong lộ trình, theo thứ tự buổi; bài đã có đề thi lại bị khóa', () => {
  const catalog = [
    { testKey: 't2', title: 'Test 2', status: 'published', sessionNumber: 2 },
    { testKey: 't1', title: 'Test 1', status: 'published', sessionNumber: 1 },
    { testKey: 'd', title: 'Nháp', status: 'draft', sessionNumber: 3 }
  ];
  assert.deepEqual(retakeTestOptions(catalog, [{ formVersionId: 'f', title: 'Đề thi lại T1', testKey: 't1' }]),
    [{ testKey: 't1', title: 'Test 1', takenBy: 'Đề thi lại T1' }, { testKey: 't2', title: 'Test 2', takenBy: null }]);
  const html = retakeFormsSectionHtml([{ formVersionId: 'f', title: 'Đề thi lại T1', testKey: 't1', testTitle: 'Test 1', status: 'draft' }], '34', catalog);
  assert.match(html, /<option value="t1" disabled>Test 1 \(đã có đề thi lại\)<\/option>/);
  assert.match(html, /<option value="t2">Test 2<\/option>/);
  assert.match(html, /<td>Test 1<\/td>/);
});

test('danh sách: nhãn trạng thái, không cho xóa đề đang dùng, thoát HTML trong tên đề', () => {
  assert.equal(retakeFormStatusLabel('draft'), 'Bản nháp');
  assert.equal(retakeFormStatusLabel('published'), 'Đã phát hành');
  const html = retakeFormsSectionHtml([
    { formVersionId: 'f1', title: '<b>Đề A</b>', status: 'draft', usedInSession: false },
    { formVersionId: 'f2', title: 'Đề B', status: 'published', usedInSession: true, version: 2 }
  ], '34');
  assert.match(html, /Đề thi lại · Khối 34/);
  assert.match(html, /&lt;b&gt;Đề A&lt;\/b&gt;/);
  assert.match(html, /data-retake-form-delete="f1"/);
  assert.doesNotMatch(html, /data-retake-form-delete="f2"/);
  assert.match(html, /Đang dùng trong buổi thi lại/);
  assert.match(retakeFormsSectionHtml([], '03'), /Chưa có đề thi lại cho khối này/);
});
