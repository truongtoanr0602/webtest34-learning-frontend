import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSplitRatio,
  DEFAULT_SPLIT_RATIO,
  readWorkspacePrefs,
  writeWorkspacePrefs,
  workspaceStorageKey,
  isAsideCollapsed,
  splitRatioFromPointer,
  stepSplitRatio,
  nextAsideTop
} from '../term-tests/webtest-34-demo/candidate/exam-workspace.js';

const memoryStorage = (initial = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    data
  };
};

test('tỉ lệ chia đôi Reading nằm trong 35–65%, giá trị hỏng về 50/50', () => {
  assert.equal(DEFAULT_SPLIT_RATIO, 0.5);
  assert.equal(clampSplitRatio(0.2), 0.35);
  assert.equal(clampSplitRatio(0.9), 0.65);
  assert.equal(clampSplitRatio(0.42), 0.42);
  assert.equal(clampSplitRatio(Number.NaN), 0.5);
  assert.equal(clampSplitRatio('abc'), 0.5);
  assert.equal(clampSplitRatio(undefined), 0.5);
});

test('kéo thanh giữa: tỉ lệ tính theo vị trí con trỏ trong khung, đã giới hạn', () => {
  assert.equal(splitRatioFromPointer(600, { left: 100, width: 1000 }), 0.5);
  assert.equal(splitRatioFromPointer(150, { left: 100, width: 1000 }), 0.35);
  assert.equal(splitRatioFromPointer(1100, { left: 100, width: 1000 }), 0.65);
  assert.equal(splitRatioFromPointer(500, { left: 0, width: 0 }), 0.5, 'khung chưa có kích thước thì giữ mặc định');
});

test('phím mũi tên dịch thanh giữa 2%, Home về 50/50', () => {
  assert.equal(stepSplitRatio(0.5, 'ArrowLeft'), 0.48);
  assert.equal(stepSplitRatio(0.5, 'ArrowRight'), 0.52);
  assert.equal(stepSplitRatio(0.65, 'ArrowRight'), 0.65);
  assert.equal(stepSplitRatio(0.4, 'Home'), 0.5);
  assert.equal(stepSplitRatio(0.4, 'Enter'), null, 'phím khác không xử lý');
});

test('trạng thái mặc định: cột phải mở, hai thẻ mở, chia 50/50', () => {
  assert.deepEqual(readWorkspacePrefs(memoryStorage(), 'k'), {
    asideCollapsed: false,
    cards: { progress: false, qnav: false },
    splitRatio: 0.5
  });
});

test('lưu và đọc lại trạng thái; dữ liệu hỏng hoặc không có storage thì dùng mặc định', () => {
  const storage = memoryStorage();
  writeWorkspacePrefs(storage, 'k', { asideCollapsed: true, cards: { progress: true, qnav: false }, splitRatio: 0.9 });
  assert.deepEqual(readWorkspacePrefs(storage, 'k'), {
    asideCollapsed: true,
    cards: { progress: true, qnav: false },
    splitRatio: 0.65
  });
  assert.equal(readWorkspacePrefs(memoryStorage({ k: '{hỏng' }), 'k').asideCollapsed, false);
  assert.equal(readWorkspacePrefs(null, 'k').splitRatio, 0.5);
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(readWorkspacePrefs(throwing, 'k').asideCollapsed, false);
  assert.doesNotThrow(() => writeWorkspacePrefs(throwing, 'k', { asideCollapsed: true }));
});

test('khoá lưu theo từng học viên trên máy', () => {
  assert.equal(workspaceStorageKey('stu-1'), 'izone_cbt_workspace_stu-1');
  assert.equal(workspaceStorageKey(''), 'izone_cbt_workspace_guest');
});

test('phần Reading chia đôi tự thu cột phải; học viên mở lại thì chỉ có hiệu lực trong phần đó', () => {
  assert.equal(isAsideCollapsed({ preferred: false, splitActive: false, splitOverride: null }), false);
  assert.equal(isAsideCollapsed({ preferred: true, splitActive: false, splitOverride: null }), true);
  assert.equal(isAsideCollapsed({ preferred: false, splitActive: true, splitOverride: null }), true, 'vào Reading chia đôi: tự thu');
  assert.equal(isAsideCollapsed({ preferred: false, splitActive: true, splitOverride: false }), false, 'học viên mở lại trong phần Reading');
  assert.equal(isAsideCollapsed({ preferred: false, splitActive: false, splitOverride: false }), false);
});

test('cột phải vừa màn hình thì luôn bám dưới thanh trên', () => {
  const base = { viewportHeight: 1080, columnHeight: 827, topbarHeight: 57 };
  assert.equal(nextAsideTop({ ...base, current: Number.NaN, delta: 0 }), 69);
  assert.equal(nextAsideTop({ ...base, current: 69, delta: 500 }), 69);
  assert.equal(nextAsideTop({ ...base, current: 69, delta: -500 }), 69);
});

test('cột phải cao hơn màn hình trôi theo trang tới khi lộ đáy, cuộn lên thì trôi về đầu', () => {
  const base = { viewportHeight: 768, columnHeight: 827, topbarHeight: 57 };
  // minTop = 768 - 827 - 12 = -71; maxTop = 69
  assert.equal(nextAsideTop({ ...base, current: Number.NaN, delta: 0 }), 69);
  assert.equal(nextAsideTop({ ...base, current: 69, delta: 40 }), 29);
  assert.equal(nextAsideTop({ ...base, current: 29, delta: 1000 }), -71);
  assert.equal(nextAsideTop({ ...base, current: -71, delta: 300 }), -71);
  assert.equal(nextAsideTop({ ...base, current: -71, delta: -50 }), -21);
  assert.equal(nextAsideTop({ ...base, current: -21, delta: -1000 }), 69);
});
