import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseExitLimit, retakeConfirmCopy } from '../term-tests/teacher-dashboard/retake/model.js';

test('số lần rời màn hình: số nguyên 0–50, sai thì trả thông báo lỗi', () => {
  assert.deepEqual(parseExitLimit('2'), { ok: true, value: 2 });
  assert.deepEqual(parseExitLimit(' 0 '), { ok: true, value: 0 });
  assert.deepEqual(parseExitLimit('50'), { ok: true, value: 50 });
  for (const bad of ['', '51', '-1', '1.5', 'abc', null, undefined]) {
    const result = parseExitLimit(bad);
    assert.equal(result.ok, false, String(bad));
    assert.match(result.message, /0 đến 50/);
  }
});

test('nội dung hộp thoại xác nhận theo từng thao tác; xoá và đóng buổi là nguy hiểm', () => {
  const close = retakeConfirmCopy('close');
  assert.equal(close.tone, 'danger');
  assert.equal(close.confirmLabel, 'Đóng buổi');
  assert.match(close.message, /không bắt đầu được lần làm mới/);
  assert.equal(retakeConfirmCopy('remove', { name: 'Học Viên A' }).tone, 'danger');
  assert.match(retakeConfirmCopy('remove', { name: 'Học Viên A' }).message, /Học Viên A/);
  assert.match(retakeConfirmCopy('changeType', { name: 'Học Viên A', to: 'nang_diem' }).title, /Thi nâng điểm/);
  assert.equal(retakeConfirmCopy('start').tone, 'primary');
  const self = retakeConfirmCopy('selfProctoring');
  assert.deepEqual([self.input?.label, self.input?.value], ['Số lần rời màn hình cho phép (0–50)', '2']);
  const imp = retakeConfirmCopy('import', { count: 12, skipped: 3 });
  assert.match(imp.title, /Thêm 12 học viên/);
  assert.match(imp.message, /3 dòng/);
  for (const kind of ['close', 'remove', 'changeType', 'start', 'selfProctoring', 'import']) {
    const copy = retakeConfirmCopy(kind, { name: 'A', to: 'thi_bu' });
    assert.ok(copy.title && copy.message && copy.confirmLabel, kind);
  }
});

test('trang Buổi thi lại không còn dùng confirm()/prompt()/alert() của trình duyệt', () => {
  const source = readFileSync(new URL('../term-tests/teacher-dashboard/retake/page.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /(^|[^.\w])(confirm|prompt|alert)\(/m);
});

test('xoá buổi đã đóng: nguy hiểm; nêu rõ số bài làm và việc không còn xem theo buổi trên giao diện', () => {
  const empty = retakeConfirmCopy('deleteSession', { count: 0 });
  assert.equal(empty.tone, 'danger');
  assert.equal(empty.confirmLabel, 'Xoá buổi');
  assert.match(empty.message, /chưa có bài làm nào/);
  const withWork = retakeConfirmCopy('deleteSession', { count: 8 });
  assert.match(withWork.message, /8 bài làm/);
  assert.match(withWork.message, /không còn xem được trên giao diện/);
  assert.match(withWork.message, /Portal/);
});
