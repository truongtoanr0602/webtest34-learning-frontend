import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRetakeRows, retakeRowState, retakeStats, matchesRetakeFilter, pushGroups, sessionProgress, retakePaths
} from '../term-tests/teacher-dashboard/retake/model.js';

const final = { earned: 78, maximum: 100, status: 'final' };

test('trạng thái dòng: từ kết quả bài làm, rồi từ xem trước Portal', () => {
  const st = (result, preview, extra = {}) => retakeRowState({ result, preview, ...extra });
  assert.equal(st(null, null).key, 'todo');
  assert.equal(st({ status: 'not_started' }, null).key, 'todo');
  assert.equal(st({ status: 'in_progress' }, null).key, 'doing');
  assert.equal(st({ status: 'review_required' }, null).key, 'submitted');
  assert.equal(st({ status: 'complete', total: { ...final, status: 'provisional' } }, null).key, 'submitted');
  const graded = st({ status: 'complete', total: final }, null);
  assert.deepEqual([graded.key, graded.selectable], ['graded', false], 'chưa tải Portal thì chưa chọn được');
  assert.deepEqual([st({ status: 'complete', total: final }, { status: 'ready' }).key, st({ status: 'complete', total: final }, { status: 'ready' }).selectable], ['graded', true]);
  const unlinked = st({ status: 'complete', total: final }, { status: 'blocked', reason: 'link_missing' });
  assert.deepEqual([unlinked.key, unlinked.selectable], ['graded', true], 'chưa gắn cột vẫn đẩy được: gắn tự động khi đẩy');
  assert.equal(st({ status: 'complete', total: final }, { status: 'matched' }).key, 'pushed');
  const noOriginal = st({ status: 'complete', total: final }, { status: 'blocked', reason: 'portal_original_missing' });
  assert.deepEqual([noOriginal.key, noOriginal.selectable], ['error', false]);
  assert.match(noOriginal.reason, /Chưa có điểm gốc/);
  assert.match(st({ status: 'complete', total: final }, { status: 'mismatch', portalScore: 55 }).reason, /Portal đang có 55/);
});

test('nhãn Vắng: buổi đã đóng hoặc quá hạn mà chưa nộp', () => {
  const now = Date.parse('2026-12-06T06:00:00Z');
  assert.equal(retakeRowState({ result: null, sessionClosed: true }).absent, true);
  assert.equal(retakeRowState({ result: { status: 'in_progress' }, closesAt: '2026-12-06T05:00:00Z', now }).absent, true);
  assert.equal(retakeRowState({ result: { status: 'in_progress' }, closesAt: '2026-12-06T07:00:00Z', now }).absent, false);
  assert.equal(retakeRowState({ result: { status: 'review_required' }, sessionClosed: true }).absent, false);
});

test('gộp dòng theo entryId: cùng học viên ở hai bài trong một buổi là hai dòng', () => {
  const students = [
    { entryId: 'e1', studentRef: 's1', name: 'An', retakeAssignmentId: 'a1', classId: '1272', retakeType: 'thi_bu', hasAttempt: true },
    { entryId: 'e2', studentRef: 's1', name: 'An', retakeAssignmentId: 'a2', classId: '1272', retakeType: 'nang_diem', scoreCap: 60, hasAttempt: false }
  ];
  const results = [
    { ok: true, assignmentId: 'a1', results: { students: [{ studentRef: 's1', status: 'complete', total: final, attemptId: 't1', email: 'an@x.test' }] } },
    { ok: true, assignmentId: 'a2', results: { students: [{ studentRef: 's1', status: 'not_started', total: null }] } }
  ];
  const previews = new Map([['a1', { rows: [{ studentRef: 's1', status: 'ready', convertedScore: 78 }] }]]);
  const rows = buildRetakeRows(students, results, previews, { status: 'open' });
  assert.deepEqual(rows.map(r => [r.entryId, r.state.key, r.attemptId, r.preview?.convertedScore ?? null]), [['e1', 'graded', 't1', 78], ['e2', 'todo', null, null]]);
  assert.equal(rows[0].email, 'an@x.test');
});

test('thanh tiến độ và lọc', () => {
  const rows = ['todo', 'doing', 'submitted', 'graded', 'graded', 'pushed', 'error'].map((key, i) => ({ entryId: `e${i}`, state: { key } }));
  assert.deepEqual(retakeStats(rows), { all: 7, submitted: 1, notSubmitted: 2, toPush: 2, error: 1 });
  assert.equal(rows.filter(r => matchesRetakeFilter(r, 'notSubmitted')).length, 2);
  assert.equal(rows.filter(r => matchesRetakeFilter(r, '')).length, 7);
});

test('đẩy Portal theo lô: gom theo bài được giao, giữ studentRef', () => {
  const rows = [
    { entryId: 'e1', studentRef: 's1', retakeAssignmentId: 'a1', classId: '1272' },
    { entryId: 'e2', studentRef: 's2', retakeAssignmentId: 'a1', classId: '1272' },
    { entryId: 'e3', studentRef: 's1', retakeAssignmentId: 'a2', classId: '1281' }
  ];
  assert.deepEqual(pushGroups(rows, new Set(['e1', 'e2', 'e3'])).map(g => [g.assignmentId, g.classId, g.refs]), [['a1', '1272', ['s1', 's2']], ['a2', '1281', ['s1']]]);
  assert.deepEqual(pushGroups(rows, new Set(['e3'])).map(g => g.assignmentId), ['a2']);
});

test('tiến độ thẻ buổi và đường dẫn API mới', () => {
  assert.deepEqual(sessionProgress({ studentCount: 6, submittedCount: 4, syncedCount: 2 }), { total: 6, synced: 2, submittedOnly: 2, waiting: 2, text: '2 chưa nộp · 2 chờ đẩy Portal · đã đẩy 2/6' });
  assert.equal(sessionProgress({ studentCount: 0 }).text, 'Chưa có học viên');
  assert.equal(sessionProgress({ studentCount: 3, submittedCount: 3, syncedCount: 3 }).text, 'Đã đẩy Portal đủ 3/3');
  assert.equal(retakePaths.searchStudents('an b'), '/api/teacher/retake-students?q=an%20b');
  assert.equal(retakePaths.studentOptions('s', '1272', 'r'), '/api/teacher/retake-sessions/s/student-options?classId=1272&studentRef=r');
  assert.equal(retakePaths.changeType('s', 'e'), '/api/teacher/retake-sessions/s/students/e/type');
});

test('lý do cột Portal trong hộp thoại Đẩy điểm', async () => {
  const { portalColumnHint } = await import('../term-tests/teacher-dashboard/retake/model.js');
  const candidates = [{ portalClassTestId: 601, name: 'Test 1' }, { portalClassTestId: 606, name: 'Test 6' }];
  const peers = { candidates, suggested: candidates[1], suggestionSource: { kind: 'peers', classes: 5 }, peerTests: [{ ...candidates[1], classes: 5 }] };
  assert.deepEqual(portalColumnHint(peers, 606), { text: 'Theo 5 lớp khác đã gắn bài này. Sẽ gắn khi xác nhận.', tone: '' });
  assert.deepEqual(portalColumnHint({ ...peers, suggestionSource: { kind: 'name' } }, 606), { text: 'Trùng tên "Test 6". Sẽ gắn khi xác nhận.', tone: '' });
  const wrong = portalColumnHint({ ...peers, linkedPortalClassTestId: 601 }, 601);
  assert.equal(wrong.tone, 'warn', 'cột đang gắn lệch với các lớp khác (ca IC2317)');
  assert.match(wrong.text, /Đang gắn cột "Test 1", nhưng 5 lớp khác gắn bài này vào cột "Test 6"/);
  assert.deepEqual(portalColumnHint({ ...peers, linkedPortalClassTestId: 606 }, 606), { text: 'Đã gắn cột "Test 6".', tone: '' });
  assert.equal(portalColumnHint({ ...peers, linkedPortalClassTestId: 601 }, 606).text, 'Theo 5 lớp khác đã gắn bài này. Sẽ gắn khi xác nhận.');
  const disagree = portalColumnHint({ candidates, suggested: null, peerTests: [{ ...candidates[1], classes: 5 }, { ...candidates[0], classes: 1 }] }, null);
  assert.deepEqual(disagree, { text: 'Các lớp khác gắn bài này vào nhiều cột khác nhau (Test 6 · 5 lớp, Test 1 · 1 lớp). Hãy chọn cột.', tone: 'warn' });
  assert.equal(portalColumnHint({ candidates, suggested: null, peerTests: [] }, null).text, 'Không tìm thấy cột bài gốc, hãy chọn cột.');
});
