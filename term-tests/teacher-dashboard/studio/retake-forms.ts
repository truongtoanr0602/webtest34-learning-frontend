// NGUỒN: file .ts này; retake-forms.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
// Khu "Đề thi lại" trong Test Studio: đề thi bù / thi nâng điểm của khối, tách khỏi lộ trình bài thi chính thức.
import { renderSvgIcon } from '../ui/icons.js';
import { escapeHtml } from '../ui/presentation.js';

export interface RetakeFormRow {
  formVersionId: string;
  title: string;
  testKey?: string | null;
  testTitle?: string | null;
  version?: number;
  status?: string;
  publishedAt?: string | null;
  usedInSession?: boolean;
}

// Mã khối của Test Studio (1/2/3) sang mã khối dùng trong bài được giao (03/34/45).
export function courseCodeForStudio(courseId: unknown): string {
  const id = Number(courseId);
  return id === 1 ? '03' : (id === 3 ? '45' : '34');
}

export function retakeStudioFormsPath(courseCode: string): string {
  return `/api/teacher/retake-forms?courseCode=${encodeURIComponent(courseCode)}&scope=studio`;
}

export function retakeFormStatusLabel(status: string | undefined): string {
  return status === 'published' ? 'Đã phát hành' : (status === 'draft' ? 'Bản nháp' : (status || '—'));
}

export interface CatalogTest { testKey?: string, title?: string, status?: string, sessionNumber?: number }

// Bài test của lộ trình khối có thể có đề thi lại (đã phát hành); đánh dấu bài đã có đề thi lại (mỗi bài một đề).
export function retakeTestOptions(catalog: CatalogTest[], forms: RetakeFormRow[]) {
  const taken = new Map(forms.filter(f => f.testKey).map(f => [f.testKey as string, f.title]));
  return catalog
    .filter(item => item.testKey && item.status === 'published')
    .sort((a, b) => (Number(a.sessionNumber) || 999) - (Number(b.sessionNumber) || 999))
    .map(item => ({ testKey: item.testKey as string, title: item.title || item.testKey as string, takenBy: taken.get(item.testKey as string) || null }));
}

// Thân yêu cầu tạo bản nháp đề thi lại: gắn mục đích + bài test được thay thế ngay, không chiếm dòng trong lộ trình khối.
export function retakeDraftBody({ courseId, title, durationMinutes, retakeTestKey }: { courseId: unknown, title: unknown, durationMinutes: unknown, retakeTestKey?: unknown }):
  { ok: true, body: Record<string, unknown> } | { ok: false, error: string } {
  const testKey = String(retakeTestKey ?? '').trim();
  if (!testKey) return { ok: false, error: 'Hãy chọn bài test mà đề thi lại này thay thế.' };
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) return { ok: false, error: 'Hãy nhập tên đề thi lại.' };
  if (cleanTitle.length > 200) return { ok: false, error: 'Tên đề quá dài (tối đa 200 ký tự).' };
  const minutes = Number(durationMinutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) return { ok: false, error: 'Thời lượng phải từ 1 đến 600 phút.' };
  return { ok: true, body: { courseId: Number(courseId), title: cleanTitle, durationMinutes: minutes, purpose: 'retake', retakeTestKey: testKey } };
}

export function retakeFormsSectionHtml(forms: RetakeFormRow[], courseCode: string, catalog: CatalogTest[] = []): string {
  const testOptions = retakeTestOptions(catalog, forms);
  const rows = forms.map(f => `
    <tr>
      <td>${f.testTitle ? escapeHtml(f.testTitle) : '<span class="retake-forms-error">Chưa gắn bài test</span>'}</td>
      <td><strong>${escapeHtml(f.title)}</strong>${f.version && f.version > 1 ? ` <span class="retake-forms-muted">· v${f.version}</span>` : ''}</td>
      <td><span class="retake-forms-badge" data-status="${escapeHtml(f.status || '')}">${escapeHtml(retakeFormStatusLabel(f.status))}</span></td>
      <td>${f.usedInSession ? 'Đang dùng trong buổi thi lại' : '<span class="retake-forms-muted">—</span>'}</td>
      <td class="retake-forms-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-retake-form-edit="${escapeHtml(f.formVersionId)}">${renderSvgIcon('edit', 'icon-inline')} Mở</button>
        <button type="button" class="btn btn-secondary btn-sm" data-retake-form-preview="${escapeHtml(f.formVersionId)}">${renderSvgIcon('eye', 'icon-inline')} Xem trước</button>
        ${f.usedInSession ? '' : `<button type="button" class="btn btn-secondary btn-sm" data-retake-form-delete="${escapeHtml(f.formVersionId)}" data-title="${escapeHtml(f.title)}">${renderSvgIcon('trash', 'icon-inline')} Xóa</button>`}
      </td>
    </tr>`).join('');
  return `
    <section class="retake-forms-section" aria-labelledby="retake-forms-title">
      <div class="retake-forms-head">
        <div>
          <h3 id="retake-forms-title">Đề thi lại · Khối ${escapeHtml(courseCode)}</h3>
          <p class="retake-forms-muted">Đề thi bù / thi nâng điểm. Không nằm trong lộ trình và không giao cho lớp; QM chọn đề khi xếp Buổi thi lại.</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-retake-form">+ Tạo đề thi lại</button>
      </div>
      <form id="retake-form-create" class="retake-forms-create" hidden novalidate>
        <label class="retake-forms-span">Dành cho bài test
          <select id="retake-form-test">
            <option value="">— Chọn bài test trong lộ trình —</option>
            ${testOptions.map(t => `<option value="${escapeHtml(t.testKey)}"${t.takenBy ? ' disabled' : ''}>${escapeHtml(t.title)}${t.takenBy ? ' (đã có đề thi lại)' : ''}</option>`).join('')}
          </select>
        </label>
        <label>Tên đề thi lại<input id="retake-form-title" type="text" maxlength="200" placeholder="Ví dụ: Term test 1 – Đề thi lại"></label>
        <label>Thời lượng (phút)<input id="retake-form-duration" type="number" min="1" max="600" value="60"></label>
        <div class="retake-forms-actions">
          <button type="submit" class="btn btn-primary btn-sm">Tạo và mở trình soạn đề</button>
          <button type="button" class="btn btn-secondary btn-sm" id="retake-form-cancel">Hủy</button>
        </div>
        <p id="retake-form-error" class="retake-forms-error" role="alert" hidden></p>
      </form>
      ${forms.length ? `<div class="retake-forms-table-wrap"><table class="retake-forms-table">
        <thead><tr><th>Bài test</th><th>Đề thi lại</th><th>Trạng thái</th><th>Sử dụng</th><th></th></tr></thead>
        <tbody>${rows}</tbody></table></div>`
      : '<p class="retake-forms-muted">Chưa có đề thi lại cho khối này.</p>'}
    </section>`;
}

export interface RetakeFormsSectionOptions {
  courseId: number;
  // Lộ trình bài test của khối (để chọn bài test mà đề thi lại thay thế).
  catalog?: CatalogTest[];
  request: (path: string, options?: Record<string, unknown>) => Promise<any>;
  onCreate: (body: Record<string, unknown>) => Promise<unknown> | unknown;
  onEdit: (formVersionId: string) => unknown;
  onPreview: (formVersionId: string) => unknown;
  onDelete: (args: { formVersionId: string, title: string }) => unknown;
}

// Gắn khu "Đề thi lại" vào cuối màn lộ trình; lỗi tải chỉ hiện trong khu này, không làm hỏng lộ trình.
export async function mountRetakeFormsSection(container: HTMLElement, options: RetakeFormsSectionOptions): Promise<void> {
  // Container giả (test) hoặc đã bị gỡ: bỏ qua, không làm hỏng màn lộ trình.
  if (typeof container?.appendChild !== 'function' || typeof document === 'undefined') return;
  const host = document.createElement('div');
  host.className = 'retake-forms-host';
  container.appendChild(host);
  const courseCode = courseCodeForStudio(options.courseId);
  let forms: RetakeFormRow[] = [];
  try {
    forms = (await options.request(retakeStudioFormsPath(courseCode)))?.forms || [];
  } catch (error) {
    host.innerHTML = `<section class="retake-forms-section"><p class="retake-forms-error">Không tải được đề thi lại: ${escapeHtml((error as Error).message || 'Lỗi kết nối')}</p></section>`;
    return;
  }
  if (!host.isConnected) return;
  host.innerHTML = retakeFormsSectionHtml(forms, courseCode, options.catalog || []);

  const createForm = host.querySelector<HTMLFormElement>('#retake-form-create')!;
  const errorEl = host.querySelector<HTMLElement>('#retake-form-error')!;
  host.querySelector('#btn-add-retake-form')?.addEventListener('click', () => {
    createForm.hidden = false;
    host.querySelector<HTMLSelectElement>('#retake-form-test')?.focus();
  });
  const testSelect = host.querySelector<HTMLSelectElement>('#retake-form-test');
  const titleInput = host.querySelector<HTMLInputElement>('#retake-form-title');
  testSelect?.addEventListener('change', () => {
    const chosen = testSelect.selectedOptions[0]?.textContent?.trim();
    if (titleInput && chosen && testSelect.value && !titleInput.value.trim()) titleInput.value = `${chosen} – Đề thi lại`;
  });
  host.querySelector('#retake-form-cancel')?.addEventListener('click', () => { createForm.hidden = true; errorEl.hidden = true; });
  createForm.addEventListener('submit', async event => {
    event.preventDefault();
    const parsed = retakeDraftBody({
      courseId: options.courseId,
      retakeTestKey: host.querySelector<HTMLSelectElement>('#retake-form-test')?.value,
      title: host.querySelector<HTMLInputElement>('#retake-form-title')?.value,
      durationMinutes: host.querySelector<HTMLInputElement>('#retake-form-duration')?.value
    });
    if (!parsed.ok) { errorEl.textContent = parsed.error; errorEl.hidden = false; return; }
    errorEl.hidden = true;
    await options.onCreate(parsed.body);
  });
  host.addEventListener('click', event => {
    const target = event.target as HTMLElement;
    const edit = target.closest<HTMLElement>('[data-retake-form-edit]');
    const preview = target.closest<HTMLElement>('[data-retake-form-preview]');
    const del = target.closest<HTMLElement>('[data-retake-form-delete]');
    if (edit) options.onEdit(edit.dataset.retakeFormEdit!);
    if (preview) options.onPreview(preview.dataset.retakeFormPreview!);
    if (del && confirm(`Xóa đề thi lại "${del.dataset.title || ''}"?`)) {
      options.onDelete({ formVersionId: del.dataset.retakeFormDelete!, title: del.dataset.title || '' });
    }
  });
}
