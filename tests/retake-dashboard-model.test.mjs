import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCreateSessionBody,
  missingPortalColumnText,
  retakeFormOptionsHtml,
  portalColumnLabel,
  scoreCapControlHtml,
  gradingUrl,
  groupByClass,
  resolveApiBase,
  retakeModeLabel,
  retakePaths,
  retakeStudentLink,
  retakeTypeLabel
} from '../term-tests/teacher-dashboard/retake/model.js';

const id = '12121212-1212-4212-8212-121212121212';

test('form tạo buổi: thi tập trung không gửi giới hạn thoát; tự giám sát bắt buộc có', () => {
  assert.deepEqual(buildCreateSessionBody({ sessionDate: '2026-12-06', slotLabel: ' Sáng T7 ', mode: 'exam', exitLimit: '3' }),
    { ok: true, body: { sessionDate: '2026-12-06', slotLabel: 'Sáng T7', mode: 'exam' } });
  assert.deepEqual(buildCreateSessionBody({ sessionDate: '2026-12-06', slotLabel: 'Tối T4', mode: 'self', exitLimit: '2' }),
    { ok: true, body: { sessionDate: '2026-12-06', slotLabel: 'Tối T4', mode: 'self', exitLimit: 2 } });
  assert.equal(buildCreateSessionBody({ sessionDate: '', slotLabel: 'x', mode: 'exam' }).ok, false);
  assert.equal(buildCreateSessionBody({ sessionDate: '2026-12-06', slotLabel: '', mode: 'exam' }).ok, false);
  assert.equal(buildCreateSessionBody({ sessionDate: '2026-12-06', slotLabel: 'x', mode: 'self', exitLimit: '' }).ok, false);
  assert.equal(buildCreateSessionBody({ sessionDate: '2026-12-06', slotLabel: 'x', mode: 'self', exitLimit: '51' }).ok, false);
});

test('link chung: tên miền riêng dùng /exam/, nơi khác trỏ renderer canonical; mã buổi chỉ nằm trong fragment', () => {
  assert.equal(retakeStudentLink(id, { origin: 'https://test.izoneacademic.com', href: 'https://test.izoneacademic.com/term-tests/teacher-dashboard/retake.html', hostname: 'test.izoneacademic.com' }),
    `https://test.izoneacademic.com/exam/#retake=${id}`);
  const local = retakeStudentLink(id, { origin: 'http://127.0.0.1:8034', href: 'http://127.0.0.1:8034/term-tests/teacher-dashboard/retake.html#session=x', hostname: '127.0.0.1' });
  assert.equal(local, `http://127.0.0.1:8034/term-tests/webtest-34-demo/index.html#retake=${id}`);
  assert.equal(new URL(local).search, '');
});

test('màn chấm chi tiết mở bằng deep link sẵn có của Teacher Dashboard', () => {
  const url = new URL(gradingUrl('101', id, 'att', { href: 'https://x.test/term-tests/teacher-dashboard/retake.html#session=1' }));
  assert.equal(url.pathname, '/term-tests/teacher-dashboard/index.html');
  assert.deepEqual([url.searchParams.get('classId'), url.searchParams.get('assignmentId'), url.searchParams.get('attemptId'), url.hash], ['101', id, 'att', '#grading']);
});

test('API base theo cùng quy tắc với Teacher Dashboard', () => {
  assert.equal(resolveApiBase({ hostname: 'localhost', origin: 'http://localhost:8034' }, 'https://api.test/'), 'http://127.0.0.1:8788');
  assert.equal(resolveApiBase({ hostname: 'abc.trycloudflare.com', origin: 'https://abc.trycloudflare.com' }, 'https://api.test'), 'https://abc.trycloudflare.com');
  assert.equal(resolveApiBase({ hostname: 'test.izoneacademic.com', origin: 'https://test.izoneacademic.com' }, 'https://api.test/'), 'https://api.test');
});

test('nhãn và đường dẫn', () => {
  assert.equal(retakeTypeLabel('thi_bu'), 'Thi bù');
  assert.equal(retakeTypeLabel('nang_diem'), 'Thi nâng điểm');
  assert.equal(retakeModeLabel('self'), 'Tự giám sát');
  assert.equal(retakePaths.forms('34'), '/api/teacher/retake-forms?courseCode=34');
  assert.equal(retakePaths.forms('34', id), `/api/teacher/retake-forms?courseCode=34&originalAssignmentId=${id}`);
  assert.match(retakeFormOptionsHtml([]), /chưa có đề thi lại/);
  assert.equal(retakeFormOptionsHtml([{ formVersionId: 'f1', title: 'Đề <A>', version: 2 }]), '<option value="f1">Đề &lt;A&gt; · v2</option>', 'một đề thì chọn sẵn, không có dòng trống');
  assert.equal(retakePaths.student(id, 'e/1'), `/api/teacher/retake-sessions/${id}/students/e%2F1`);
});

test('cột Portal theo loại thi và nút Chặn điểm chỉ cho thi nâng điểm', () => {
  assert.equal(portalColumnLabel('thi_bu'), 'Cột Portal bài test gốc');
  assert.equal(portalColumnLabel('nang_diem'), 'Cột Portal "(Thi lại)"');
  assert.match(missingPortalColumnText('nang_diem'), /\(Thi lại\)/);
  assert.match(missingPortalColumnText('nang_diem', ['Test 1', 'Test 2']), /Các cột Portal của lớp: Test 1; Test 2\./);
  assert.match(missingPortalColumnText('nang_diem', []), /Portal chưa có cột nào cho lớp này\./);
  assert.equal(scoreCapControlHtml({ retakeType: 'thi_bu', scoreCap: null, entryId: 'e1' }), '');
  const off = scoreCapControlHtml({ retakeType: 'nang_diem', scoreCap: 60, scoreCapApplied: false, entryId: 'abc-1' });
  assert.match(off, /data-score-cap="abc-1" data-applied="false"/);
  assert.match(off, /Chặn điểm \(trần 60\)/);
  const on = scoreCapControlHtml({ retakeType: 'nang_diem', scoreCap: 65, scoreCapApplied: true, entryId: 'abc-1' });
  assert.match(on, /Đã chặn · trần 65/);
  assert.match(on, /data-applied="true"/);
});

test('phòng thi gộp học viên theo lớp gốc', () => {
  const groups = groupByClass([{ className: 'IC2', name: 'B' }, { className: 'IC1', name: 'A' }, { className: 'IC2', name: 'C' }]);
  assert.deepEqual(groups.map(g => [g.className, g.rows.map(r => r.name)]), [['IC1', ['A']], ['IC2', ['B', 'C']]]);
});
