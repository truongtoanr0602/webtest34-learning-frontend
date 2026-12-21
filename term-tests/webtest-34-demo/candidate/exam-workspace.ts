// Không gian làm bài của học viên trên máy tính: thu gọn cột phải thành dải hẹp, gập từng thẻ, kéo tỉ lệ chia đôi
// Reading. Trạng thái lưu trên máy theo từng học viên (localStorage), không gửi về máy chủ.
// NGUỒN: file .ts này; exam-workspace.js do `npm run build` sinh ra. Giao diện chỉ áp từ 1024px (CSS trong dynamic-test.css).

export const DEFAULT_SPLIT_RATIO = 0.5;
const MIN_SPLIT_RATIO = 0.35;
const MAX_SPLIT_RATIO = 0.65;
const SPLIT_STEP = 0.02;

export type WorkspaceCard = 'progress' | 'qnav';
export interface WorkspacePrefs {
  asideCollapsed: boolean;
  cards: Record<WorkspaceCard, boolean>;
  splitRatio: number;
}
interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void }

const round2 = (value: number) => Math.round(value * 100) / 100;

export function clampSplitRatio(value: unknown): number {
  const ratio = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(ratio)) return DEFAULT_SPLIT_RATIO;
  return round2(Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio)));
}

export function splitRatioFromPointer(clientX: number, rect: { left: number, width: number }): number {
  if (!rect || !(rect.width > 0)) return DEFAULT_SPLIT_RATIO;
  return clampSplitRatio((clientX - rect.left) / rect.width);
}

// Bàn phím trên thanh giữa: mũi tên dịch 2%, Home về 50/50; phím khác trả null để không chặn.
export function stepSplitRatio(current: number, key: string): number | null {
  if (key === 'ArrowLeft') return clampSplitRatio(current - SPLIT_STEP);
  if (key === 'ArrowRight') return clampSplitRatio(current + SPLIT_STEP);
  if (key === 'Home') return DEFAULT_SPLIT_RATIO;
  return null;
}

export const workspaceStorageKey = (studentRef: unknown) => `izone_cbt_workspace_${String(studentRef || '') || 'guest'}`;

const defaultPrefs = (): WorkspacePrefs => ({
  asideCollapsed: false,
  cards: { progress: false, qnav: false },
  splitRatio: DEFAULT_SPLIT_RATIO
});

export function readWorkspacePrefs(storage: StorageLike | null | undefined, key: string): WorkspacePrefs {
  const prefs = defaultPrefs();
  let raw: any = null;
  try {
    raw = JSON.parse(storage?.getItem(key) || 'null');
  } catch {
    return prefs;
  }
  if (!raw || typeof raw !== 'object') return prefs;
  prefs.asideCollapsed = raw.asideCollapsed === true;
  prefs.cards.progress = raw.cards?.progress === true;
  prefs.cards.qnav = raw.cards?.qnav === true;
  prefs.splitRatio = clampSplitRatio(raw.splitRatio);
  return prefs;
}

export function writeWorkspacePrefs(storage: StorageLike | null | undefined, key: string, prefs: Partial<WorkspacePrefs>) {
  const value = {
    asideCollapsed: prefs.asideCollapsed === true,
    cards: { progress: prefs.cards?.progress === true, qnav: prefs.cards?.qnav === true },
    splitRatio: clampSplitRatio(prefs.splitRatio)
  };
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Trình duyệt chặn lưu (chế độ riêng tư, đầy bộ nhớ): vẫn làm bài bình thường, chỉ không nhớ bố cục.
  }
}

// Phần Reading chia đôi tự thu cột phải; học viên bấm mở/thu trong phần đó chỉ có hiệu lực tới khi rời phần.
export function isAsideCollapsed({ preferred, splitActive, splitOverride }: { preferred: boolean, splitActive: boolean, splitOverride: boolean | null }) {
  if (!splitActive) return preferred;
  return splitOverride ?? true;
}

export function initExamWorkspace(rootEl: HTMLElement, { studentRef, storage }: { studentRef?: unknown, storage?: StorageLike | null } = {}) {
  const shell = rootEl.querySelector<HTMLElement>('.cbt-exam-shell');
  if (!shell) return { syncSection() {} };
  const key = workspaceStorageKey(studentRef);
  const store = storage === undefined ? safeLocalStorage() : storage;
  const prefs = readWorkspacePrefs(store, key);
  let splitActive = false;
  let splitOverride: boolean | null = null;
  let activeCard: Element | null = null;
  const save = () => writeWorkspacePrefs(store, key, prefs);

  const applyAside = () => {
    const collapsed = isAsideCollapsed({ preferred: prefs.asideCollapsed, splitActive, splitOverride });
    shell.dataset.aside = collapsed ? 'collapsed' : 'open';
    shell.querySelectorAll<HTMLElement>('[data-aside-toggle]').forEach(btn => btn.setAttribute('aria-expanded', String(!collapsed)));
  };
  const applyCards = () => {
    (Object.keys(prefs.cards) as WorkspaceCard[]).forEach(card => {
      const collapsed = prefs.cards[card];
      shell.querySelector<HTMLElement>(`[data-workspace-card="${card}"]`)?.setAttribute('data-collapsed', String(collapsed));
      shell.querySelector<HTMLElement>(`[data-card-toggle="${card}"]`)?.setAttribute('aria-expanded', String(!collapsed));
    });
  };
  const applySplit = () => {
    shell.style.setProperty('--cbt-split-a', `${prefs.splitRatio}fr`);
    shell.style.setProperty('--cbt-split-b', `${round2(1 - prefs.splitRatio)}fr`);
    const now = String(Math.round(prefs.splitRatio * 100));
    shell.querySelectorAll<HTMLElement>('.cbt-split-divider').forEach(divider => divider.setAttribute('aria-valuenow', now));
  };
  const setRatio = (ratio: number, persist: boolean) => {
    prefs.splitRatio = clampSplitRatio(ratio);
    applySplit();
    if (persist) save();
  };

  shell.querySelectorAll<HTMLElement>('[data-aside-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const collapsed = isAsideCollapsed({ preferred: prefs.asideCollapsed, splitActive, splitOverride });
      if (splitActive) {
        splitOverride = !collapsed;
      } else {
        prefs.asideCollapsed = !collapsed;
        save();
      }
      applyAside();
    });
  });
  shell.querySelectorAll<HTMLElement>('[data-card-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const card = btn.getAttribute('data-card-toggle') as WorkspaceCard;
      if (!(card in prefs.cards)) return;
      prefs.cards[card] = !prefs.cards[card];
      save();
      applyCards();
    });
  });
  shell.querySelectorAll<HTMLElement>('.cbt-split-divider').forEach(divider => {
    const pane = divider.closest<HTMLElement>('.cbt-split-pane');
    if (!pane) return;
    divider.addEventListener('pointerdown', (event: PointerEvent) => {
      event.preventDefault();
      divider.setPointerCapture?.(event.pointerId);
      divider.classList.add('is-dragging');
      const move = (e: PointerEvent) => setRatio(splitRatioFromPointer(e.clientX, pane.getBoundingClientRect()), false);
      const end = () => {
        divider.classList.remove('is-dragging');
        divider.removeEventListener('pointermove', move);
        divider.removeEventListener('pointerup', end);
        divider.removeEventListener('pointercancel', end);
        save();
      };
      divider.addEventListener('pointermove', move);
      divider.addEventListener('pointerup', end);
      divider.addEventListener('pointercancel', end);
    });
    divider.addEventListener('dblclick', () => setRatio(DEFAULT_SPLIT_RATIO, true));
    divider.addEventListener('keydown', (event: KeyboardEvent) => {
      const next = stepSplitRatio(prefs.splitRatio, event.key);
      if (next === null) return;
      event.preventDefault();
      setRatio(next, true);
    });
  });

  // Gọi sau mỗi lần đổi phần: phần đang mở có chia đôi Reading thì tự thu cột phải.
  const syncSection = () => {
    const card = shell.querySelector('.simulation-section-card.active');
    if (card !== activeCard) splitOverride = null;
    activeCard = card;
    splitActive = Boolean(card?.querySelector('.cbt-split-pane'));
    applyAside();
  };

  applyCards();
  applySplit();
  syncSection();
  return { syncSection };
}

function safeLocalStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
