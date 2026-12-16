import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSpeakingInput, speakingInputValue, speakingCellText, liveSpeakingPath, LIVE_SPEAKING_REASON } from '../term-tests/teacher-dashboard/results/live-speaking.js';

// 34 Phase 2 Test 1/2: Speaking 10 điểm giáo viên chấm trực tiếp, nhập ngay trong bảng "Chấm điểm & Đánh giá".
test('đọc ô nhập Speaking: số 0–10 bước 0,5 (chấp nhận dấu phẩy), V/Vắng, để trống là xoá', () => {
  assert.deepEqual(parseSpeakingInput('7.5'), { score: 7.5 });
  assert.deepEqual(parseSpeakingInput(' 7,5 '), { score: 7.5 });
  assert.deepEqual(parseSpeakingInput('10'), { score: 10 });
  assert.deepEqual(parseSpeakingInput('0'), { score: 0 });
  assert.deepEqual(parseSpeakingInput('v'), { absent: true });
  assert.deepEqual(parseSpeakingInput('Vắng'), { absent: true });
  assert.deepEqual(parseSpeakingInput(''), { score: null });
  for (const bad of ['7.3', '-1', '10.5', 'abc', '7..5', '1e1']) assert.equal(parseSpeakingInput(bad), null, bad);
});

test('giá trị hiển thị trong ô và khi chỉ xem', () => {
  assert.equal(speakingInputValue({ earned: 7.5, absent: false }), '7.5');
  assert.equal(speakingInputValue({ earned: 0, absent: true }), 'Vắng');
  assert.equal(speakingInputValue(null), '');
  assert.equal(speakingCellText({ earned: 7.5, maximum: 10, absent: false }), '7.5/10');
  assert.equal(speakingCellText({ earned: 0, maximum: 10, absent: true }), 'Vắng');
  assert.equal(speakingCellText(null), '—');
});

test('đường dẫn API và nhãn lý do chặn Portal', () => {
  assert.equal(liveSpeakingPath('101', 'a b', 'c'), '/api/teacher/classes/101/assignments/a%20b/attempts/c/live-speaking');
  assert.equal(LIVE_SPEAKING_REASON, 'Chưa nhập điểm Speaking');
});

test('học viên: banner kết quả có dòng Speaking khi đã công bố', async () => {
  const { studentResultsBodyHtml } = await import('../term-tests/webtest-34-demo/candidate/result-view.js');
  const base = { gradingStatus: 'complete', summary: { scoreEarned: 80, maxScore: 100, scoreFinal: true }, items: [] };
  assert.match(studentResultsBodyHtml({ result: { ...base, liveSpeaking: { maximum: 10, score: 8, absent: false } } }), /Speaking \(giáo viên chấm trực tiếp\): <strong>8\/10đ<\/strong>/);
  assert.match(studentResultsBodyHtml({ result: { ...base, liveSpeaking: { maximum: 10, score: null, absent: true } } }), /<strong>Vắng<\/strong>/);
  assert.doesNotMatch(studentResultsBodyHtml({ result: base }), /Speaking/);
});
