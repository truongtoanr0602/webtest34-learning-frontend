import assert from 'node:assert/strict';
import '../term-tests/webtest-34-demo/exam-guard.js';
import test from 'node:test';

const notice = globalThis.selfProctoringNotice;
const prompt = globalThis.selfProctoringPrompt;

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

test('khung Quy định làm bài: Tự giám sát nêu giám sát, số lần được rời và tự nộp', () => {
  const items = globalThis.examRules({ mode: 'self', exitLimit: 2 });
  assert.equal(items.length, 3);
  assert.equal(items[0], 'Bài thi được hệ thống giám sát. Mọi hành vi trong lúc làm bài đều được ghi lại. Mọi hành vi gian lận sẽ bị xử lý theo quy định.');
  assert.match(items[1], /tối đa <strong>2 lần<\/strong>\. Chuyển tab hoặc ứng dụng khác, thu nhỏ cửa sổ, hay bấm ra ngoài trang/);
  assert.equal(items[2], 'Rời quá <strong>2 lần</strong>, bài thi sẽ tự động nộp theo quy định.');
  const none = globalThis.examRules({ mode: 'self', exitLimit: 0 });
  assert.match(none[1], /<strong>không được rời màn hình<\/strong>/);
  assert.match(none[2], /Rời màn hình <strong>1 lần<\/strong>, bài thi sẽ tự động nộp/);
});

test('khung Quy định làm bài: Thi tập trung nêu toàn màn hình, giám sát viên được báo, giữ trang mở', () => {
  const items = globalThis.examRules({ mode: 'exam' });
  assert.equal(items.length, 3);
  assert.match(items[0], /^Bài thi được hệ thống giám sát\./);
  assert.match(items[1], /toàn màn hình.*giám sát viên sẽ được báo ngay/);
  assert.equal(items[2], 'Giữ trang bài thi mở cho đến khi nộp bài.');
});

test('khung Quy định làm bài: thiết bị cảm ứng thêm ý không chuyển ứng dụng, không khoá màn hình', () => {
  assert.equal(globalThis.examRules({ mode: 'exam', touch: true }).length, 4);
  assert.match(globalThis.examRules({ mode: 'self', exitLimit: 1, touch: true }).at(-1), /không chuyển sang ứng dụng khác và không khoá màn hình/);
});
