import test from 'node:test';
import assert from 'node:assert/strict';
import {
  expandSentenceVariants,
  renderTestBuilderView
} from '../term-tests/teacher-dashboard/app.js';

// Bộ sinh biến thể (issue #54): chỉ sinh biến thể khác chữ. Khác biệt kiểu gõ (gạch nối, dấu cuối câu, nháy cong,
// tước hiệu, rút gọn, chính tả Anh–Mỹ) do backend tự bỏ qua lúc chấm nên không sinh nữa.
test('expandSentenceVariants không sinh biến thể kiểu gõ mà backend đã tự bỏ qua', () => {
  const fan = expandSentenceVariants(["I'm a big fan of nature."]);
  assert.deepEqual(fan, ["I'm a big fan of nature."]);
  assert.deepEqual(expandSentenceVariants(['non-governmental']), ['non-governmental']);
  assert.deepEqual(expandSentenceVariants(['Mr. A']), ['Mr. A']);
  assert.deepEqual(expandSentenceVariants(['colour and theatre']), ['colour and theatre']);
  assert.deepEqual(expandSentenceVariants(['the park']), ['the park']);
  assert.deepEqual(expandSentenceVariants(['New York']), ['New York']);
});

test('expandSentenceVariants vẫn bỏ dấu phẩy vì backend không bỏ qua dấu phẩy', () => {
  assert.deepEqual(expandSentenceVariants(["don't, stop"]), ["don't, stop", "don't stop"]);
});

test('expandSentenceVariants không sinh câu sai nghĩa', () => {
  assert.ok(!expandSentenceVariants(['I was so tired']).some(v => /someone/.test(v)));
  assert.ok(!expandSentenceVariants(['There is no way out']).some(v => /number/.test(v)));
  assert.ok(expandSentenceVariants(['Room no. 5']).includes('Room number 5'));
  assert.ok(expandSentenceVariants(['number 7']).includes('no. 7'));
  assert.ok(!expandSentenceVariants(['I am 5 m tall and m']).some(v => /metres tall and metres/.test(v)));
});

test('expandSentenceVariants giữ các họ biến thể khác chữ', () => {
  assert.equal(expandSentenceVariants(['hospital']).includes('the hospital'), false);
  const cars = expandSentenceVariants(['car(s)']);
  assert.ok(cars.includes('car') && cars.includes('cars'));
  const hospital = expandSentenceVariants(['(the) hospital']);
  assert.ok(hospital.includes('hospital') && hospital.includes('the hospital'));
  assert.ok(expandSentenceVariants(['help sb with sth']).includes('help somebody with something'));
  assert.ok(expandSentenceVariants(['go somewhere']).includes('go sw'));
  assert.ok(!expandSentenceVariants(['sbx sthy']).some(v => /somebody|something/.test(v)), 'chỉ khi đứng riêng');
  const units = expandSentenceVariants(['5 km and 2 hrs']);
  assert.ok(units.some(v => v.includes('5 kilometres')) && units.some(v => v.includes('2 hours')));
  const abbr = expandSentenceVariants(['approx. 20 dept.']);
  assert.ok(abbr.some(v => v.includes('approximately')) && abbr.some(v => v.includes('department')));
  const nums = expandSentenceVariants(['1st floor, 3 books']);
  assert.ok(nums.some(v => v.includes('first floor')) && nums.some(v => v.includes('three books')));
  assert.ok(expandSentenceVariants(['$5']).includes('5 dollars'));
  assert.ok(expandSentenceVariants(['20%']).includes('20 percent'));
  for (const [from, to] of [['well-being', 'wellbeing'], ['timetable', 'time table'], ['post box', 'postbox'], ['email', 'e-mail'], ['weekend', 'week end'], ['online', 'on-line'], ['website', 'web site'], ['homework', 'home work']]) {
    assert.ok(expandSentenceVariants([from]).includes(to), `${from} -> ${to}`);
  }
  assert.ok(!expandSentenceVariants(['ice cream']).some(v => v === 'icecream'), 'từ ghép ngoài danh sách không bị bịa');
});

test('expandSentenceVariantsWithInfo giới hạn 30, giữ đáp án gốc trước, báo khi phải cắt', async () => {
  const { expandSentenceVariantsWithInfo } = await import('../term-tests/teacher-dashboard/studio/question-content.js');
  const small = expandSentenceVariantsWithInfo(['3 books']);
  assert.equal(small.truncated, false);
  const big = expandSentenceVariantsWithInfo(['1 2 3 4 5 6 sb sth, sw, approx. info.']);
  assert.equal(big.variants.length, 30);
  assert.equal(big.truncated, true);
  assert.equal(big.variants[0], '1 2 3 4 5 6 sb sth, sw, approx. info.');
  assert.ok(big.variants.includes('one 2 3 4 5 6 sb sth, sw, approx. info.'), 'biến thể đổi một chỗ được ưu tiên trước tổ hợp');
  assert.equal(expandSentenceVariants(['1 2 3 4 5 6 sb sth, sw, approx. info.']).length, 30);
});

test('renderTestBuilderView renders single choice template with responsive grid and answer key selector', () => {
  const container = { innerHTML: '' };
  const mockForm = {
    id: '03010000-0000-4000-8000-000000000001',
    version: 1,
    status: 'draft',
    title: 'Single Choice Test',
    submissionCount: 0,
    publicDefinition: {
      schemaVersion: 'FormDefinitionV1',
      formVersionId: '03010000-0000-4000-8000-000000000001',
      title: 'Single Choice Test',
      blocks: [
        {
          blockId: '03010000-0000-4000-8000-0000000000b1',
          checkpoint: 1,
          title: 'Part 1',
          items: [
            {
              itemFamilyId: '03010000-0000-4000-8000-0000000000f1',
              itemVersionId: '03010000-0000-4000-8000-0000000000i1',
              position: 1,
              prompt: 'Choose the correct color',
              interactionType: 'single_choice',
              pedagogicalTypeCode: 'multiple_choice',
              layoutType: 'grid_3',
              graderType: 'exact_option',
              required: true,
              maxScore: 1,
              options: [
                { id: 'A', label: 'Blue' },
                { id: 'B', label: 'Red' },
                { id: 'C', label: 'Green' }
              ]
            }
          ]
        }
      ]
    },
    gradingKey: {
      items: {
        '03010000-0000-4000-8000-0000000000i1': {
          graderType: 'exact_option',
          expectedOptionId: 'A'
        }
      }
    }
  };

  renderTestBuilderView(container, mockForm);

  assert.ok(container.innerHTML.includes('Choose the correct color'));
  assert.ok(container.innerHTML.includes('grid-cols-3') || container.innerHTML.includes('grid_3'));
  assert.ok(container.innerHTML.includes('Blue'));
  assert.ok(container.innerHTML.includes('Red'));
  assert.ok(container.innerHTML.includes('Green'));
  assert.ok(container.innerHTML.includes('checked') || container.innerHTML.includes('data-correct="A"'));
});

test('renderTestBuilderView renders multi-select group template with unordered_group_slot', () => {
  const container = { innerHTML: '' };
  const mockForm = {
    id: '03010000-0000-4000-8000-000000000002',
    version: 1,
    status: 'draft',
    title: 'Multi-Select Group Test',
    submissionCount: 0,
    publicDefinition: {
      schemaVersion: 'FormDefinitionV1',
      formVersionId: '03010000-0000-4000-8000-000000000002',
      title: 'Multi-Select Group Test',
      blocks: [
        {
          blockId: '03010000-0000-4000-8000-0000000000b2',
          checkpoint: 1,
          title: 'Part 2',
          items: [
            {
              itemFamilyId: '03010000-0000-4000-8000-0000000000f2',
              itemVersionId: '03010000-0000-4000-8000-0000000000i2',
              position: 2,
              prompt: 'Select TWO sports (Slot 1)',
              interactionType: 'multi_choice_group',
              pedagogicalTypeCode: 'multiple_choice_group',
              layoutType: 'grid_2',
              graderType: 'unordered_group_slot',
              groupId: 'group_sports_1',
              required: true,
              maxScore: 1,
              options: [
                { id: 'A', label: 'Football' },
                { id: 'B', label: 'Swimming' },
                { id: 'C', label: 'Running' }
              ]
            }
          ]
        }
      ]
    },
    gradingKey: {
      groups: {
        'group_sports_1': {
          graderType: 'unordered_group_slot',
          expectedOptionIds: ['A', 'C']
        }
      }
    }
  };

  renderTestBuilderView(container, mockForm);

  assert.ok(container.innerHTML.includes('Select TWO sports'));
  assert.ok(container.innerHTML.includes('unordered_group_slot') || container.innerHTML.includes('Nhóm'));
  assert.ok(container.innerHTML.includes('group_sports_1'));
  assert.ok(container.innerHTML.includes('Football'));
});

test('renderTestBuilderView renders fill-in-the-blank with accepted-answer chip previews', () => {
  const container = { innerHTML: '' };
  const mockForm = {
    id: '03010000-0000-4000-8000-000000000003',
    version: 1,
    status: 'draft',
    title: 'Fill In The Blank Test',
    submissionCount: 0,
    publicDefinition: {
      schemaVersion: 'FormDefinitionV1',
      formVersionId: '03010000-0000-4000-8000-000000000003',
      title: 'Fill In The Blank Test',
      blocks: [
        {
          blockId: '03010000-0000-4000-8000-0000000000b3',
          checkpoint: 1,
          title: 'Part 3',
          items: [
            {
              itemFamilyId: '03010000-0000-4000-8000-0000000000f3',
              itemVersionId: '03010000-0000-4000-8000-0000000000i3',
              position: 3,
              prompt: 'Fill in the blank: He is interested in _______',
              interactionType: 'short_text',
              pedagogicalTypeCode: 'fill_in_the_blank',
              layoutType: 'default',
              graderType: 'accepted_text',
              required: true,
              maxScore: 1,
              options: []
            }
          ]
        }
      ]
    },
    gradingKey: {
      items: {
        '03010000-0000-4000-8000-0000000000i3': {
          graderType: 'accepted_text',
          accepted: ['reading books', 'reading book'],
          normalization: { unicode: 'NFKC', caseInsensitive: true, collapseWhitespace: true }
        }
      }
    }
  };

  renderTestBuilderView(container, mockForm);

  assert.ok(container.innerHTML.includes('He is interested in _______'));
  assert.ok(container.innerHTML.includes('reading books'));
  assert.ok(container.innerHTML.includes('variant-chip') || container.innerHTML.includes('accepted-chip'));
});

test('btn-generate-variants preserves manually added variants through union merging', () => {
  let generateClickListener = null;

  const rawInputMock = {
    value: '(the) hospital',
    getAttribute: () => null
  };

  const cardMock = {
    querySelector: (sel) => {
      if (sel === '.input-fitb-raw') return rawInputMock;
      return null;
    },
    closest: () => null
  };

  const genBtnMock = {
    getAttribute: (name) => {
      if (name === 'data-block-idx') return '0';
      if (name === 'data-item-idx') return '0';
      if (name === 'data-blank-num') return null;
      return null;
    },
    closest: (sel) => {
      if (sel === '.builder-item-card') return cardMock;
      return null;
    },
    addEventListener: (evt, fn) => {
      if (evt === 'click') generateClickListener = fn;
    }
  };

  const container = {
    innerHTML: '',
    querySelectorAll: (sel) => {
      if (sel === '.btn-generate-variants') return [genBtnMock];
      return [];
    },
    querySelector: () => null
  };

  const mockForm = {
    id: '03010000-0000-4000-8000-000000000004',
    version: 1,
    status: 'draft',
    title: 'Variant Preservation Test',
    submissionCount: 0,
    publicDefinition: {
      schemaVersion: 'FormDefinitionV1',
      formVersionId: '03010000-0000-4000-8000-000000000004',
      title: 'Variant Preservation Test',
      blocks: [
        {
          blockId: '03010000-0000-4000-8000-0000000000b4',
          checkpoint: 1,
          title: 'Part 1',
          items: [
            {
              itemFamilyId: '03010000-0000-4000-8000-0000000000f4',
              itemVersionId: '03010000-0000-4000-8000-0000000000i4',
              position: 1,
              prompt: 'Fill word',
              interactionType: 'short_text',
              pedagogicalTypeCode: 'fill_in_the_blank',
              layoutType: 'default',
              graderType: 'accepted_text',
              required: true,
              maxScore: 1,
              options: []
            }
          ]
        }
      ]
    },
    gradingKey: {
      items: {
        '03010000-0000-4000-8000-0000000000i4': {
          graderType: 'accepted_text',
          accepted: ['custom_teacher_variant_123', '(the) hospital'],
          normalization: { unicode: 'NFKC', caseInsensitive: true, collapseWhitespace: true }
        }
      }
    }
  };

  renderTestBuilderView(container, mockForm);

  // Before clicking generate, custom variant is present
  assert.ok(container.innerHTML.includes('custom_teacher_variant_123'));
  assert.ok(typeof generateClickListener === 'function', 'Listener should be bound');

  // Trigger generate variants button listener
  generateClickListener();

  // After generating, custom_teacher_variant_123 MUST STILL BE PRESENT (not wiped out!)
  assert.ok(container.innerHTML.includes('custom_teacher_variant_123'), 'Manual variant must be preserved after auto-generation');
  assert.ok(container.innerHTML.includes('the hospital'), 'Generated IELTS variant should also be present');
});

test('nút Sinh biến thể báo người soạn khi bị cắt, không báo khi đủ', async () => {
  const { expandVariantsForButton } = await import('../term-tests/teacher-dashboard/studio/question-content.js');
  const messages = [];
  assert.equal(expandVariantsForButton(['1 2 3 4 5 6 sb sth, sw, approx. info.'], m => messages.push(m)).length, 30);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /30 biến thể/);
  expandVariantsForButton(['3 books'], m => messages.push(m));
  assert.equal(messages.length, 1);
});
