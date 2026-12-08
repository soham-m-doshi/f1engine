import { describe, expect, it } from 'vitest';
import { compareFailures } from '../scripts/baselineCompare.mjs';

const known = [
  { test: 'a.test.ts > one', family: 'x' },
  { test: 'a.test.ts > two', family: 'y' },
];

describe('known-failures comparison', () => {
  it('reports nothing when the failing set is identical', () => {
    const result = compareFailures(known, ['a.test.ts > two', 'a.test.ts > one']);
    expect(result).toEqual({ newFailures: [], nowPassing: [] });
  });

  it('flags a failure that is not on the list', () => {
    const result = compareFailures(known, ['a.test.ts > one', 'a.test.ts > two', 'b.test.ts > fresh']);
    expect(result.newFailures).toEqual(['b.test.ts > fresh']);
    expect(result.nowPassing).toEqual([]);
  });

  it('flags a listed test that now passes', () => {
    const result = compareFailures(known, ['a.test.ts > one']);
    expect(result.nowPassing).toEqual(['a.test.ts > two']);
    expect(result.newFailures).toEqual([]);
  });

  it('treats every failure as new when the known list is empty', () => {
    const result = compareFailures([], ['a.test.ts > one']);
    expect(result.newFailures).toEqual(['a.test.ts > one']);
  });
});
