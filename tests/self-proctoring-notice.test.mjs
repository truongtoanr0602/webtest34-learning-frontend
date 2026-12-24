import assert from 'node:assert/strict';
import '../term-tests/webtest-34-demo/exam-guard.js';
import test from 'node:test';

const notice = globalThis.selfProctoringNotice;
const prompt = globalThis.selfProctoringPrompt;
const rule = globalThis.selfProctoringRule;

test('dải đầu bài trước khi rời lần nào: hiện luật và hậu quả', () => {
  assert.deepEqual(notice({ exitLimit: 2, exitCount: 0 }), {
    level: 'info', text: 'Bài tự giám sát: bạn được rời màn hình tối đa 2 lần. Rời quá số lần này, bài thi sẽ tự động nộp theo quy định.'
  });
  assert.deepEqual(notice({ exitLimit: 0, exitCount: 0 }), {
    level: 'danger', text: 'Bài tự giám sát: bạn không được rời màn hình. Rời màn hình, bài thi sẽ tự động nộp theo quy định.'
  });
});

test('dải đầu bài đã rời trong giới hạn: hiện X/N và số lần còn lại', () => {
  assert.deepEqual(notice({ exitLimit: 3, exitCount: 1 }), { level: 'info', text: 'Bạn đã rời 1/3 lần, còn 2 lần.' });
});

test('dải đầu bài hết lượt: cảnh báo đỏ', () => {
  assert.deepEqual(notice({ exitLimit: 2, exitCount: 2 }), {
    level: 'danger', text: 'Bạn đã rời 2/2 lần. Rời thêm 1 lần nữa, bài thi sẽ tự động nộp theo quy định.'
  });
});

test('đã tự nộp: nêu lý do theo quy định', () => {
  assert.deepEqual(notice({ exitLimit: 1, exitCount: 2, autoSubmitted: true }), {
    level: 'submitted', text: 'Bài thi đã được tự động nộp vì bạn rời màn hình quá 1 lần theo quy định.'
  });
});

test('lớp cảnh báo khi rời: lần thứ mấy, còn bao nhiêu lần, hậu quả', () => {
  assert.deepEqual(prompt({ exitLimit: 2, exitCount: 1 }), {
    title: 'Bạn đã rời màn hình thi (lần 1/2)',
    text: 'Bạn còn 1 lần rời màn hình. Nếu rời quá 2 lần, bài thi sẽ tự động nộp theo quy định.'
  });
  assert.deepEqual(prompt({ exitLimit: 2, exitCount: 2 }), {
    title: 'Bạn đã rời màn hình thi (lần 2/2)',
    text: 'Bạn đã dùng hết số lần rời màn hình cho phép. Rời thêm 1 lần nữa, bài thi sẽ tự động nộp theo quy định.'
  });
  assert.match(prompt({ exitLimit: 2, exitCount: 3 }).text, /đang được tự động nộp theo quy định/);
  assert.deepEqual(prompt({ exitLimit: 2, exitCount: 3, autoSubmitted: true }), {
    title: 'Bài thi đã được tự động nộp',
    text: 'Bài thi đã được tự động nộp vì bạn rời màn hình quá 2 lần theo quy định.'
  });
});

test('luật trên màn hình bắt đầu: số lần, những gì bị tính, hậu quả', () => {
  const text = rule(2);
  assert.match(text, /^Bài thi được hệ thống giám sát\. Mọi hành vi trong lúc làm bài đều được ghi lại\. Mọi hành vi gian lận sẽ bị xử lý theo quy định\./);
  assert.match(text, /tối đa 2 lần/);
  assert.match(text, /tab hoặc ứng dụng khác, thu nhỏ cửa sổ, hay bấm ra ngoài trang/);
  assert.match(text, /Rời quá 2 lần, bài thi sẽ tự động nộp theo quy định\.$/);
  assert.match(rule(0), /Bạn không được rời màn hình.*Rời màn hình 1 lần, bài thi sẽ tự động nộp/);
});
