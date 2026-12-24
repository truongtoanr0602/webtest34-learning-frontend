import assert from 'node:assert/strict';
import test from 'node:test';
import {
  awaySummary, diffRoom, formatAwayDuration, formatRoomDeadline, formatVnClock, incidentTypeLabel, needsReminder, openLeave,
  sortRoomRows, studentIncidents, studentKey, toastStack, alertText, ALERT_MIN_AWAY_MS, REMINDER_MS
} from '../term-tests/teacher-dashboard/retake/proctor-alerts.js';

const T0 = Date.parse('2026-12-21T07:05:00Z'); // 14:05:00 giờ Việt Nam
const iso = ms => new Date(ms).toISOString();
const student = (over = {}) => ({
  assignmentId: 'as1', studentRef: 's1', name: 'Nguyễn A', className: 'IC2364', status: 'in_progress',
  connectionStatus: 'connected', incidentCount: 0, openIncidents: [], incidents: [], ...over
});
const left = (id, startMs, endMs = null) => ({ incidentId: id, type: 'left_exam', startedAt: iso(startMs), endedAt: endMs === null ? null : iso(endMs) });

test('khoá học viên gồm bài được giao và mã học viên (một học viên có thể thi nhiều bài trong buổi)', () => {
  assert.equal(studentKey(student()), 'as1:s1');
  assert.notEqual(studentKey(student({ assignmentId: 'as2' })), studentKey(student()));
});

test('backend cũ chưa có incidents: dùng openIncidents làm danh sách', () => {
  const s = student({ incidents: undefined, openIncidents: [{ incidentId: 'i1', type: 'left_exam', startedAt: iso(T0) }] });
  assert.deepEqual(studentIncidents(s), [{ incidentId: 'i1', type: 'left_exam', startedAt: iso(T0), endedAt: null }]);
});

test('lần tải đầu chỉ làm mốc, không báo lịch sử đã có', () => {
  const { events } = diffRoom(null, [student({ incidents: [left('i1', T0 - 60_000)], connectionStatus: 'disconnected' })], T0);
  assert.deepEqual(events, []);
});

test('học viên mới vào phòng hoặc backend vừa có danh sách đầy đủ: chỉ làm mốc, không báo lịch sử', () => {
  const { state } = diffRoom(null, [student({ incidents: undefined })], T0);
  const upgraded = diffRoom(state, [student({ incidents: [left('i0', T0 - 60_000, T0 - 50_000)] })], T0 + 8000);
  assert.deepEqual(upgraded.events, []);
  const newcomer = diffRoom(upgraded.state, [student({ incidents: [left('i0', T0 - 60_000, T0 - 50_000)] }), student({ studentRef: 's2', incidents: [left('i5', T0 - 30_000)] })], T0 + 16_000);
  assert.deepEqual(newcomer.events, []);
  const later = diffRoom(newcomer.state, [student({ incidents: [left('i0', T0 - 60_000, T0 - 50_000)] }), student({ studentRef: 's2', incidents: [left('i5', T0 - 30_000), left('i6', T0 + 10_000)] })], T0 + 24_000);
  assert.deepEqual(later.events.map(e => [e.kind, e.incidentId]), [['left', 'i6']]);
});

test('backend cũ (chỉ openIncidents) vẫn báo rời bài mới', () => {
  const { state } = diffRoom(null, [student({ incidents: undefined })], T0);
  const r = diffRoom(state, [student({ incidents: undefined, openIncidents: [{ incidentId: 'i1', type: 'left_exam', startedAt: iso(T0) }] })], T0 + 8000);
  assert.deepEqual(r.events.map(e => e.kind), ['left']);
});

test('rời bài mới (đã mở từ 3 giây): báo có âm', () => {
  const { state } = diffRoom(null, [student()], T0);
  const { events } = diffRoom(state, [student({ incidents: [left('i1', T0 + 1000)] })], T0 + 8000);
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'left');
  assert.equal(events[0].sound, true);
  assert.equal(events[0].incidentId, 'i1');
});

test('rời bài dưới 3 giây lúc tải: chờ lần tải sau; còn mở thì báo, đã quay lại sớm thì im', () => {
  let { state } = diffRoom(null, [student()], T0);
  let r = diffRoom(state, [student({ incidents: [left('i1', T0 + 7000)] })], T0 + 8000);
  assert.deepEqual(r.events, [], 'mới rời 1 giây: chưa báo');
  r = diffRoom(r.state, [student({ incidents: [left('i1', T0 + 7000)] })], T0 + 16_000);
  assert.deepEqual(r.events.map(e => e.kind), ['left']);

  ({ state } = diffRoom(null, [student()], T0));
  r = diffRoom(state, [student({ incidents: [left('i2', T0 + 7000)] })], T0 + 8000);
  r = diffRoom(r.state, [student({ incidents: [left('i2', T0 + 7000, T0 + 8500)] })], T0 + 16_000);
  assert.deepEqual(r.events, [], 'rời 1,5 giây rồi quay lại: không báo');
});

test('rời rồi quay lại trọn giữa hai lần tải, từ 3 giây: báo có âm kèm giờ rời và giờ quay lại', () => {
  const { state } = diffRoom(null, [student()], T0);
  const r = diffRoom(state, [student({ incidents: [left('i1', T0 + 1000, T0 + 6000)] })], T0 + 8000);
  assert.equal(r.events.length, 1);
  assert.deepEqual([r.events[0].kind, r.events[0].sound], ['left_returned', true]);
  const short = diffRoom(state, [student({ incidents: [left('i9', T0 + 1000, T0 + 2500)] })], T0 + 8000);
  assert.deepEqual(short.events, [], 'dưới 3 giây chỉ ghi lại');
});

test('quay lại sau khi đã báo rời: cập nhật, không kêu', () => {
  let { state } = diffRoom(null, [student()], T0);
  ({ state } = diffRoom(state, [student({ incidents: [left('i1', T0)] })], T0 + 8000));
  const r = diffRoom(state, [student({ incidents: [left('i1', T0, T0 + 12_000)] })], T0 + 16_000);
  assert.deepEqual(r.events.map(e => [e.kind, e.sound]), [['returned', false]]);
  assert.equal(diffRoom(r.state, [student({ incidents: [left('i1', T0, T0 + 12_000)] })], T0 + 24_000).events.length, 0, 'không báo lại');
});

test('đổi thiết bị không kêu', () => {
  const { state } = diffRoom(null, [student()], T0);
  const r = diffRoom(state, [student({ incidents: [{ incidentId: 'd1', type: 'device_switch', startedAt: iso(T0), endedAt: iso(T0) }] })], T0 + 8000);
  assert.deepEqual(r.events, []);
});

test('mất kết nối: chỉ báo khi đang làm bài và vừa chuyển từ có kết nối sang mất kết nối', () => {
  const { state } = diffRoom(null, [student(), student({ studentRef: 's2', status: 'submitted' })], T0);
  const r = diffRoom(state, [
    student({ connectionStatus: 'disconnected' }),
    student({ studentRef: 's2', status: 'submitted', connectionStatus: 'disconnected' })
  ], T0 + 8000);
  assert.deepEqual(r.events.map(e => [e.kind, e.studentKey, e.sound]), [['disconnected', 'as1:s1', true]]);
  assert.deepEqual(diffRoom(r.state, [student({ connectionStatus: 'disconnected' })], T0 + 16_000).events, [], 'không báo lặp');
});

test('giờ Việt Nam và thời lượng dễ đọc', () => {
  assert.equal(formatVnClock(iso(T0)), '14:05');
  assert.equal(formatVnClock(iso(T0 + 9000), { seconds: true }), '14:05:09');
  assert.equal(formatVnClock('x'), '—');
  assert.equal(formatAwayDuration(45_000), '45 giây');
  assert.equal(formatAwayDuration(190_000), '3 phút 10 giây');
  assert.equal(formatAwayDuration(180_000), '3 phút');
  assert.equal(formatAwayDuration(3_900_000), '1 giờ 5 phút');
  assert.equal(formatAwayDuration(-5000), '0 giây', 'lệch đồng hồ không ra số âm');
  assert.equal(incidentTypeLabel('left_exam'), 'Rời bài');
  assert.equal(incidentTypeLabel('device_switch'), 'Đổi thiết bị');
});

test('tóm tắt trên dòng học viên: đang rời, đã rời, chưa rời', () => {
  const open = awaySummary(student({ incidents: [left('i1', T0)], openIncidents: [{ incidentId: 'i1' }] }), T0 + 180_000);
  assert.deepEqual([open.open, open.text, open.detail], [true, 'Đang rời · 3 phút', 'Đang rời từ 14:05 · 3 phút']);
  const done = awaySummary(student({ incidentCount: 2, incidents: [left('i0', T0 - 600_000, T0 - 590_000), left('i1', T0, T0 + 180_000)] }), T0 + 300_000);
  assert.deepEqual([done.open, done.text, done.detail], [false, 'Rời 2 lần', 'Rời 2 lần · lần cuối 14:05–14:08 (3 phút)']);
  assert.equal(awaySummary(student(), T0).text, '');
});

test('học viên đang rời lên đầu nhóm, giữ thứ tự còn lại', () => {
  const rows = [student({ studentRef: 'a' }), student({ studentRef: 'b', incidents: [left('i1', T0)] }), student({ studentRef: 'c' })];
  assert.deepEqual(sortRoomRows(rows).map(s => s.studentRef), ['b', 'a', 'c']);
});

test('nội dung toast', () => {
  const s = student();
  assert.equal(alertText({ kind: 'left', student: s, incident: left('i1', T0) }), 'Lớp IC2364 · Nguyễn A rời bài lúc 14:05');
  assert.equal(alertText({ kind: 'left_returned', student: s, incident: left('i1', T0 + 10_000, T0 + 15_000) }), 'Lớp IC2364 · Nguyễn A đã rời 14:05:10–14:05:15 (5 giây)');
  assert.equal(alertText({ kind: 'returned', student: s, incident: left('i1', T0, T0 + 190_000) }), 'Lớp IC2364 · Nguyễn A đã quay lại lúc 14:08 (rời 3 phút 10 giây)');
  assert.equal(alertText({ kind: 'disconnected', student: s }), 'Lớp IC2364 · Nguyễn A mất kết nối với bài thi');
});

test('tối đa 3 toast, phần còn lại gộp', () => {
  assert.deepEqual(toastStack([1, 2, 3, 4, 5]), { visible: [1, 2, 3], hiddenCount: 2 });
  assert.deepEqual(toastStack([1]), { visible: [1], hiddenCount: 0 });
});

test('nhắc lại mỗi 2 phút khi học viên vẫn đang rời và chưa bấm Đã thấy', () => {
  assert.equal(ALERT_MIN_AWAY_MS, 3000);
  assert.equal(REMINDER_MS, 120_000);
  const alert = { kind: 'left', acknowledged: false, stillOpen: true, lastSoundAt: T0 };
  assert.equal(needsReminder(alert, T0 + 119_000), false);
  assert.equal(needsReminder(alert, T0 + 120_000), true);
  assert.equal(needsReminder({ ...alert, acknowledged: true }, T0 + 300_000), false);
  assert.equal(needsReminder({ ...alert, stillOpen: false }, T0 + 300_000), false);
  assert.equal(needsReminder({ ...alert, kind: 'disconnected' }, T0 + 300_000), false);
});

// ---------- Tự giám sát trên tab Coi thi ----------
const selfStudent = (over = {}) => student({ mode: 'self', connectionStatus: undefined, exitCount: 0, exitLimit: 3, ...over });
const leave = (id, mode, startMs, endMs = null) => ({ incidentId: id, type: 'left_exam', mode, startedAt: iso(startMs), endedAt: endMs === null ? null : iso(endMs) });

test('Tự giám sát: nút ghi Rời X/N lần; chỉ có lần rời Thi tập trung vẫn hiện nút để mở lịch sử', () => {
  const s = selfStudent({ exitCount: 2, incidents: [leave('e1', 'exam', T0 - 600_000, T0 - 590_000), leave('p1', 'self', T0 - 60_000, T0 - 50_000), leave('p2', 'self', T0 - 30_000, T0 - 20_000)] });
  const summary = awaySummary(s, T0);
  assert.equal(summary.text, 'Rời 2/3 lần');
  assert.match(summary.detail, /thêm 1 lần ở Thi tập trung/);
  assert.equal(awaySummary(selfStudent({ incidents: [leave('e1', 'exam', T0 - 600_000, T0 - 590_000)] }), T0).text, 'Rời 0/3 lần');
  assert.equal(awaySummary(selfStudent(), T0).text, '', 'không rời lần nào thì không có nút');
  assert.equal(awaySummary(selfStudent({ exitCount: 4, status: 'submitted', autoSubmitted: true }), T0).text, 'Rời 4 lần', 'quá giới hạn không ghi 4/3');
});

test('Tự giám sát: đã nộp hoặc lần rời Thi tập trung chưa khép thì không còn là Đang rời', () => {
  const openExam = selfStudent({ incidents: [leave('e1', 'exam', T0 - 600_000)] });
  assert.equal(openLeave(openExam), null, 'lần rời Thi tập trung trước khi chuyển chế độ không treo mãi');
  const openSelf = selfStudent({ exitCount: 1, incidents: [leave('p1', 'self', T0 - 90_000)] });
  assert.equal(openLeave(openSelf)?.incidentId, 'p1');
  assert.match(awaySummary(openSelf, T0).detail, /rời 1\/3 lần/);
  const submitted = { ...openSelf, status: 'submitted', autoSubmitted: true };
  assert.equal(openLeave(submitted), null);
  assert.match(awaySummary(submitted, T0).detail, /lần cuối 14:03–nộp bài$/);
  const newAttempt = selfStudent({ incidents: [{ ...leave('old', 'self', T0 - 900_000), currentAttempt: false }] });
  assert.equal(openLeave(newAttempt), null, 'lần rời còn mở của lần làm cũ (trước Quyền làm lại) không treo Đang rời');
  assert.equal(awaySummary(newAttempt, T0).text, 'Rời 0/3 lần');
  const before = diffRoom(null, [selfStudent()], T0).state;
  assert.deepEqual(diffRoom(before, [newAttempt], T0 + 8000).events, [], 'không báo rời cho lần làm cũ');
  const examSubmitted = student({ status: 'submitted', incidents: [leave('x1', undefined, T0 - 90_000)] });
  assert.equal(openLeave(examSubmitted), null, 'Thi tập trung đã nộp cũng không còn Đang rời');
});

test('bị tự nộp: chỉ một cảnh báo có âm báo, không báo kèm rời bài; lần tải đầu không báo bài đã tự nộp từ trước', () => {
  const first = diffRoom(null, [selfStudent({ status: 'submitted', autoSubmitted: true, studentRef: 'old', incidents: [leave('o1', 'self', T0 - 90_000)] }), selfStudent()], T0);
  assert.deepEqual(first.events, []);
  const doing = selfStudent({ exitCount: 3, incidents: [leave('p1', 'self', T0 - 60_000, T0 - 50_000)] });
  const base = diffRoom(first.state, [first.state && selfStudent({ status: 'submitted', autoSubmitted: true, studentRef: 'old' }), doing], T0).state;
  const submitted = { ...doing, status: 'submitted', autoSubmitted: true, exitCount: 4, incidents: [...doing.incidents, leave('p2', 'self', T0 + 1000)] };
  const { events, state } = diffRoom(base, [selfStudent({ status: 'submitted', autoSubmitted: true, studentRef: 'old' }), submitted], T0 + 8000);
  assert.deepEqual(events.map(e => [e.kind, e.sound]), [['auto_submitted', true]]);
  assert.equal(alertText(events[0]), 'Lớp IC2364 · Nguyễn A bị tự nộp bài vì rời màn hình quá 3 lần');
  assert.equal(state.incidents.get('p2'), 'ended');
  assert.deepEqual(diffRoom(state, [submitted], T0 + 16_000).events, [], 'không báo lại');
});

test('Tự giám sát không có tín hiệu kết nối nên không báo mất kết nối', () => {
  const a = diffRoom(null, [selfStudent()], T0).state;
  assert.deepEqual(diffRoom(a, [selfStudent({ connectionStatus: 'disconnected' })], T0 + 8000).events, []);
});

test('hạn trên dòng học viên: cùng ngày chỉ ghi giờ, khác ngày thêm ngày/tháng', () => {
  assert.equal(formatRoomDeadline(iso(T0 + 3_600_000), T0), '15:05');
  assert.equal(formatRoomDeadline(iso(T0 + 86_400_000), T0), '14:05 22/12');
  assert.equal(formatRoomDeadline(null, T0), '');
});
