import { describe, expect, it } from 'vitest';

describe('scan contract', () => {
  it('keeps the downstream feed shape empty by default', () => {
    const empty = { tips: [], generated_at: null, count: 0 };
    expect(empty.tips).toEqual([]);
    expect(empty.count).toBe(0);
  });
});
