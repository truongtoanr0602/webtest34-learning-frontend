import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rescaleRubricV2ToMaxScore,
  findRubricV2ScoreMismatches
} from '../term-tests/teacher-dashboard/studio/draft-model.js';

const tiers = [{ maxErrors: 0, ratio: 1 }, { maxErrors: 2, ratio: 0.5 }];
const speaking34 = () => ({
  scoringVersion: 'izone-rubric-v2', variant: 'speaking_text', level: '34', maxScore: 4, criteria: [],
  requirements: [
    { id: 'idea_1', mode: 'partial', label: 'A', maxScore: 1 },
    { id: 'idea_2', mode: 'partial', label: 'B', maxScore: 1 },
    { id: 'idea_3', mode: 'partial', label: 'C', maxScore: 1 }
  ],
  language: { maxScore: 1, tiers }
});

test('đổi điểm câu: Grammar/Vocab nhận phần còn lại, điểm các yêu cầu giữ nguyên', () => {
  const result = rescaleRubricV2ToMaxScore(speaking34(), 6);
  assert.equal(result.ok, true);
  assert.equal(result.rubric.maxScore, 6);
  assert.deepEqual(result.rubric.requirements.map(r => r.maxScore), [1, 1, 1]);
  assert.equal(result.rubric.language.maxScore, 3);
  assert.deepEqual(result.rubric.language.tiers, tiers);
});

test('giảm điểm câu: Grammar/Vocab giảm theo (10 → 9 với yêu cầu 2,5)', () => {
  const rubric = { ...speaking34(), maxScore: 10, requirements: [{ id: 'idea_1', mode: 'partial', label: 'Task', maxScore: 2.5 }], language: { maxScore: 7.5, tiers } };
  const result = rescaleRubricV2ToMaxScore(rubric, 9);
  assert.equal(result.ok, true);
  assert.equal(result.rubric.language.maxScore, 6.5);
});

test('không có Grammar/Vocab: điểm các yêu cầu chia lại theo tỉ lệ cho đủ điểm câu', () => {
  const rubric = {
    scoringVersion: 'izone-rubric-v2', variant: 'speaking_text', level: '45', maxScore: 5, criteria: [],
    requirements: [
      { id: 'idea_1', mode: 'partial', label: 'Task', maxScore: 2.5 },
      { id: 'idea_2', mode: 'partial', label: 'Vocab & Grammar', maxScore: 2.5 }
    ]
  };
  const result = rescaleRubricV2ToMaxScore(rubric, 10);
  assert.equal(result.ok, true);
  assert.deepEqual(result.rubric.requirements.map(r => r.maxScore), [5, 5]);
  assert.equal(result.rubric.language, undefined);
  const odd = rescaleRubricV2ToMaxScore({ ...rubric, requirements: [...rubric.requirements, { id: 'idea_3', mode: 'partial', label: 'X', maxScore: 2.5 }], maxScore: 7.5 }, 10);
  assert.equal(odd.rubric.requirements.reduce((s, r) => s + r.maxScore, 0), 10);
});

test('điểm câu không còn chỗ cho Grammar/Vocab: báo lỗi, không sửa rubric', () => {
  const original = speaking34();
  const result = rescaleRubricV2ToMaxScore(original, 3);
  assert.equal(result.ok, false);
  assert.match(result.message, /Điểm các yêu cầu \(3\).*điểm của câu \(3\)/);
  assert.equal(original.language.maxScore, 1);
  assert.equal(rescaleRubricV2ToMaxScore(original, 0).ok, false);
});

test('rubric cũ (không phải v2) không thuộc phạm vi hàm này', () => {
  const result = rescaleRubricV2ToMaxScore({ scoringVersion: 'rubric_async_custom', maxScore: 4, criteria: [] }, 6);
  assert.equal(result.ok, false);
});

test('kiểm trước khi lưu: chỉ ra câu có rubric lệch tổng điểm hoặc lệch điểm câu', () => {
  const ok = speaking34();
  const wrongTotal = { ...speaking34(), maxScore: 6 };
  const wrongItem = speaking34();
  const blocks = [{ items: [
    { itemVersionId: 'a', position: 1, maxScore: 4, graderType: 'rubric_async' },
    { itemVersionId: 'b', position: 3, maxScore: 6, graderType: 'rubric_async' },
    { itemVersionId: 'c', position: 5, maxScore: 6, graderType: 'rubric_async' },
    { itemVersionId: 'd', position: 7, maxScore: 1, graderType: 'exact_option' }
  ] }];
  const gradingKey = { items: { a: { rubric: ok }, b: { rubric: wrongTotal }, c: { rubric: wrongItem }, d: { expectedOptionId: 'A' } } };
  const messages = findRubricV2ScoreMismatches(blocks, gradingKey);
  assert.equal(messages.length, 2);
  assert.match(messages[0], /Câu 3: .*4.*6/);
  assert.match(messages[1], /Câu 5: .*4.*6/);
});

function mockContainer() {
  const children = new Map();
  return {
    innerHTML: '',
    scrollTop: 0,
    addEventListener() {},
    removeEventListener() {},
    querySelectorAll() { return []; },
    querySelector(selector) {
      if (!children.has(selector)) {
        const listeners = [];
        children.set(selector, {
          innerHTML: '', className: '', value: '', disabled: false, style: {},
          getAttribute() { return null; }, setAttribute() {},
          querySelector() { return null; }, querySelectorAll() { return []; },
          classList: { add() {}, remove() {}, contains() { return false; } },
          addEventListener(type, fn) { if (type === 'click') listeners.push(fn); },
          removeEventListener() {},
          click() { for (const fn of listeners) fn({ type: 'click', target: this, preventDefault() {} }); }
        });
      }
      return children.get(selector);
    }
  };
}

test('Lưu bản nháp bị chặn khi rubric v2 lệch tổng điểm, kèm số câu lệch', async () => {
  const { mountBuilder, clearActiveUnsavedChanges } = await import('../term-tests/teacher-dashboard/app.js');
  clearActiveUnsavedChanges();
  const container = mockContainer();
  let saveCalls = 0;
  const form = {
    formVersionId: 'fv-rubric', version: 1, status: 'draft', title: 'Đề', durationMinutes: 45, submissionCount: 0,
    blocks: [{ blockId: 'b1', checkpoint: 1, title: 'Speaking', exercises: [{ exerciseId: 'ex1', exerciseNumber: 1, title: 'Speaking', itemIds: ['sp1'] }],
      items: [{ itemVersionId: 'sp1', exerciseId: 'ex1', position: 3, prompt: 'Talk', interactionType: 'long_text', graderType: 'rubric_async', maxScore: 6 }] }],
    gradingKey: { items: { sp1: { graderType: 'rubric_async', rubricCode: 'izone-rubric-v2', rubric: { ...speaking34(), maxScore: 6 } } } }
  };
  const handle = mountBuilder(container, form, { onSaveDraft: async () => { saveCalls++; return { version: 2 }; } });
  container.querySelector('#btn-save-draft').click();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(saveCalls, 0);
  const status = container.querySelector('#builder-status-msg');
  assert.match(status.className, /error/);
  assert.match(status.innerHTML, /Câu 3: các thành phần rubric cộng lại 4 điểm, nhưng câu có 6 điểm/);
  handle.dispose();
});
