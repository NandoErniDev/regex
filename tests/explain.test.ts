import { describe, expect, it } from 'vitest';
import { explainPattern } from '../src/lib/regex';

describe('pattern explanation', () => {
  it('numbers capture groups in order', () => {
    const tokens = explainPattern(String.raw`(?<year>\d{4})-(\d{2})`);
    const groups = tokens.filter((token) => token.kind === 'group' && token.capture);
    expect(groups.map((token) => token.capture)).toEqual([1, 2]);
    expect(groups[0]?.name).toBe('year');
    expect(groups[0]?.note).toContain('$<year>');
  });

  it('explains anchors, dots, classes and alternation', () => {
    const kinds = explainPattern(String.raw`^\d+[a-z]|.$`).map((token) => token.kind);
    expect(kinds).toContain('anchor');
    expect(kinds).toContain('escape');
    expect(kinds).toContain('quantifier');
    expect(kinds).toContain('class');
    expect(kinds).toContain('alternation');
    expect(kinds).toContain('dot');
  });

  it('describes lazy quantifiers', () => {
    const token = explainPattern('a+?').find((entry) => entry.kind === 'quantifier');
    expect(token?.text).toBe('+?');
    expect(token?.note).toContain('Lazy');
  });

  it('detects lookarounds without counting them as captures', () => {
    const tokens = explainPattern(String.raw`(?<=a)(?=b)(c)`);
    expect(tokens.filter((token) => token.kind === 'lookaround')).toHaveLength(2);
    const capture = tokens.find((token) => token.capture !== undefined);
    expect(capture?.capture).toBe(1);
  });

  it('describes a negated character class', () => {
    const token = explainPattern('[^0-9]').find((entry) => entry.kind === 'class');
    expect(token?.note).toContain('not in the listed');
  });

  it('returns no tokens for an empty pattern', () => {
    expect(explainPattern('')).toEqual([]);
  });
});
