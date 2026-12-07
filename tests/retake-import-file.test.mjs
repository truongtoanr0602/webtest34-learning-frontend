import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RETAKE_IMPORT_HEADERS,
  courseCodeOfTestKey,
  readRetakeImportRows,
  retakeImportErrorsCsv,
  retakeImportStatusView,
  retakeImportTemplateCsv
} from '../term-tests/teacher-dashboard/retake/import-file.js';
import { parseCsvRows } from '../term-tests/teacher-dashboard/studio/content-import.js';

test('file mẫu có đúng 5 cột và đọc lại được chính nó', () => {
  const csv = retakeImportTemplateCsv();
  assert.ok(csv.startsWith('﻿Họ tên,Gmail,Lớp,Bài test,Loại thi'));
  const { rows, error } = readRetakeImportRows(parseCsvRows(csv));
  assert.equal(error, undefined);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], { row: 3, name: 'Trần Thị B', email: 'tranthib@gmail.com', className: 'IC2343', test: 'Test 3 phase 1', retakeType: 'nâng điểm' });
  assert.deepEqual([...RETAKE_IMPORT_HEADERS], ['Họ tên', 'Gmail', 'Lớp', 'Bài test', 'Loại thi']);
});

test('nhận cột theo tên (không phân biệt hoa thường, dấu, thứ tự); bỏ dòng trống; Loại thi không bắt buộc', () => {
  const { rows } = readRetakeImportRows([
    ['MÃ LỚP', 'Bài thi', 'Email', 'Họ và tên', 'Ghi chú'],
    ['IC9001', 'P1T2', 'a@x.test', 'Học Viên A', 'bỏ qua'],
    ['', '', '', '', 'chỉ có ghi chú'],
    ['IC9002', 'T1', 'b@x.test', 'Học Viên B', '']
  ]);
  assert.deepEqual(rows.map(r => [r.row, r.name, r.className, r.test, r.retakeType]), [[2, 'Học Viên A', 'IC9001', 'P1T2', ''], [4, 'Học Viên B', 'IC9002', 'T1', '']]);
});

test('thiếu cột bắt buộc, file rỗng, quá 500 dòng: báo lỗi rõ', () => {
  assert.match(readRetakeImportRows([['Họ tên', 'Lớp', 'Bài test']]).error, /thiếu cột: Gmail/);
  assert.match(readRetakeImportRows([['Họ tên', 'Gmail', 'Lớp', 'Bài test']]).error, /không có dòng/);
  const many = [['Họ tên', 'Gmail', 'Lớp', 'Bài test'], ...Array.from({ length: 501 }, (_, i) => [`HV ${i}`, `${i}@x.test`, 'IC1', 'T1'])];
  assert.match(readRetakeImportRows(many).error, /tối đa 500/);
});

test('xuất dòng lỗi giữ 5 cột của file và thêm lý do; không xuất dòng hợp lệ', () => {
  const input = [
    { row: 2, name: 'A, B', email: 'a@x.test', className: 'IC1', test: 'T1', retakeType: '' },
    { row: 3, name: 'C', email: 'c@x.test', className: 'IC1', test: 'T1', retakeType: '' }
  ];
  const csv = retakeImportErrorsCsv([
    { row: 2, status: 'error', messages: [{ text: 'Không tìm thấy lớp "IC1".' }] },
    { row: 3, status: 'ok', messages: [] }
  ], input);
  assert.equal(csv, '﻿Họ tên,Gmail,Lớp,Bài test,Loại thi,Lý do\r\n"A, B",a@x.test,IC1,T1,,"Không tìm thấy lớp ""IC1""."\r\n');
});

test('nhãn trạng thái tiếng Việt; khối của ô test', () => {
  assert.deepEqual(retakeImportStatusView('warning'), { label: 'Cảnh báo', tone: 'warn' });
  assert.equal(retakeImportStatusView('already').label, 'Đã có trong buổi');
  assert.equal(courseCodeOfTestKey('34-p1t2'), '34');
  assert.equal(courseCodeOfTestKey('03-t1'), '03');
});

// Dán từ Google Sheet (tab ngăn cột) hoặc gõ tay (dấu phẩy), có hoặc không có dòng tiêu đề.
test('dán không có tiêu đề: đọc theo thứ tự Họ tên, Gmail, Lớp, Bài test, Loại thi; dòng đánh số từ 1', async () => {
  const { readRetakePastedRows } = await import('../term-tests/teacher-dashboard/retake/import-file.js');
  const { rows, error } = readRetakePastedRows('Học Viên A\ta@x.test\tIC2343\tP1T2\tnâng điểm\r\n\r\n Học Viên B \tb@x.test\tIC2201\tT1\n');
  assert.equal(error, undefined);
  assert.deepEqual(rows, [
    { row: 1, name: 'Học Viên A', email: 'a@x.test', className: 'IC2343', test: 'P1T2', retakeType: 'nâng điểm' },
    { row: 3, name: 'Học Viên B', email: 'b@x.test', className: 'IC2201', test: 'T1', retakeType: '' }
  ]);
});

test('dán có dòng tiêu đề: đọc cột theo tên như file, dòng tiêu đề là dòng 1', async () => {
  const { readRetakePastedRows } = await import('../term-tests/teacher-dashboard/retake/import-file.js');
  const { rows } = readRetakePastedRows('Lớp\tHọ và tên\tEmail\tBài thi\nIC9001\tHọc Viên A\ta@x.test\tT2');
  assert.deepEqual(rows, [{ row: 2, name: 'Học Viên A', email: 'a@x.test', className: 'IC9001', test: 'T2', retakeType: '' }]);
});

test('dán từ sheet: ô có dấu phẩy hoặc xuống dòng (trong ngoặc kép) vẫn đúng một ô', async () => {
  const { readRetakePastedRows } = await import('../term-tests/teacher-dashboard/retake/import-file.js');
  const { rows } = readRetakePastedRows('Nguyễn, Văn A\ta@x.test\tIC1\t"Test 2\nphase 1"\tbù');
  assert.deepEqual(rows, [{ row: 1, name: 'Nguyễn, Văn A', email: 'a@x.test', className: 'IC1', test: 'Test 2\nphase 1', retakeType: 'bù' }]);
});

test('gõ tay ngăn bằng dấu phẩy cũng đọc được', async () => {
  const { readRetakePastedRows } = await import('../term-tests/teacher-dashboard/retake/import-file.js');
  const { rows } = readRetakePastedRows('Học Viên A, a@x.test, IC1, T1');
  assert.deepEqual(rows, [{ row: 1, name: 'Học Viên A', email: 'a@x.test', className: 'IC1', test: 'T1', retakeType: '' }]);
});

test('dán rỗng, thiếu cột hoặc quá 500 dòng: báo lỗi rõ', async () => {
  const { readRetakePastedRows } = await import('../term-tests/teacher-dashboard/retake/import-file.js');
  assert.match(readRetakePastedRows('  \n ').error, /Chưa dán/);
  assert.match(readRetakePastedRows('Học Viên A\ta@x.test\tIC1').error, /Dòng 1 thiếu cột.*Bài test/);
  const many = Array.from({ length: 501 }, (_, i) => `HV ${i}\t${i}@x.test\tIC1\tT1`).join('\n');
  assert.match(readRetakePastedRows(many).error, /tối đa 500/);
});

test('dán có ký tự BOM ở đầu vẫn nhận dòng tiêu đề', async () => {
  const { readRetakePastedRows } = await import('../term-tests/teacher-dashboard/retake/import-file.js');
  const { rows, error } = readRetakePastedRows('\uFEFFHọ tên\tGmail\tLớp\tBài test\nHọc Viên A\ta@x.test\tIC1\tT1');
  assert.equal(error, undefined);
  assert.deepEqual(rows.map(r => [r.row, r.name]), [[2, 'Học Viên A']]);
});

// Copy thẳng từ tab Form_Responses của phiếu đăng ký thi lại (cột C..K, tên cột dài, có cột thừa).
const SHEET_HEADERS = ['Họ và tên của bạn', 'Số điện thoại của bạn', 'Mã lớp của bạn (Ví dụ: IC1234)', 'Bạn đang theo học khóa học nào tại IZONE? ',
  'Bạn đăng ký thi lại cho bài test nào? ', 'IZONE sẽ tổ chức lịch thi cố định, hãy đánh dấu vào buổi bạn tham gia', 'Hãy chọn ngày tương ứng với buổi thi', 'Gmail của bạn', 'Xác nhận phân loại bài thi'];
const SHEET_ROW = ['Học Viên A ', '0900000000', 'IC 1945', 'Sơ sinh 0 - 3.0', 'Test 1 phase 1', 'Sáng thứ 7 (9h15 - 12h00)', '06/12/2026', 'a@x.test', 'Thi nâng điểm'];
const SHEET_EXPECTED = { name: 'Học Viên A', email: 'a@x.test', className: 'IC 1945', test: 'Test 1 phase 1', retakeType: 'Thi nâng điểm' };

test('sheet có dòng tiêu đề (file CSV hoặc dán): nhận tên cột dài của Form_Responses, bỏ cột thừa', async () => {
  const { readRetakePastedRows } = await import('../term-tests/teacher-dashboard/retake/import-file.js');
  assert.deepEqual(readRetakeImportRows([SHEET_HEADERS, SHEET_ROW]).rows, [{ row: 2, ...SHEET_EXPECTED }]);
  assert.deepEqual(readRetakePastedRows([SHEET_HEADERS, SHEET_ROW].map(r => r.join('\t')).join('\n')).rows, [{ row: 2, ...SHEET_EXPECTED }]);
});

test('dán từ sheet không tiêu đề, vùng C..K: lấy cột C, E, G, J, K', async () => {
  const { readRetakePastedRows } = await import('../term-tests/teacher-dashboard/retake/import-file.js');
  const blank = ['', '', '', '', '', '', '', '', ''];
  const other = ['Học Viên B', '', 'IC2201', 'Pre IELTS 4.0 - 5.0', 'Term test 1', 'Tối thứ 4 (18h30 - 21h00)', '10/12/2026', 'b@x.test', ''];
  const { rows, error } = readRetakePastedRows([SHEET_ROW, blank, other].map(r => r.join('\t')).join('\n'));
  assert.equal(error, undefined);
  assert.deepEqual(rows, [
    { row: 1, ...SHEET_EXPECTED },
    { row: 3, name: 'Học Viên B', email: 'b@x.test', className: 'IC2201', test: 'Term test 1', retakeType: '' }
  ]);
});

test('dán cả dòng từ cột A (ô đầu là dấu thời gian): tự lùi về cột C; dòng phân nhóm "THÁNG 1" bị bỏ', async () => {
  const { readRetakePastedRows } = await import('../term-tests/teacher-dashboard/retake/import-file.js');
  const full = ['01/12/2026 10:15:00', '', ...SHEET_ROW, 'Cô X', '', '', 'Đã gửi'];
  const group = ['THÁNG 1', ...Array(19).fill('')];
  const { rows, error } = readRetakePastedRows([group, full].map(r => r.join('\t')).join('\n'));
  assert.equal(error, undefined);
  assert.deepEqual(rows, [{ row: 2, ...SHEET_EXPECTED }]);
});

test('dán 6–8 cột không tiêu đề: không đoán, báo hai cách dán đúng', async () => {
  const { readRetakePastedRows } = await import('../term-tests/teacher-dashboard/retake/import-file.js');
  assert.match(readRetakePastedRows('A\ta@x.test\tIC1\tT1\tbù\tthừa').error, /Dòng 1 có 6 cột.*5 cột theo file mẫu.*cột C đến cột K/);
});
