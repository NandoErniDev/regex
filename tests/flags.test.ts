import { describe, expect, it } from 'vitest';
import { findMatches, normalizeFlags, toggleFlag } from '../src/lib/regex';

describe('flags', () => {
  it('i makes matching case-insensitive', () => {
    const result = findMatches('hello', 'gi', 'Hello HELLO hello');
    expect(result.matches.map((match) => match.value)).toEqual(['Hello', 'HELLO', 'hello']);
  });

  it('without i, only the exact case matches', () => {
    const result = findMatches('hello', 'g', 'Hello hello');
    expect(result.matches.map((match) => match.value)).toEqual(['hello']);
  });

  it('m lets anchors match at every line', () => {
    const result = findMatches(String.raw`^\w+`, 'gm', 'one\ntwo\nthree');
    expect(result.matches.map((match) => match.value)).toEqual(['one', 'two', 'three']);
  });

  it('without m, ^ only matches the start of the input', () => {
    const result = findMatches(String.raw`^\w+`, 'g', 'one\ntwo\nthree');
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]?.start).toBe(0);
  });

  it('s makes the dot match newlines', () => {
    expect(findMatches('a.b', 'g', 'a\nb').matches).toHaveLength(0);
    expect(findMatches('a.b', 'gs', 'a\nb').matches).toHaveLength(1);
  });

  it('u enables Unicode property escapes and code-point matching', () => {
    const result = findMatches(String.raw`\p{Letter}+`, 'gu', 'héllo 世界');
    expect(result.ok).toBe(true);
    expect(result.matches.map((match) => match.value)).toEqual(['héllo', '世界']);
  });

  it('y sticks to lastIndex, so only a leading match is found', () => {
    const result = findMatches(String.raw`\w+`, 'y', 'ab cd');
    expect(result.matches.map((match) => match.value)).toEqual(['ab']);
  });

  it('combines y and g into consecutive sticky matches', () => {
    const result = findMatches(String.raw`\w+`, 'gy', 'ab cd ef');
    expect(result.matches.map((match) => match.value)).toEqual(['ab', 'cd', 'ef']);
  });

  it('normalizes flag order and removes duplicates from toggles', () => {
    expect(normalizeFlags('ig').flags).toBe('gi');
    expect(normalizeFlags('uigm').flags).toBe('gimu');
    expect(toggleFlag('g', 'i')).toBe('gi');
    expect(toggleFlag('gi', 'g')).toBe('i');
  });

  it('rejects duplicate flags', () => {
    const result = normalizeFlags('gg');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('repeated');
  });
});
