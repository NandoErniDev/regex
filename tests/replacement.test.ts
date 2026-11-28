import { describe, expect, it } from 'vitest';
import { applyReplacement, findMatches } from '../src/lib/regex';

function replaceWithEngine(pattern: string, flags: string, text: string, template: string): string {
  const result = findMatches(pattern, flags, text);
  expect(result.ok).toBe(true);
  return applyReplacement(text, template, result.matches).output;
}

function replaceNatively(pattern: string, flags: string, text: string, template: string): string {
  return text.replace(new RegExp(pattern, flags), template);
}

describe('replacement', () => {
  it('expands numbered groups', () => {
    expect(replaceWithEngine('(\\w+)@(\\w+)', 'g', 'a@b c@d', '$2@$1')).toBe('b@a d@c');
  });

  it('expands named groups', () => {
    expect(
      replaceWithEngine(
        String.raw`(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})`,
        'g',
        '2026-11-28 and 2027-01-04',
        '$<day>.$<month>.$<year>',
      ),
    ).toBe('28.11.2026 and 04.01.2027');
  });

  it('leaves an unmatched optional group empty', () => {
    expect(replaceWithEngine('(a)(b)?', 'g', 'a', '[$1|$2]')).toBe('[a|]');
  });

  it('replaces only the first match without g', () => {
    expect(replaceWithEngine('a', '', 'a a a', 'x')).toBe('x a a');
    expect(replaceWithEngine('a', 'g', 'a a a', 'x')).toBe('x x x');
  });

  it('supports $&, $$, the prefix and the suffix', () => {
    expect(replaceWithEngine('b', 'g', 'abc', '[$&][$$]')).toBe('a[b][$]c');
    expect(replaceWithEngine('b', '', 'abc', '<$`|$\'>')).toBe("a<a|c>c");
  });

  it('treats an out-of-range two-digit reference like native replace', () => {
    const pattern = '(a)(b)';
    const template = '$12-$3-$0';
    expect(replaceWithEngine(pattern, '', 'ab', template)).toBe(
      replaceNatively(pattern, '', 'ab', template),
    );
  });

  it('inserts at zero-length matches exactly like native replace', () => {
    const pattern = String.raw`\b`;
    const template = '|';
    expect(replaceWithEngine(pattern, 'g', 'hi there', template)).toBe(
      replaceNatively(pattern, 'g', 'hi there', template),
    );
  });

  it('reports how many replacements were made', () => {
    const result = findMatches('\\d+', 'g', '1 2 3');
    const replaced = applyReplacement('1 2 3', 'n', result.matches);
    expect(replaced.count).toBe(3);
    expect(replaced.replacements).toEqual(['n', 'n', 'n']);
  });

  it('keeps a literal $<…> when the pattern has no named groups, like native', () => {
    const pattern = 'b';
    const template = '$<x>';
    expect(replaceWithEngine(pattern, '', 'abc', template)).toBe(
      replaceNatively(pattern, '', 'abc', template),
    );
  });

  it('matches native output for a realistic global rewrite', () => {
    const pattern = String.raw`(\w+),\s*(\w+)`;
    const flags = 'g';
    const text = 'Erni, Nando\nMuster, Max\nInvalid line';
    const template = '$2 $1';
    expect(replaceWithEngine(pattern, flags, text, template)).toBe(
      replaceNatively(pattern, flags, text, template),
    );
  });
});
