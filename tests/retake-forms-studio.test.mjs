import assert from 'node:assert/strict';
import test from 'node:test';
import { courseCodeForStudio, retakeDraftBody, retakeFormStatusLabel, retakeFormsSectionHtml, retakeStudioFormsPath } from '../term-tests/teacher-dashboard/studio/retake-forms.js';

test('khối Test Studio sang mã khối bài được giao', () => {
  assert.deepEqual([1, 2, 3, '2', undefined].map(courseCodeForStudio), ['03', '34', '45', '34', '34']);
  assert.equal(retakeStudioFormsPath('45'), '/api/teacher/retake-forms?courseCode=45&scope=studio');
});

test('bản nháp đề thi lại luôn mang mục đích retake và kiểm tra tên, thời lượng', () => {
  assert.deepEqual(retakeDraftBody({ courseId: 3, title: '  Term test 1 – Thi lại  ', durationMinutes: '45' }),
    { ok: true, body: { courseId: 3, title: 'Term test 1 – Thi lại', durationMinutes: 45, purpose: 'retake' } });
  assert.equal(retakeDraftBody({ courseId: 3, title: ' ', durationMinutes: 45 }).ok, false);
  assert.equal(retakeDraftBody({ courseId: 3, title: 'x', durationMinutes: 0 }).ok, false);
  assert.equal(retakeDraftBody({ courseId: 3, title: 'x', durationMinutes: 'abc' }).ok, false);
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
