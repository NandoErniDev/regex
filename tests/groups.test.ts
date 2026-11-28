import { describe, expect, it } from 'vitest';
import { findMatches, parseGroupNames } from '../src/lib/regex';

describe('capture groups', () => {
  it('exposes numbered groups with values and ranges', () => {
    const result = findMatches(String.raw`(\w+)@(\w+)\.(\w+)`, 'g', 'mail: hello@naerdev.ch');
    const match = result.matches[0];
    expect(match).toBeDefined();
    expect(match?.groups).toHaveLength(4);
    expect(match?.groups.map((group) => group.value)).toEqual([
      'hello@naerdev.ch',
      'hello',
      'naerdev',
      'ch',
    ]);
    expect(match?.groups[1]?.start).toBe(6);
    expect(match?.groups[1]?.end).toBe(11);
    expect(match?.groups[2]?.start).toBe(12);
    expect(match?.groups[2]?.end).toBe(19);
    expect(match?.groups[0]?.start).toBe(6);
    expect(match?.groups[0]?.end).toBe(22);
  });

  it('marks an unmatched optional group separately from an empty match', () => {
    const result = findMatches('(a)(b)?', 'g', 'a');
    const match = result.matches[0];
    expect(match?.groups[1]?.matched).toBe(true);
    expect(match?.groups[2]?.matched).toBe(false);
    expect(match?.groups[2]?.value).toBe('');
  });

  it('captures an empty group as matched', () => {
    const result = findMatches('(x?)y', 'g', 'y');
    expect(result.matches[0]?.groups[1]?.matched).toBe(true);
    expect(result.matches[0]?.groups[1]?.value).toBe('');
    expect(result.matches[0]?.groups[1]?.start).toBe(0);
  });

  it('exposes named groups with names and positions', () => {
    const result = findMatches(
      String.raw`(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})`,
      'g',
      'on 2026-11-28',
    );
    const match = result.matches[0];
    expect(match?.named.map((group) => group.name)).toEqual(['year', 'month', 'day']);
    expect(match?.named.map((group) => group.value)).toEqual(['2026', '11', '28']);
    expect(match?.named[0]?.start).toBe(3);
    expect(match?.named[2]?.end).toBe(13);
  });

  it('numbers nested groups in opening-parenthesis order', () => {
    const result = findMatches('((\\w+)-(\\d+))', 'g', 'item-42');
    expect(result.matches[0]?.groups.map((group) => group.value)).toEqual([
      'item-42',
      'item-42',
      'item',
      '42',
    ]);
  });

  it('ignores non-capturing groups, lookarounds, classes and escaped parens when numbering', () => {
    const pattern = String.raw`(?<year>\d{4})-(?:x)(?=y)(?!z)(?<=a)(?<!b)(c)\(d[()]`;
    expect(parseGroupNames(pattern)).toEqual([null, 'year', null]);
  });

  it('returns one first-match result when groups exist without g', () => {
    const result = findMatches('(\\d)(\\d)', '', '12 34');
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]?.groups[0]?.value).toBe('12');
  });
});
