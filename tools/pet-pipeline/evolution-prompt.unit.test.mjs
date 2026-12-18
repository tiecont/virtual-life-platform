import assert from 'node:assert/strict';
import test from 'node:test';
import { evolutionPrompt, growthPrompt } from './evolution-prompt.mjs';

const input = { identity: 'Linh thú lam', pose: 'Bật về phía trước' };
test('Corrections require a verified D1 example and separate identity from style', () => {
  for (const style of ['1951-D1', '2997-D1', '2510-D1', '1367-D1']) {
    const text = growthPrompt({ ...input, stage: 1, style });
    assert.match(text, /hơn nửa dáng/);
    assert.match(text, /Ảnh 2 là mẫu bắt buộc/);
    assert.doesNotMatch(text, /Ảnh 3/);
  }
  for (const style of [undefined, '1951-D2', 'unknown'])
    assert.throws(() => growthPrompt({ ...input, stage: 1, style }));
});
test('Only D2 uses the third reference for maturity, with the final silhouette reserved for D3', () => {
  const middle = growthPrompt({ ...input, stage: 2 });
  assert.match(middle, /Ảnh 3 chỉ làm chuẩn/);
  assert.match(middle, /14 tuổi/);
  assert.doesNotMatch(middle, /chibi/i);
  const last = growthPrompt({ ...input, stage: 3, hasOriginal: true });
  assert.match(last, /Original ảnh 2/);
  assert.doesNotMatch(last, /14 tuổi|ảnh 3|chibi/i);
  for (const stage of [2, 3])
    assert.throws(() => growthPrompt({ ...input, stage, pose: 'chibi' }), /juvenile/);
});
test('Only the first form gets chibi proportions and an optional style example', () => {
  const first = evolutionPrompt({ ...input, stage: 1, style: '1951-D1' });
  assert.match(first, /chibi chiến đấu/);
  assert.match(first, /Ảnh 2 chỉ tham khảo/);
  assert.doesNotMatch(evolutionPrompt({ ...input, stage: 1 }), /Ảnh 2/);
  for (const stage of [2, 3]) {
    const text = evolutionPrompt({ ...input, stage });
    assert.doesNotMatch(text, /chibi/i);
    assert.match(text, /Flash 2D/);
    assert.match(text, /128 px/);
  }
});
test('Intermediate form uses both endpoints, final form uses available references only', () => {
  assert.match(evolutionPrompt({ ...input, stage: 2 }), /giai đoạn giữa/);
  const final = evolutionPrompt({ ...input, stage: 3 });
  assert.match(final, /TRƯỞNG THÀNH HOÀN TOÀN/);
  assert.doesNotMatch(final, /ảnh 2/i);
  assert.match(evolutionPrompt({ ...input, stage: 3, hasOriginal: true }), /Original ảnh 2/);
});
test('Reject juvenile cues from either field in later stages', () => {
  for (const stage of [2, 3])
    for (const field of ['identity', 'pose']) {
      for (const cue of ['CHIBI', 'đầu   to', 'chi ngắn', 'mắt em bé', 'thân tí hon'.normalize('NFD')])
        assert.throws(() => evolutionPrompt({ ...input, stage, [field]: cue }), /juvenile/);
      assert.doesNotThrow(() => evolutionPrompt({ ...input, stage, [field]: 'Đầu tỏa sáng' }));
    }
});
test('Fail closed on invalid stages and missing directions', () => {
  for (const stage of [0, 4, '1', null]) assert.throws(() => evolutionPrompt({ ...input, stage }));
  assert.throws(() => evolutionPrompt({ ...input, stage: 1, pose: ' ' }));
});
