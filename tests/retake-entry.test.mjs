import assert from 'node:assert/strict';
import test from 'node:test';
import { readRetakeToken, startAttemptBody } from '../term-tests/webtest-34-demo/content-preview.mjs';

const token = '12121212-1212-4212-8212-121212121212';

test('link buổi thi lại chỉ đọc mã trong fragment #retake=', () => {
  assert.equal(readRetakeToken(`#retake=${token}`), token);
  assert.equal(readRetakeToken(`#retake=${token}%20`), token);
  assert.equal(readRetakeToken(`#test=${token}`), '');
  assert.equal(readRetakeToken(token), '');
  assert.equal(readRetakeToken('#retake=khong-phai-uuid'), '');
});

test('bài thi lại bắt đầu bằng publicToken; link chia sẻ vẫn dùng testToken + mã lớp', () => {
  const publicToken = '56565656-5656-4656-8656-565656565656';
  const studentRef = '78787878-7878-4878-8878-787878787878';
  assert.deepEqual(startAttemptBody({ publicToken, studentRef, courseCode: 'IC1' }, 'test-token', 'k1'), {
    publicToken, studentRef, identityConfirmed: true, clientIdempotencyKey: 'k1'
  });
  assert.deepEqual(startAttemptBody({ courseCode: 'IC1', studentRef }, 'test-token', 'k2'), {
    testToken: 'test-token', courseCode: 'IC1', studentRef, identityConfirmed: true, clientIdempotencyKey: 'k2'
  });
});
