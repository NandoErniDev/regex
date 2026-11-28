import { describe, expect, it } from 'vitest';
import { MATCH_LIMIT, findMatches } from '../src/lib/regex';
import { LIBRARY } from '../src/lib/library';

describe('matching', () => {
  it('finds every match with the global flag', () => {
    const result = findMatches(String.raw`\bcat\b`, 'g', 'cat scatter cat catalog');
    expect(result.ok).toBe(true);
    expect(result.matches.map((match) => match.value)).toEqual(['cat', 'cat']);
    expect(result.matches.map((match) => match.start)).toEqual([0, 12]);
  });

  it('finds only the first match without the global flag', () => {
    const result = findMatches(String.raw`\d+`, '', '7 42 365');
    expect(result.ok).toBe(true);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]?.value).toBe('7');
    expect(result.flags).toBe('');
  });

  it('reports UTF-16 start and end positions', () => {
    const result = findMatches(String.raw`\d+`, 'g', 'ab 123 cd 45');
    expect(result.matches.map((match) => [match.start, match.end])).toEqual([
      [3, 6],
      [10, 12],
    ]);
  });

  it('advances past zero-length matches instead of looping forever', () => {
    const result = findMatches('(?=a)', 'g', 'aaa');
    expect(result.ok).toBe(true);
    expect(result.matches).toHaveLength(3);
    expect(result.matches.map((match) => match.start)).toEqual([0, 1, 2]);
    expect(result.matches.every((match) => match.value === '')).toBe(true);
  });

  it('treats an empty pattern as waiting rather than matching every position', () => {
    const result = findMatches('', 'g', 'anything');
    expect(result.ok).toBe(true);
    expect(result.emptyPattern).toBe(true);
    expect(result.matches).toHaveLength(0);
  });

  it('caps the result list and marks it truncated', () => {
    const result = findMatches('a', 'g', 'a'.repeat(MATCH_LIMIT + 50));
    expect(result.ok).toBe(true);
    expect(result.matches).toHaveLength(MATCH_LIMIT);
    expect(result.truncated).toBe(true);
  });

  it('reports invalid patterns with a readable message', () => {
    const result = findMatches('[unclosed', 'g', 'text');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.matches).toHaveLength(0);
  });

  it('rejects unknown flags', () => {
    const result = findMatches('a', 'gx', 'a');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Unsupported flag');
  });

  it('compiles every library pattern', () => {
    for (const item of LIBRARY) {
      const result = findMatches(item.pattern, item.flags, item.sample);
      expect(result.ok, `${item.id}: ${result.error ?? ''}`).toBe(true);
      expect(result.matches.length, `${item.id} should match its sample`).toBeGreaterThan(0);
    }
  });
});
