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
