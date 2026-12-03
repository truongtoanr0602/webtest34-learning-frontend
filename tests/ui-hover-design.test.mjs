// Quy tắc hover/đang chọn của DESIGN_SYSTEM.md §5.3, kiểm tra tĩnh trên toàn bộ CSS của Teacher Dashboard và màn làm bài.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../term-tests/', import.meta.url));

function cssFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : cssFiles(path);
    return name.endsWith('.css') ? [path] : [];
  });
}

// Các rule dạng `selector { khai báo }` (bỏ comment; @media lồng nhau vẫn bắt được rule bên trong).
function rules(file) {
  const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ file, selector: m[1].trim(), body: m[2] }));
}

const all = cssFiles(root).flatMap(rules);
const hover = all.filter(r => r.selector.includes(':hover'));
const neutralShadow = /^\s*(0|15|25)\s*,\s*(0|23|28)\s*,\s*(0|42|30)\s*,/;
const where = r => `${r.file.slice(root.length)}: ${r.selector.replace(/\s+/g, ' ').slice(0, 90)}`;

test('hover không nâng phần tử (translate/scale)', () => {
  const bad = hover.filter(r => /transform\s*:[^;]*(translate|scale)/.test(r.body)).map(where);
  assert.deepEqual(bad, []);
});

test('hover không dùng bóng màu phát sáng', () => {
  const bad = hover.filter(r => {
    const shadow = /box-shadow\s*:([^;]*)/.exec(r.body)?.[1];
    if (!shadow) return false;
    return [...shadow.matchAll(/rgba?\(([^)]*)\)/g)].some(m => !neutralShadow.test(m[1])) || /kpi-hover-color|brand-tab-color/.test(shadow);
  }).map(where);
  assert.deepEqual(bad, []);
});

test('rule button chung có độ ưu tiên 0 (:where) để card/tab là <button> không bị tô đỏ khi hover', () => {
  const foundation = rules(join(root, 'teacher-dashboard/styles/01-foundation.css'));
  assert.equal(foundation.some(r => /^button(:hover|:disabled|\s*$)/m.test(r.selector) && r.selector.split(',').some(s => /^\s*button\b/.test(s))), false);
  assert.ok(foundation.some(r => r.selector === ':where(button:hover:not(:disabled))'));
});

test('tab kỹ năng và tab đánh giá đang chọn: gạch chân, không nền đỏ đặc', () => {
  for (const selector of ['.skill-tab-btn.active', '.assessment-tab-btn.active']) {
    const active = all.filter(r => r.selector.split(',').map(s => s.trim()).includes(selector));
    assert.ok(active.length, selector);
    for (const r of active) {
      assert.doesNotMatch(r.body, /background\s*:\s*(var\(--izone-primary|#db0829|#e11d48)/, where(r));
    }
  }
});

test('card thông tin bài, hero phần thi, tiêu đề bài tập không có viền trái đỏ', () => {
  for (const selector of ['.selected-assignment-card', '.cbt-section-hero', '.cbt-exercise-heading']) {
    const own = all.filter(r => r.selector.split(',').map(s => s.trim()).includes(selector));
    assert.ok(own.length, selector);
    for (const r of own) assert.doesNotMatch(r.body, /border-left\s*:/, where(r));
  }
});
