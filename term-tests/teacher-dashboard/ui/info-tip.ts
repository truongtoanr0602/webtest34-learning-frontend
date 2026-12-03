// NGUỒN: file .ts này; info-tip.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
// Tooltip ⓘ cho phần giải thích tĩnh (không dùng thuộc tính title):
//   <span class="info-tip"><button class="info-tip-btn" aria-describedby="x" aria-expanded="false">…</button>
//   <span class="info-tip-pop" role="tooltip" id="x">…</span></span>
// Hiện khi rê chuột hoặc focus bàn phím (CSS); bấm/chạm để ghim mở; bấm ra ngoài hoặc Esc để đóng.

interface Listener {
  listen(target: EventTarget, type: string, handler: (event: Event) => void): void;
}

export function bindInfoTips(root: ParentNode & EventTarget, lifecycle: Listener) {
  const tips = () => Array.from(root.querySelectorAll<HTMLElement>('.info-tip'));
  const setOpen = (tip: HTMLElement, open: boolean) => {
    tip.classList.toggle('open', open);
    tip.querySelector('.info-tip-btn')?.setAttribute('aria-expanded', String(open));
  };

  lifecycle.listen(root, 'click', event => {
    const target = event.target as Element | null;
    const button = target?.closest?.('.info-tip-btn');
    const owner = button?.closest<HTMLElement>('.info-tip') || null;
    for (const tip of tips()) {
      if (tip === owner) {
        const open = !tip.classList.contains('open');
        tip.classList.remove('dismissed');
        setOpen(tip, open);
      } else if (!tip.contains(target)) {
        setOpen(tip, false);
      }
    }
  });

  lifecycle.listen(root, 'keydown', event => {
    if ((event as KeyboardEvent).key !== 'Escape') return;
    for (const tip of tips()) {
      if (!tip.classList.contains('open') && !tip.matches(':hover, :focus-within')) continue;
      setOpen(tip, false);
      tip.classList.add('dismissed');
    }
  });

  // Esc ẩn cả khi đang hover/focus; rời chuột hoặc rời focus thì lần sau hiện lại bình thường.
  const reset = (event: Event) => {
    const tip = (event.target as Element | null)?.closest?.<HTMLElement>('.info-tip');
    if (tip) tip.classList.remove('dismissed');
  };
  lifecycle.listen(root, 'focusout', reset);
  lifecycle.listen(root, 'mouseout', reset);
}
