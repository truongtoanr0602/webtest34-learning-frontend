import assert from 'node:assert/strict';
import test from 'node:test';
import { markDraftStartsAtOne, resequenceItemPositions } from '../term-tests/teacher-dashboard/studio/draft-model.js';

// Hai câu, câu đầu điền 12 chỗ trống: mô phỏng đề còn lại sau khi xoá 3 câu đầu (câu đầu đang mang số 4).
const draft = () => ({
  blocks: [{
    blockId: 'b1',
    exercises: [{ exerciseId: 'e1', itemIds: [] }],
    items: [
      { itemVersionId: 'i1', exerciseId: 'e1', position: 4, interactionType: 'short_text', layoutType: 'inline_cloze',
        clozeAnswers: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i + 1), { accepted: ['x'] }])) },
      { itemVersionId: 'i2', exerciseId: 'e1', position: 16, interactionType: 'single_choice' }
    ]
  }],
  gradingKey: { items: {} }
});

test('đề thường: câu đầu mang số > 2 thì giữ làm số bắt đầu (đề cố ý bắt đầu giữa chừng)', () => {
  const d = draft();
  resequenceItemPositions(d);
  assert.deepEqual(d.blocks[0].items.map(i => i.position), [4, 16]);
});

test('"Đánh số lại từ Câu 1": đánh lại toàn đề từ Câu 1, câu sau nối theo số chỗ trống', () => {
  const d = draft();
  resequenceItemPositions(d, { forceStartAtOne: true });
  assert.deepEqual(d.blocks[0].items.map(i => i.position), [1, 13]);
});

test('đề thi lại luôn đánh số từ Câu 1 sau mọi thao tác', () => {
  const d = draft();
  markDraftStartsAtOne(d);
  resequenceItemPositions(d);
  assert.deepEqual(d.blocks[0].items.map(i => i.position), [1, 13]);
  // Tuỳ chọn tường minh vẫn được ưu tiên.
  const other = draft();
  markDraftStartsAtOne(other);
  other.blocks[0].items[0].position = 51;
  resequenceItemPositions(other, { forceStartAtOne: false });
  assert.deepEqual(other.blocks[0].items.map(i => i.position), [51, 63]);
});
