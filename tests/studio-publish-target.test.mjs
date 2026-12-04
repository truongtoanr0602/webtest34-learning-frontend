import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPublishTargetKey } from '../term-tests/teacher-dashboard/studio/catalog.js';

const catalog = [
  { testKey: '34-p1t1', title: 'IZONE · Khối 34 (Phase 1) · Test 1' },
  { testKey: '34-p1t2', title: 'IZONE · Khối 34 (Phase 1) · Test 2' }
];

test('phát hành thay thế: không bao giờ tự chọn ô đầu tiên khi bản nháp không cho biết ô nào', () => {
  assert.equal(defaultPublishTargetKey(catalog, {}), '');
  assert.equal(defaultPublishTargetKey(catalog, { title: 'Đề mới chưa có trong danh mục' }), '');
});

test('chọn sẵn ô ghi trong bản nháp, nếu không thì ô có cùng tên đề', () => {
  assert.equal(defaultPublishTargetKey(catalog, { testKey: '34-p1t2' }), '34-p1t2');
  assert.equal(defaultPublishTargetKey(catalog, { testKey: 'khong-co', title: ' izone · khối 34 (phase 1) ·  test 2 ' }), '34-p1t2');
});

test('nhiều ô cùng tên thì không đoán', () => {
  assert.equal(defaultPublishTargetKey([...catalog, { testKey: '34-x', title: catalog[1].title }], { title: catalog[1].title }), '');
});
