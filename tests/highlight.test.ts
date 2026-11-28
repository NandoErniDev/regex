import { describe, expect, it } from 'vitest';
import { buildHighlight, findMatches } from '../src/lib/regex';

describe('highlighting', () => {
  it('covers the complete subject without losing text', () => {
    const text = 'Deployed 2026-11-28 to production.';
    const result = findMatches(String.raw`\d{4}-\d{2}-\d{2}`, 'g', text);
    const spans = buildHighlight(text, result.matches);
    expect(spans.map((span) => span.text).join('')).toBe(text);
  });

  it('marks named capture groups inside their match', () => {
    const text = 'on 2026-11-28.';
    const result = findMatches(
      String.raw`(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})`,
      'g',
      text,
    );
    const spans = buildHighlight(text, result.matches);
    const groups = spans.filter((span) => span.kind === 'group');
    expect(groups.map((span) => span.groupName)).toEqual(['year', 'month', 'day']);
    expect(groups.map((span) => span.text)).toEqual(['2026', '11', '28']);
    expect(spans.map((span) => span.text).join('')).toBe(text);
  });

  it('contributes no span for zero-length matches', () => {
    const text = 'aaa';
    const result = findMatches('(?=a)', 'g', text);
    const spans = buildHighlight(text, result.matches);
    expect(spans.map((span) => span.text).join('')).toBe(text);
    expect(spans.every((span) => span.kind === 'plain')).toBe(true);
  });

  it('alternates nothing when there are no matches', () => {
    const spans = buildHighlight('plain text', []);
    expect(spans).toHaveLength(1);
    expect(spans[0]?.kind).toBe('plain');
  });

  it('keeps plain text between multiple matches', () => {
    const text = 'a 1 b 22 c';
    const result = findMatches(String.raw`\d+`, 'g', text);
    const spans = buildHighlight(text, result.matches);
    expect(spans.map((span) => span.text).join('')).toBe(text);
    expect(spans.filter((span) => span.kind === 'match').map((span) => span.text)).toEqual([
      '1',
      '22',
    ]);
  });
});
