// Không gian làm bài của học viên trên máy tính: thu gọn cột phải thành dải hẹp, gập từng thẻ, kéo tỉ lệ chia đôi
// Reading. Trạng thái lưu trên máy theo từng học viên (localStorage), không gửi về máy chủ.
// NGUỒN: file .ts này; exam-workspace.js do `npm run build` sinh ra. Giao diện chỉ áp từ 1024px (CSS trong dynamic-test.css).
export const DEFAULT_SPLIT_RATIO = 0.5;
const MIN_SPLIT_RATIO = 0.35;
const MAX_SPLIT_RATIO = 0.65;
const SPLIT_STEP = 0.02;
const round2 = (value) => Math.round(value * 100) / 100;
export function clampSplitRatio(value) {
    const ratio = typeof value === 'number' ? value : Number.NaN;
    if (!Number.isFinite(ratio))
        return DEFAULT_SPLIT_RATIO;
    return round2(Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio)));
}
export function splitRatioFromPointer(clientX, rect) {
    if (!rect || !(rect.width > 0))
        return DEFAULT_SPLIT_RATIO;
    return clampSplitRatio((clientX - rect.left) / rect.width);
}
// Bàn phím trên thanh giữa: mũi tên dịch 2%, Home về 50/50; phím khác trả null để không chặn.
export function stepSplitRatio(current, key) {
    if (key === 'ArrowLeft')
        return clampSplitRatio(current - SPLIT_STEP);
    if (key === 'ArrowRight')
        return clampSplitRatio(current + SPLIT_STEP);
    if (key === 'Home')
        return DEFAULT_SPLIT_RATIO;
    return null;
}
export const workspaceStorageKey = (studentRef) => `izone_cbt_workspace_${String(studentRef || '') || 'guest'}`;
const defaultPrefs = () => ({
    asideCollapsed: false,
    cards: { progress: false, qnav: false },
    splitRatio: DEFAULT_SPLIT_RATIO
});
export function readWorkspacePrefs(storage, key) {
    const prefs = defaultPrefs();
    let raw = null;
    try {
        raw = JSON.parse(storage?.getItem(key) || 'null');
    }
    catch {
        return prefs;
    }
    if (!raw || typeof raw !== 'object')
        return prefs;
    prefs.asideCollapsed = raw.asideCollapsed === true;
    prefs.cards.progress = raw.cards?.progress === true;
    prefs.cards.qnav = raw.cards?.qnav === true;
    prefs.splitRatio = clampSplitRatio(raw.splitRatio);
    return prefs;
}
export function writeWorkspacePrefs(storage, key, prefs) {
    const value = {
        asideCollapsed: prefs.asideCollapsed === true,
        cards: { progress: prefs.cards?.progress === true, qnav: prefs.cards?.qnav === true },
        splitRatio: clampSplitRatio(prefs.splitRatio)
    };
    try {
        storage?.setItem(key, JSON.stringify(value));
    }
    catch {
        // Trình duyệt chặn lưu (chế độ riêng tư, đầy bộ nhớ): vẫn làm bài bình thường, chỉ không nhớ bố cục.
    }
}
// Phần Reading chia đôi tự thu cột phải; học viên bấm mở/thu trong phần đó chỉ có hiệu lực tới khi rời phần.
export function isAsideCollapsed({ preferred, splitActive, splitOverride }) {
    if (!splitActive)
        return preferred;
    return splitOverride ?? true;
}
export function initExamWorkspace(rootEl, { studentRef, storage } = {}) {
    const shell = rootEl.querySelector('.cbt-exam-shell');
    if (!shell)
        return { syncSection() { } };
    const key = workspaceStorageKey(studentRef);
    const store = storage === undefined ? safeLocalStorage() : storage;
    const prefs = readWorkspacePrefs(store, key);
    let splitActive = false;
    let splitOverride = null;
    let activeCard = null;
    const save = () => writeWorkspacePrefs(store, key, prefs);
    const applyAside = () => {
        const collapsed = isAsideCollapsed({ preferred: prefs.asideCollapsed, splitActive, splitOverride });
        shell.dataset.aside = collapsed ? 'collapsed' : 'open';
        shell.querySelectorAll('[data-aside-toggle]').forEach(btn => btn.setAttribute('aria-expanded', String(!collapsed)));
    };
    const applyCards = () => {
        Object.keys(prefs.cards).forEach(card => {
            const collapsed = prefs.cards[card];
            shell.querySelector(`[data-workspace-card="${card}"]`)?.setAttribute('data-collapsed', String(collapsed));
            shell.querySelector(`[data-card-toggle="${card}"]`)?.setAttribute('aria-expanded', String(!collapsed));
        });
    };
    const applySplit = () => {
        shell.style.setProperty('--cbt-split-a', `${prefs.splitRatio}fr`);
        shell.style.setProperty('--cbt-split-b', `${round2(1 - prefs.splitRatio)}fr`);
        const now = String(Math.round(prefs.splitRatio * 100));
        shell.querySelectorAll('.cbt-split-divider').forEach(divider => divider.setAttribute('aria-valuenow', now));
    };
    const setRatio = (ratio, persist) => {
        prefs.splitRatio = clampSplitRatio(ratio);
        applySplit();
        if (persist)
            save();
    };
    shell.querySelectorAll('[data-aside-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
            const collapsed = isAsideCollapsed({ preferred: prefs.asideCollapsed, splitActive, splitOverride });
            if (splitActive) {
                splitOverride = !collapsed;
            }
            else {
                prefs.asideCollapsed = !collapsed;
                save();
            }
            applyAside();
        });
    });
    shell.querySelectorAll('[data-card-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
            const card = btn.getAttribute('data-card-toggle');
            if (!(card in prefs.cards))
                return;
            prefs.cards[card] = !prefs.cards[card];
            save();
            applyCards();
        });
    });
    shell.querySelectorAll('.cbt-split-divider').forEach(divider => {
        const pane = divider.closest('.cbt-split-pane');
        if (!pane)
            return;
        divider.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            divider.setPointerCapture?.(event.pointerId);
            divider.classList.add('is-dragging');
            const move = (e) => setRatio(splitRatioFromPointer(e.clientX, pane.getBoundingClientRect()), false);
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
        divider.addEventListener('keydown', (event) => {
            const next = stepSplitRatio(prefs.splitRatio, event.key);
            if (next === null)
                return;
            event.preventDefault();
            setRatio(next, true);
        });
    });
    // Gọi sau mỗi lần đổi phần: phần đang mở có chia đôi Reading thì tự thu cột phải.
    const syncSection = () => {
        const card = shell.querySelector('.simulation-section-card.active');
        if (card !== activeCard)
            splitOverride = null;
        activeCard = card;
        splitActive = Boolean(card?.querySelector('.cbt-split-pane'));
        applyAside();
    };
    applyCards();
    applySplit();
    syncSection();
    return { syncSection };
}
function safeLocalStorage() {
    try {
        return globalThis.localStorage ?? null;
    }
    catch {
        return null;
    }
}
