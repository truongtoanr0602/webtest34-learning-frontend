import test from 'node:test';
import assert from 'node:assert/strict';
import { classAssignmentsPath } from '../term-tests/teacher-dashboard/shell/assignments-loader.js';

test('danh sách bài của lớp không xin bài thi lại khi không chọn bài', () => {
  assert.equal(classAssignmentsPath('1272'), '/api/teacher/classes/1272/assignments');
});

test('mở đích danh một bài (link từ Buổi thi lại) thì gửi include', () => {
  assert.equal(
    classAssignmentsPath('1272', '33333333-3333-4333-8333-333333333333'),
    '/api/teacher/classes/1272/assignments?include=33333333-3333-4333-8333-333333333333'
  );
});
