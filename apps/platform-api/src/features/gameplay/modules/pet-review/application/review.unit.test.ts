import { describe, it, expect, vi } from 'vitest';
import { currentImages, decide, reviewCommand } from './review';
import { reviewKey } from '../infrastructure/media';
const images = [1, 2, 3].map((form) => ({
  sha256: String(form).repeat(64),
  batch: 'lo-09',
  pet: '2020',
  revision: 2,
  form,
  status: 'pending',
  note: '',
  r2_key: 'old',
}));
const items = images.map(({ sha256, revision }) => ({ sha256, revision }));
const cmd = reviewCommand.parse({ items, status: 'approved' });
describe('Pet review', () => {
  it('validates hashes, exact family size and correction notes', () => {
    for (const request of [
      { items: items.slice(1), status: 'approved' },
      { items: [items[0]], status: 'revise', note: '   ' },
      { items: [items[0]], status: 'approved', key: 'other' },
      { items: [{ ...items[0], sha256: 'x' }], status: 'pending' },
    ]) {
      expect(reviewCommand.safeParse(request).success).toBe(false);
    }
    for (const request of [
      { items: [items[0]], status: 'rejected' },
      { items: items.slice(0, 2), status: 'rejected' },
      { items, status: 'rejected' },
    ]) {
      expect(reviewCommand.safeParse(request).success).toBe(true);
    }
  });
  it('rejects stale, mixed, archived and missing families before writes', async () => {
    for (const rows of [
      images.slice(1),
      ...[{ revision: 1 }, { pet: '9999' }, { batch: 'other' }].map((change) => [
        { ...images[0], ...change },
        ...images.slice(1),
      ]),
      images.map((r) => ({ ...r, batch: 'lo-08-cu' })),
    ]) {
      const query = vi.fn().mockResolvedValue({ rows });
      await expect(currentImages({ query }, cmd)).rejects.toMatchObject({ status: 409 });
      expect(query).toHaveBeenCalledOnce();
    }
  });
  it('allows batch-approving an active 3-form family even when a form was previously marked revise', async () => {
    const withRevise = [{ ...images[0], status: 'revise', note: 'Chỉnh màu mắt' }, ...images.slice(1)];
    const query = vi.fn().mockResolvedValueOnce({ rows: withRevise }).mockResolvedValue({ rowCount: 1 });
    const keys = new Map(withRevise.map((r) => [r.sha256, reviewKey(r, 'approved', 'png')]));
    await expect(decide({ query }, 'actor', cmd, keys)).resolves.toEqual({ saved: 3 });
    expect(query).toHaveBeenCalledTimes(4);
  });
  it('locks all three and records each actor, revision and immutable path', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: images }).mockResolvedValue({ rowCount: 1 });
    const keys = new Map(images.map((r) => [r.sha256, reviewKey(r, 'approved', 'png')]));
    await expect(decide({ query }, 'actor', cmd, keys)).resolves.toEqual({ saved: 3 });
    expect(query.mock.calls[0][0]).toContain('FOR UPDATE');
    for (const [i, r] of images.entries()) {
      const [sql, values] = query.mock.calls[i + 1];
      expect(sql).toContain('INSERT INTO pet_review_history');
      expect(values).toEqual([r.sha256, 'approved', '', keys.get(r.sha256), 2, 'actor']);
    }
  });
  it('allows batch-rejecting an active family without notes and records da-bo keys', async () => {
    const rejectCmd = reviewCommand.parse({ items, status: 'rejected' });
    const query = vi.fn().mockResolvedValueOnce({ rows: images }).mockResolvedValue({ rowCount: 1 });
    const keys = new Map(images.map((r) => [r.sha256, reviewKey(r, 'rejected', 'png')]));
    await expect(decide({ query }, 'actor', rejectCmd, keys)).resolves.toEqual({ saved: 3 });
    expect(query).toHaveBeenCalledTimes(4);
    for (const [i, r] of images.entries()) {
      const [sql, values] = query.mock.calls[i + 1];
      expect(sql).toContain('INSERT INTO pet_review_history');
      expect(values).toEqual([r.sha256, 'rejected', '', keys.get(r.sha256), 2, 'actor']);
      expect(keys.get(r.sha256)).toContain('/da-bo/');
    }
  });
  it('keeps private status prefixes separate and rejects path traversal', () => {
    const r = images[0];
    expect(
      ['pending', 'approved', 'revise', 'rejected'].map(
        (s) => reviewKey(r, s as 'pending' | 'approved' | 'revise' | 'rejected', 'jpg').split('/')[2],
      ),
    ).toEqual(['chua-duyet', 'da-duyet', 'can-sua', 'da-bo']);
    expect(() => reviewKey({ ...r, batch: '../b' }, 'approved', 'png')).toThrow();
  });
});
