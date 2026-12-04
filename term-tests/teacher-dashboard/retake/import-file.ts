// NGUỒN: file .ts này; import-file.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
// Nhập danh sách học viên thi lại từ file (doc/SPEC_RETAKE_STUDENT_IMPORT.md ở backend): đọc cột, file mẫu, xuất dòng lỗi.
// Hàm thuần, không đụng DOM. Việc giải từng dòng (tìm học viên, bài gốc, đề) do máy chủ làm.

export const RETAKE_IMPORT_HEADERS = ['Họ tên', 'Gmail', 'Lớp', 'Bài test', 'Loại thi'] as const;
export const RETAKE_IMPORT_MAX_ROWS = 500;

type Field = 'name' | 'email' | 'className' | 'test' | 'retakeType';
export type RetakeImportRow = { row: number, name: string, email: string, className: string, test: string, retakeType: string };

const fold = (value: unknown) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Tên cột chấp nhận (đã bỏ dấu): tên trong mẫu và vài cách gọi thường gặp.
const HEADER_ALIASES: Record<Field, string[]> = {
  name: ['ho ten', 'ho va ten', 'ten hoc vien', 'ten'],
  email: ['gmail', 'email', 'dia chi email'],
  className: ['lop', 'ma lop'],
  test: ['bai test', 'bai thi', 'test'],
  retakeType: ['loai thi', 'phan loai']
};
const REQUIRED: Field[] = ['name', 'email', 'className', 'test'];
const FIELD_LABEL: Record<Field, string> = { name: 'Họ tên', email: 'Gmail', className: 'Lớp', test: 'Bài test', retakeType: 'Loại thi' };

export function retakeImportTemplateCsv(): string {
  const lines = [
    RETAKE_IMPORT_HEADERS.join(','),
    'Nguyễn Văn A,nguyenvana@gmail.com,IC2343,P1T2,',
    'Trần Thị B,tranthib@gmail.com,IC2343,Test 3 phase 1,nâng điểm',
    'Lê Văn C,levanc@gmail.com,IC2201,T1,bù'
  ];
  return `﻿${lines.join('\r\n')}\r\n`;
}

// Bảng (dòng đầu là tiêu đề) -> các dòng gửi máy chủ. Số dòng tính như trong bảng tính (tiêu đề là dòng 1).
export function readRetakeImportRows(matrix: string[][]): { rows: RetakeImportRow[], error?: string } {
  const [header = [], ...body] = matrix || [];
  const columns: Partial<Record<Field, number>> = {};
  header.forEach((cell, index) => {
    const key = fold(cell);
    for (const field of Object.keys(HEADER_ALIASES) as Field[]) {
      if (columns[field] === undefined && HEADER_ALIASES[field].includes(key)) columns[field] = index;
    }
  });
  const missing = REQUIRED.filter(field => columns[field] === undefined);
  if (missing.length) {
    return { rows: [], error: `File thiếu cột: ${missing.map(field => FIELD_LABEL[field]).join(', ')}. Dòng đầu phải là tiêu đề: ${RETAKE_IMPORT_HEADERS.join(', ')}.` };
  }
  const cell = (line: string[], field: Field) => (columns[field] === undefined ? '' : String(line[columns[field]!] ?? '').trim());
  const rows = body
    .map((line, index) => ({ row: index + 2, name: cell(line, 'name'), email: cell(line, 'email'), className: cell(line, 'className'), test: cell(line, 'test'), retakeType: cell(line, 'retakeType') }))
    .filter(row => row.name || row.email || row.className || row.test);
  if (!rows.length) return { rows, error: 'File không có dòng học viên nào.' };
  if (rows.length > RETAKE_IMPORT_MAX_ROWS) return { rows: [], error: `Mỗi lần nhập tối đa ${RETAKE_IMPORT_MAX_ROWS} học viên; file có ${rows.length} dòng.` };
  return { rows };
}

const STATUS_VIEW: Record<string, { label: string, tone: string }> = {
  ok: { label: 'Hợp lệ', tone: 'ok' },
  warning: { label: 'Cảnh báo', tone: 'warn' },
  error: { label: 'Lỗi', tone: 'bad' },
  already: { label: 'Đã có trong buổi', tone: 'info' },
  duplicate: { label: 'Trùng trong file', tone: '' }
};

export function retakeImportStatusView(status: string) {
  return STATUS_VIEW[status] || { label: status, tone: '' };
}

const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// Các dòng lỗi để QM sửa rồi nhập lại: giữ nguyên 5 cột của file, thêm cột Lý do.
export function retakeImportErrorsCsv(results: { row: number, status: string, messages?: { text: string }[] }[], inputRows: RetakeImportRow[]): string {
  const byRow = new Map(inputRows.map(row => [row.row, row]));
  const lines = [[...RETAKE_IMPORT_HEADERS, 'Lý do'].join(',')];
  for (const result of results) {
    if (result.status !== 'error') continue;
    const input = byRow.get(result.row);
    if (!input) continue;
    const reason = (result.messages || []).map(message => message.text).join(' ');
    lines.push([input.name, input.email, input.className, input.test, input.retakeType, reason].map(csvCell).join(','));
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

// Khối của ô test ("34-p1t2" -> "34") để tải danh sách đề thi lại cho phần đổi đề theo nhóm.
export function courseCodeOfTestKey(testKey: string): string {
  return String(testKey || '').split('-')[0] || '';
}
