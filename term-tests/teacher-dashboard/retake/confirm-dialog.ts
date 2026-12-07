// NGUỒN: file .ts này; confirm-dialog.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
// Hộp thoại xác nhận trong trang Buổi thi lại, thay confirm()/prompt() của trình duyệt.
// Trả về null khi người dùng huỷ (nút Huỷ, Esc); có ô nhập thì trả giá trị đã qua kiểm tra.
import { renderSvgIcon } from '../ui/icons.js';
import type { RetakeConfirmCopy } from './model.js';

export type ConfirmValidate = (raw: string) => { ok: true, value: number } | { ok: false, message: string };
export type ConfirmResult = { value: number | null } | null;

export function createConfirmDialog(dialog: HTMLDialogElement) {
  const form = dialog.querySelector('form')!;
  const q = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const title = q('#retake-confirm-title');
  const message = q('#retake-confirm-message');
  const icon = q('.retake-confirm-icon');
  const field = q('[data-confirm-field]');
  const label = q('[data-confirm-label]');
  const input = q<HTMLInputElement>('[data-confirm-input]');
  const error = q('[data-confirm-error]');
  const ok = q<HTMLButtonElement>('[data-confirm-ok]');
  const cancel = q<HTMLButtonElement>('[data-confirm-cancel]');
  let settle: ((result: ConfirmResult) => void) | null = null;
  let validate: ConfirmValidate | null = null;

  function finish(result: ConfirmResult) {
    const done = settle;
    settle = null;
    if (dialog.open) dialog.close();
    done?.(result);
  }

  function showError(text: string) {
    error.textContent = text;
    error.hidden = !text;
    input.setAttribute('aria-invalid', text ? 'true' : 'false');
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!validate) return finish({ value: null });
    const parsed = validate(input.value);
    if (!parsed.ok) { showError(parsed.message); input.focus(); return; }
    finish({ value: parsed.value });
  });
  input.addEventListener('input', () => showError(''));
  cancel.addEventListener('click', () => finish(null));
  // Esc: trình duyệt phát 'cancel' rồi tự đóng; đóng theo đường nào cũng tính là huỷ.
  dialog.addEventListener('close', () => { if (settle) finish(null); });

  return function ask(copy: RetakeConfirmCopy, check: ConfirmValidate | null = null): Promise<ConfirmResult> {
    if (settle) finish(null);
    dialog.dataset.tone = copy.tone;
    icon.innerHTML = renderSvgIcon(copy.tone === 'danger' ? 'alert' : 'info');
    title.textContent = copy.title;
    message.textContent = copy.message;
    ok.textContent = copy.confirmLabel;
    validate = copy.input ? check : null;
    field.hidden = !copy.input;
    label.textContent = copy.input?.label ?? '';
    input.value = copy.input?.value ?? '';
    showError('');
    return new Promise(resolve => {
      settle = resolve;
      dialog.showModal();
      // Thao tác nguy hiểm: con trỏ đứng ở Huỷ để Enter vô tình không xác nhận.
      (copy.input ? input : copy.tone === 'danger' ? cancel : ok).focus();
    });
  };
}
