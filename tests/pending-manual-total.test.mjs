import assert from 'node:assert/strict';
import test from 'node:test';
import { pendingManualTotal, pendingManualEditsLabel } from '../term-tests/teacher-dashboard/results/presentation.js';

// Điểm sửa được tự lưu nháp; tổng chính thức chỉ đổi khi bấm "Hoàn tất chấm".
// Màn chi tiết hiện tổng tạm tính theo điểm đang sửa để giáo viên thấy ngay và nhớ hoàn tất.
const total = { earned: 12, maximum: 20, status: 'final' };
const items = [
  { itemVersionId: 'a', scoreEarned: 8, maxScore: 10, draftScore: null },
  { itemVersionId: 'b', scoreEarned: 4, maxScore: 10, draftScore: null }
];

test('không có điểm sửa khác điểm chính thức thì không có tổng tạm tính', () => {
  assert.equal(pendingManualTotal(items, total), null);
  assert.equal(pendingManualTotal([{ ...items[0], draftScore: 8 }, items[1]], total), null);
});

test('tổng tạm tính cộng chênh lệch của các câu đã sửa', () => {
  const result = pendingManualTotal([{ ...items[0], draftScore: 9.5 }, { ...items[1], draftScore: 1.25 }], total);
  assert.deepEqual(result, { earned: 10.75, maximum: 20, changedCount: 2, officialEarned: 12 });
});

test('chưa có tổng chính thức thì cộng điểm từng câu', () => {
  const result = pendingManualTotal([{ ...items[0], draftScore: 10 }, items[1]], null);
  assert.deepEqual(result, { earned: 14, maximum: 20, changedCount: 1, officialEarned: null });
});

test('nhãn trong danh sách kết quả', () => {
  assert.equal(pendingManualEditsLabel(0), '');
  assert.equal(pendingManualEditsLabel(undefined), '');
  assert.equal(pendingManualEditsLabel(3), 'Có 3 câu sửa điểm chưa hoàn tất chấm');
});
