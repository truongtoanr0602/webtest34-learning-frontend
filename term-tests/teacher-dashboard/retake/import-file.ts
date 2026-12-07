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

// Tiêu đề dài của tab Form_Responses (phiếu đăng ký thi lại), ví dụ "Họ và tên của bạn",
// "Mã lớp của bạn (Ví dụ: IC1234)": nhận khi tiêu đề CHỨA cụm này. Thứ tự field và cụm là thứ tự ưu tiên:
// Loại thi xét trước Bài test vì "Xác nhận phân loại bài thi" cũng chứa "bài thi".
const HEADER_PHRASES: [Field, string[]][] = [
  ['name', ['ho va ten', 'ho ten', 'ten hoc vien']],
  ['email', ['gmail', 'email']],
  ['className', ['ma lop']],
  ['retakeType', ['loai thi', 'phan loai']],
  ['test', ['bai test', 'bai thi']]
];

// Vị trí từng cột theo tên tiêu đề (bỏ dấu, không phân biệt hoa thường): khớp đúng tên trước, rồi khớp cụm.
function headerColumns(header: string[]): Partial<Record<Field, number>> {
  const columns: Partial<Record<Field, number>> = {};
  const keys = header.map(fold);
  keys.forEach((key, index) => {
    for (const field of Object.keys(HEADER_ALIASES) as Field[]) {
      if (columns[field] === undefined && HEADER_ALIASES[field].includes(key)) columns[field] = index;
    }
  });
  const used = new Set(Object.values(columns));
  for (const [field, phrases] of HEADER_PHRASES) {
    if (columns[field] !== undefined) continue;
    for (const phrase of phrases) {
      const index = keys.findIndex((key, i) => !used.has(i) && ` ${key} `.includes(` ${phrase} `));
      if (index >= 0) { columns[field] = index; used.add(index); break; }
    }
  }
  return columns;
}

// Bảng (dòng đầu là tiêu đề) -> các dòng gửi máy chủ. Số dòng tính như trong bảng tính (tiêu đề là dòng 1).
export function readRetakeImportRows(matrix: string[][], source: 'file' | 'paste' = 'file'): { rows: RetakeImportRow[], error?: string } {
  const what = source === 'file' ? 'File' : 'Dữ liệu dán';
  const [header = [], ...body] = matrix || [];
  const columns = headerColumns(header);
  const missing = REQUIRED.filter(field => columns[field] === undefined);
  if (missing.length) {
    return { rows: [], error: `${what} thiếu cột: ${missing.map(field => FIELD_LABEL[field]).join(', ')}. Dòng đầu phải là tiêu đề: ${RETAKE_IMPORT_HEADERS.join(', ')}.` };
  }
  const cell = (line: string[], field: Field) => (columns[field] === undefined ? '' : String(line[columns[field]!] ?? '').trim());
  const rows = body
    .map((line, index) => ({ row: index + 2, name: cell(line, 'name'), email: cell(line, 'email'), className: cell(line, 'className'), test: cell(line, 'test'), retakeType: cell(line, 'retakeType') }))
    .filter(row => row.name || row.email || row.className || row.test);
  if (!rows.length) return { rows, error: `${what} không có dòng học viên nào.` };
  if (rows.length > RETAKE_IMPORT_MAX_ROWS) return { rows: [], error: `Mỗi lần nhập tối đa ${RETAKE_IMPORT_MAX_ROWS} học viên; ${source === 'file' ? 'file có' : 'đã dán'} ${rows.length} dòng.` };
  return { rows };
}

// Tách chữ dán vào thành bảng ô. Có tab = copy từ Google Sheet/Excel: tab ngăn cột, xuống dòng ngăn dòng,
// ô chứa xuống dòng/tab/ngoặc kép được bọc trong ngoặc kép. Không có tab = gõ tay, ngăn cột bằng dấu phẩy.
function splitPastedText(text: string): string[][] {
  const sep = text.includes('\t') ? '\t' : ',';
  const matrix: string[][] = [];
  let line: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.trim() === '') { cell = ''; quoted = true; }
    else if (ch === sep) { line.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      line.push(cell); matrix.push(line); line = []; cell = '';
    } else cell += ch;
  }
  line.push(cell);
  matrix.push(line);
  return matrix.map(cells => cells.map(value => value.trim()));
}

// Vùng copy từ tab Form_Responses không kèm tiêu đề: vị trí các cột cần lấy tính từ cột C
// (C Họ tên, E Mã lớp, G Bài test, J Gmail, K Loại thi). Copy cả dòng từ cột A thì lùi thêm 2 cột.
const SHEET_FROM_C = { name: 0, className: 2, test: 4, email: 7, retakeType: 8 } as const;
const SHEET_MIN_CELLS = 9;
const TIMESTAMP = /^\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}:\d{2}/;

// Danh sách dán vào ô "Dán từ Google Sheet". Dòng đầu là tiêu đề thì đọc cột theo tên như file.
// Không có tiêu đề: 4–5 cột đọc theo thứ tự file mẫu (Họ tên, Gmail, Lớp, Bài test, Loại thi);
// từ 9 cột trở lên là vùng copy thẳng từ tab Form_Responses. Dòng đánh số từ 1, đúng dòng đã dán.
export function readRetakePastedRows(text: string): { rows: RetakeImportRow[], error?: string } {
  const raw = String(text ?? '').replace(/^\uFEFF/, '');
  if (!raw.trim()) return { rows: [], error: 'Chưa dán dữ liệu. Copy các cột Họ tên, Gmail, Lớp, Bài test, Loại thi từ Google Sheet rồi dán vào ô.' };
  const matrix = splitPastedText(raw);
  const columns = headerColumns(matrix[0] || []);
  if (REQUIRED.every(field => columns[field] !== undefined)) {
    return readRetakeImportRows(matrix, 'paste');
  }
  const shift = matrix.some(cells => TIMESTAMP.test(cells[0] || '')) ? 2 : 0;
  const rows: RetakeImportRow[] = [];
  for (const [index, cells] of matrix.entries()) {
    if (!cells.some(Boolean)) continue;
    const row = index + 1;
    if (cells.length >= SHEET_MIN_CELLS + shift) {
      const at = (offset: number) => cells[shift + offset] || '';
      const entry = { row, name: at(SHEET_FROM_C.name), email: at(SHEET_FROM_C.email), className: at(SHEET_FROM_C.className), test: at(SHEET_FROM_C.test), retakeType: at(SHEET_FROM_C.retakeType) };
      if (entry.name || entry.email || entry.className || entry.test) rows.push(entry);
      continue;
    }
    if (cells.length < 4) {
      const missing = RETAKE_IMPORT_HEADERS.slice(cells.length, 4).join(', ');
      return { rows: [], error: `Dòng ${row} thiếu cột: ${missing}. Thứ tự cột cần dán: ${RETAKE_IMPORT_HEADERS.join(', ')}.` };
    }
    if (cells.length > 5) {
      return { rows: [], error: `Dòng ${row} có ${cells.length} cột, không rõ thứ tự. Dán 5 cột theo file mẫu (${RETAKE_IMPORT_HEADERS.join(', ')}), hoặc bôi đen trên tab Form_Responses từ cột C đến cột K.` };
    }
    const [name, email, className, test, retakeType = ''] = cells;
    rows.push({ row, name, email, className, test, retakeType });
  }
  if (!rows.length) return { rows, error: 'Dữ liệu dán không có dòng học viên nào.' };
  if (rows.length > RETAKE_IMPORT_MAX_ROWS) return { rows: [], error: `Mỗi lần nhập tối đa ${RETAKE_IMPORT_MAX_ROWS} học viên; đã dán ${rows.length} dòng.` };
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
