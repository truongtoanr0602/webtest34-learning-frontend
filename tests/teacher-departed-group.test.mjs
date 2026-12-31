import test from 'node:test';
import assert from 'node:assert/strict';
import { departedGroupHtml } from '../term-tests/teacher-dashboard/results/presentation.js';

test('nhóm "Không còn trong lớp" thu gọn, đếm đúng và escape tên', () => {
  assert.equal(departedGroupHtml([]), '');
  assert.equal(departedGroupHtml(undefined), '');
  const html = departedGroupHtml([{ name: '<b>A</b>', email: 'a@example.test' }, { name: 'B' }]);
  assert.match(html, /^<details class="departed-group"><summary>Không còn trong lớp \(2\)<\/summary>/);
  assert.ok(html.includes('&lt;b&gt;A&lt;/b&gt; · a@example.test'));
  assert.ok(!html.includes('<b>'));
});
