/**
 * The regex engine layer.
 *
 * Everything here is synchronous and pure so it can run inside the matching
 * Web Worker and be tested directly. Execution safety lives in `engine.ts`:
 * the UI never calls `findMatches` on a long string on the main thread.
 */

export const FLAG_INFO = [
  { flag: 'g', label: 'global', description: 'Find every match, not only the first.' },
  { flag: 'i', label: 'ignore case', description: 'Match letters case-insensitively.' },
  { flag: 'm', label: 'multiline', description: '^ and $ match at line breaks.' },
  { flag: 's', label: 'dot all', description: 'A dot also matches newlines.' },
  { flag: 'u', label: 'unicode', description: 'Treat the pattern as Unicode code points.' },
  { flag: 'y', label: 'sticky', description: 'Only match starting at lastIndex.' },
] as const;

export type FlagLetter = (typeof FLAG_INFO)[number]['flag'];
export const ALLOWED_FLAGS: readonly string[] = FLAG_INFO.map((f) => f.flag);
export const DEFAULT_FLAGS = 'g';

/** Hard cap so a pattern like /(?:)/ never produces an unbounded list. */
export const MATCH_LIMIT = 2000;
/** Refuse absurdly large subjects before allocating match objects. */
export const TEXT_LIMIT = 2_000_000;

export interface RegexGroup {
  index: number;
  name: string | null;
  value: string;
  start: number;
  end: number;
  matched: boolean;
}

export interface RegexMatch {
  index: number;
  value: string;
  start: number;
  end: number;
  groups: RegexGroup[];
  named: RegexGroup[];
}

export interface MatchResult {
  ok: boolean;
  error?: string;
  warning?: string;
  matches: RegexMatch[];
  flags: string;
  emptyPattern: boolean;
  truncated: boolean;
  ms: number;
  timedOut?: boolean;
}

export interface NormalizedFlags {
  ok: boolean;
  flags: string;
  error?: string;
}

export function normalizeFlags(input: string): NormalizedFlags {
  const seen = new Set<string>();
  for (const flag of input) {
    if (!ALLOWED_FLAGS.includes(flag)) {
      return {
        ok: false,
        flags: '',
        error: `Unsupported flag “${flag}”. Available flags: ${ALLOWED_FLAGS.join(', ')}.`,
      };
    }
    if (seen.has(flag)) {
      return { ok: false, flags: '', error: `Flag “${flag}” is repeated.` };
    }
    seen.add(flag);
  }
  const ordered = ALLOWED_FLAGS.filter((f) => seen.has(f)).join('');
  return { ok: true, flags: ordered };
}

export function toggleFlag(flags: string, flag: string): string {
  const set = new Set(normalizeFlags(flags).flags);
  if (set.has(flag)) set.delete(flag);
  else set.add(flag);
  return ALLOWED_FLAGS.filter((f) => set.has(f)).join('');
}

function friendlyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const match = raw.match(/Invalid regular expression:\s*.*?:\s*([\s\S]*)$/);
  return match?.[1]?.trim() || raw;
}

/**
 * Group numbers in source order. Index 0 is the whole match, so a pattern with
 * `(?<year>…)` and `(…)` yields [null, 'year', null].
 */
export function parseGroupNames(pattern: string): (string | null)[] {
  const names: (string | null)[] = [null];
  let inClass = false;

  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];

    if (char === '\\') {
      i += 1;
      continue;
    }
    if (inClass) {
      if (char === ']') inClass = false;
      continue;
    }
    if (char === '[') {
      inClass = true;
      continue;
    }
    if (char !== '(') continue;

    if (pattern[i + 1] !== '?') {
      names.push(null);
      continue;
    }
    if (pattern[i + 2] === '<') {
      const next = pattern[i + 3];
      if (next === '=' || next === '!') continue; // lookbehind
      const end = pattern.indexOf('>', i + 3);
      names.push(end === -1 ? null : pattern.slice(i + 3, end));
    }
    // (?:, (?=, (?! and modifier groups do not capture.
  }

  return names;
}

/**
 * A cheap, deliberately conservative check for the classic catastrophic
 * shapes (nested quantifiers such as `(a+)+`). It cannot prove a pattern safe
 * and it never blocks execution — the worker timeout is the real guard.
 */
export function nestedQuantifierRisk(pattern: string): boolean {
  const simplified = pattern
    .replace(/\\./g, '_')
    .replace(/\[[^\]]*\]/g, '_');
  return /\((?:(?:\?:)|(?:<[^>]*>))?[^()]*[*+][^()]*\)(?:[*+]|\{\d*,?\d*\})/.test(simplified);
}

function toRegexMatch(
  match: RegExpExecArray,
  names: (string | null)[],
  ordinal: number,
): RegexMatch {
  const indices = match.indices;
  const start = match.index;
  const end = start + match[0].length;
  const groups: RegexGroup[] = [
    { index: 0, name: null, value: match[0], start, end, matched: true },
  ];

  for (let i = 1; i < match.length; i += 1) {
    const range = indices?.[i];
    const value = match[i];
    groups.push({
      index: i,
      name: names[i] ?? null,
      value: value ?? '',
      start: range ? range[0] : start,
      end: range ? range[1] : start,
      matched: value !== undefined,
    });
  }

  return {
    index: ordinal,
    value: match[0],
    start,
    end,
    groups,
    named: groups.filter((g) => g.name !== null),
  };
}

export function findMatches(
  pattern: string,
  flags: string,
  text: string,
  limit = MATCH_LIMIT,
): MatchResult {
  const started = performance.now();
  const normalized = normalizeFlags(flags);
  const base: MatchResult = {
    ok: false,
    matches: [],
    flags: normalized.ok ? normalized.flags : flags,
    emptyPattern: pattern.length === 0,
    truncated: false,
    ms: 0,
  };

  if (!normalized.ok) return { ...base, error: normalized.error };
  if (pattern.length === 0) return { ...base, ok: true, ms: performance.now() - started };
  if (text.length > TEXT_LIMIT) {
    return {
      ...base,
      error: `Test string is larger than ${(TEXT_LIMIT / 1_000_000).toFixed(0)} million characters.`,
    };
  }

  let regex: RegExp;
  try {
    // `d` adds index information without changing what the pattern matches.
    regex = new RegExp(pattern, `${normalized.flags}d`);
  } catch (error) {
    return { ...base, error: friendlyError(error), ms: performance.now() - started };
  }

  const names = parseGroupNames(pattern);
  const matches: RegexMatch[] = [];
  let truncated = false;

  try {
    if (regex.sticky) {
      for (let position = 0; position <= text.length; position += 1) {
        regex.lastIndex = position;
        const match = regex.exec(text);
        if (!match) continue;
        matches.push(toRegexMatch(match, names, matches.length));
        if (!regex.global) break;
        if (matches.length >= limit) {
          truncated = true;
          break;
        }
        position = match.index + Math.max(1, match[0].length) - 1;
      }
    } else {
      regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(text)) !== null) {
        matches.push(toRegexMatch(match, names, matches.length));
        if (!regex.global) break;
        // A zero-length match at one position would loop forever without this.
        if (match[0].length === 0) regex.lastIndex += 1;
        if (matches.length >= limit) {
          truncated = true;
          break;
        }
      }
    }
  } catch (error) {
    return {
      ...base,
      error: friendlyError(error),
      matches,
      truncated,
      ms: performance.now() - started,
    };
  }

  return {
    ...base,
    ok: true,
    warning: nestedQuantifierRisk(pattern)
      ? 'Nested quantifier detected. This shape can backtrack catastrophically; the worker stops it after 600 ms.'
      : undefined,
    matches,
    truncated,
    ms: performance.now() - started,
  };
}

/* -------------------------------------------------------------------------- */
/* Replacement                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Implements the String.prototype.replace substitution grammar for one match:
 * $$, $&, $`, $', $1…$99 and $<name>. Unknown references stay literal, exactly
 * as native replacement does.
 */
export function expandReplacement(template: string, match: RegexMatch, text: string): string {
  let out = '';

  for (let i = 0; i < template.length; i += 1) {
    const char = template[i];
    if (char !== '$' || i === template.length - 1) {
      out += char;
      continue;
    }

    const next = template[i + 1];
    if (next === '$') {
      out += '$';
      i += 1;
    } else if (next === '&') {
      out += match.value;
      i += 1;
    } else if (next === '`') {
      out += text.slice(0, match.start);
      i += 1;
    } else if (next === "'") {
      out += text.slice(match.end);
      i += 1;
    } else if (next === '<' && match.named.length > 0) {
      const close = template.indexOf('>', i + 2);
      if (close === -1) {
        out += char;
        continue;
      }
      const name = template.slice(i + 2, close);
      const group = match.named.find((g) => g.name === name);
      out += group?.matched ? group.value : '';
      i = close;
    } else if (next >= '0' && next <= '9') {
      const two = template.slice(i + 1, i + 3);
      const one = template.slice(i + 1, i + 2);
      const twoIndex = Number(two);
      const oneIndex = Number(one);
      if (/^\d{2}$/.test(two) && twoIndex >= 1 && twoIndex < match.groups.length) {
        out += match.groups[twoIndex]?.value ?? '';
        i += 2;
      } else if (oneIndex >= 1 && oneIndex < match.groups.length) {
        out += match.groups[oneIndex]?.value ?? '';
        i += 1;
      } else {
        out += char;
      }
    } else {
      out += char;
    }
  }

  return out;
}

export interface ReplacementResult {
  output: string;
  replacements: string[];
  count: number;
}

export function applyReplacement(
  text: string,
  template: string,
  matches: RegexMatch[],
): ReplacementResult {
  const ordered = [...matches].sort((a, b) => a.start - b.start);
  const replacements: string[] = [];
  let output = '';
  let cursor = 0;

  for (const match of ordered) {
    if (match.start < cursor) continue;
    output += text.slice(cursor, match.start);
    const replacement = expandReplacement(template, match, text);
    replacements.push(replacement);
    output += replacement;
    cursor = match.end;
  }

  output += text.slice(cursor);
  return { output, replacements, count: replacements.length };
}

/* -------------------------------------------------------------------------- */
/* Highlighting                                                               */
/* -------------------------------------------------------------------------- */

export type HighlightKind = 'plain' | 'match' | 'group';

export interface HighlightSpan {
  text: string;
  kind: HighlightKind;
  matchIndex: number;
  groupName: string | null;
}

/**
 * Splits the subject into spans. Named capture groups win over the surrounding
 * match so both can be coloured independently. Zero-length matches contribute
 * no span; they are listed in the result panel instead.
 */
export function buildHighlight(text: string, matches: RegexMatch[]): HighlightSpan[] {
  const spans: HighlightSpan[] = [];
  let cursor = 0;

  matches.forEach((match, matchIndex) => {
    if (match.start < cursor || match.end <= match.start) return;

    spans.push({
      text: text.slice(cursor, match.start),
      kind: 'plain',
      matchIndex: -1,
      groupName: null,
    });

    const named = match.groups
      .filter(
        (g) =>
          g.name !== null &&
          g.matched &&
          g.start >= match.start &&
          g.end <= match.end &&
          g.end > g.start,
      )
      .sort((a, b) => a.start - b.start);

    let position = match.start;
    for (const group of named) {
      if (group.start < position) continue;
      if (group.start > position) {
        spans.push({
          text: text.slice(position, group.start),
          kind: 'match',
          matchIndex,
          groupName: null,
        });
      }
      spans.push({
        text: text.slice(group.start, group.end),
        kind: 'group',
        matchIndex,
        groupName: group.name,
      });
      position = group.end;
    }

    if (position < match.end) {
      spans.push({
        text: text.slice(position, match.end),
        kind: 'match',
        matchIndex,
        groupName: null,
      });
    }
    cursor = match.end;
  });

  spans.push({
    text: text.slice(cursor),
    kind: 'plain',
    matchIndex: -1,
    groupName: null,
  });

  return spans.filter((span) => span.text.length > 0);
}

/* -------------------------------------------------------------------------- */
/* Pattern explanation                                                        */
/* -------------------------------------------------------------------------- */

export type TokenKind =
  | 'group'
  | 'lookaround'
  | 'class'
  | 'quantifier'
  | 'anchor'
  | 'escape'
  | 'alternation'
  | 'dot'
  | 'backreference'
  | 'literal';

export interface PatternToken {
  text: string;
  kind: TokenKind;
  note: string;
  capture?: number;
  name?: string;
}

const ESCAPE_NOTES: Record<string, string> = {
  d: 'One digit: 0–9.',
  D: 'One character that is not a digit.',
  w: 'One word character: A–Z, a–z, 0–9 or underscore.',
  W: 'One character that is not a word character.',
  s: 'One whitespace character: space, tab, newline.',
  S: 'One character that is not whitespace.',
  b: 'A word boundary between \\w and non-\\w.',
  B: 'A position that is not a word boundary.',
  n: 'A newline character.',
  r: 'A carriage return.',
  t: 'A tab character.',
  f: 'A form feed.',
  v: 'A vertical tab.',
  '0': 'A null character.',
  '\\': 'A literal backslash.',
  '.': 'A literal dot.',
  '/': 'A literal slash.',
  '-': 'A literal hyphen.',
  '^': 'A literal caret.',
  $: 'A literal dollar sign.',
  '|': 'A literal pipe.',
  '?': 'A literal question mark.',
  '*': 'A literal asterisk.',
  '+': 'A literal plus.',
  '(': 'A literal parenthesis.',
  ')': 'A literal parenthesis.',
  '[': 'A literal bracket.',
  ']': 'A literal bracket.',
  '{': 'A literal brace.',
  '}': 'A literal brace.',
};

function quantifierNote(token: string): string {
  const lazy = token.endsWith('?') && token.length > 1;
  const base = lazy ? token.slice(0, -1) : token;
  let note: string;

  if (base === '*') note = 'Zero or more of the previous token.';
  else if (base === '+') note = 'One or more of the previous token.';
  else if (base === '?') note = 'Zero or one of the previous token (optional).';
  else if (/^\{\d+\}$/.test(base)) {
    const n = base.slice(1, -1);
    note = `Exactly ${n} repetitions of the previous token.`;
  } else if (/^\{\d+,\}$/.test(base)) {
    note = `At least ${base.slice(1, -1).replace(',', '')} repetitions of the previous token.`;
  } else if (/^\{\d+,\d+\}$/.test(base)) {
    const [min, max] = base.slice(1, -1).split(',');
    note = `Between ${min} and ${max} repetitions of the previous token.`;
  } else {
    note = 'A repetition of the previous token.';
  }

  if (lazy) note += ' Lazy: prefers the shortest match.';
  return note;
}

function escapeNote(sequence: string): string {
  const body = sequence.slice(1);
  if (body.startsWith('p{') || body.startsWith('P{')) {
    const negated = body.startsWith('P');
    return `${negated ? 'One character without' : 'One character with'} the Unicode property ${body.slice(2, -1)}. Requires the u flag.`;
  }
  if (body.startsWith('u')) {
    return body.startsWith('u{')
      ? 'A Unicode code point written in hexadecimal.'
      : 'A Unicode character written as four hex digits.';
  }
  if (body.startsWith('x')) return 'A character written as two hex digits.';
  if (body.startsWith('c')) return 'A control character.';
  if (body.startsWith('k<')) {
    const close = body.indexOf('>');
    return `Backreference to the named group ${body.slice(2, close)}.`;
  }
  if (/^\d+$/.test(body)) return `Backreference to capture group ${body}.`;
  return ESCAPE_NOTES[body] ?? `An escaped “${body}”, matched literally.`;
}

/**
 * Tokenizes a pattern into the pieces a reader needs explained. It is a
 * teaching aid, not a parser: malformed patterns still produce best-effort
 * tokens and the regular engine reports the syntax error separately.
 */
export function explainPattern(pattern: string): PatternToken[] {
  const tokens: PatternToken[] = [];
  let captures = 0;
  let i = 0;

  const pushLiteral = (start: number, end: number): void => {
    const text = pattern.slice(start, end);
    tokens.push({
      text,
      kind: 'literal',
      note:
        text.length > 24
          ? `Matches the literal text “${text.slice(0, 24)}…”.`
          : `Matches the literal text “${text}”.`,
    });
  };

  while (i < pattern.length) {
    const char = pattern[i];

    if (char === '\\') {
      let end = i + 2;
      if (pattern[i + 1] === 'u' && pattern[i + 2] === '{') {
        const close = pattern.indexOf('}', i + 3);
        end = close === -1 ? pattern.length : close + 1;
      } else if (pattern[i + 1] === 'x') {
        end = Math.min(i + 4, pattern.length);
      } else if (pattern[i + 1] === 'p' || pattern[i + 1] === 'P') {
        const close = pattern.indexOf('}', i + 3);
        end = close === -1 ? pattern.length : close + 1;
      } else if (pattern[i + 1] === 'k' && pattern[i + 2] === '<') {
        const close = pattern.indexOf('>', i + 3);
        end = close === -1 ? pattern.length : close + 1;
      } else if (pattern[i + 1] === 'c') {
        end = Math.min(i + 3, pattern.length);
      } else if (/[0-9]/.test(pattern[i + 1] ?? '')) {
        end = i + 2;
        while (/[0-9]/.test(pattern[end] ?? '')) end += 1;
      }
      const text = pattern.slice(i, end);
      tokens.push({
        text,
        kind: bodyIsBackref(text) ? 'backreference' : 'escape',
        note: escapeNote(text),
      });
      i = end;
      continue;
    }

    if (char === '[') {
      let end = i + 1;
      let closed = false;
      while (end < pattern.length) {
        if (pattern[end] === '\\') {
          end += 2;
          continue;
        }
        if (pattern[end] === ']') {
          end += 1;
          closed = true;
          break;
        }
        end += 1;
      }
      const text = pattern.slice(i, closed ? end : pattern.length);
      const negated = text.startsWith('[^');
      tokens.push({
        text,
        kind: 'class',
        note: negated
          ? 'One character that is not in the listed set or range.'
          : 'One character from the listed set or range.',
      });
      i = closed ? end : pattern.length;
      continue;
    }

    if (char === '(') {
      if (pattern.startsWith('(?<', i) && !pattern.startsWith('(?<=', i) && !pattern.startsWith('(?<!', i)) {
        const close = pattern.indexOf('>', i + 3);
        const name = close === -1 ? '' : pattern.slice(i + 3, close);
        captures += 1;
        const text = close === -1 ? pattern.slice(i) : pattern.slice(i, close + 1);
        tokens.push({
          text,
          kind: 'group',
          capture: captures,
          name,
          note: `Start of named capture group ${captures} (${name}). Its value is available as $<${name}>.`,
        });
        i += text.length;
        continue;
      }
      if (pattern.startsWith('(?<=', i) || pattern.startsWith('(?<!', i)) {
        const negative = pattern.startsWith('(?<!', i);
        const text = pattern.slice(i, i + 4);
        tokens.push({
          text,
          kind: 'lookaround',
          note: `${negative ? 'Negative' : 'Positive'} lookbehind: checks what comes before the next match without consuming it.`,
        });
        i += 4;
        continue;
      }
      if (pattern.startsWith('(?=', i) || pattern.startsWith('(?!', i)) {
        const negative = pattern.startsWith('(?!', i);
        const text = pattern.slice(i, i + 3);
        tokens.push({
          text,
          kind: 'lookaround',
          note: `${negative ? 'Negative' : 'Positive'} lookahead: checks what comes next without consuming it.`,
        });
        i += 3;
        continue;
      }
      if (pattern.startsWith('(?:', i)) {
        tokens.push({
          text: '(?:',
          kind: 'group',
          note: 'Start of a non-capturing group: groups without adding a numbered capture.',
        });
        i += 3;
        continue;
      }
      captures += 1;
      tokens.push({
        text: '(',
        kind: 'group',
        capture: captures,
        note: `Start of capture group ${captures}.`,
      });
      i += 1;
      continue;
    }

    if (char === ')') {
      tokens.push({
        text: ')',
        kind: 'group',
        note: 'End of the group.',
      });
      i += 1;
      continue;
    }

    if (char === '|') {
      tokens.push({ text: '|', kind: 'alternation', note: 'Alternation: match either the left or the right side.' });
      i += 1;
      continue;
    }

    if (char === '^' || char === '$') {
      tokens.push({
        text: char,
        kind: 'anchor',
        note:
          char === '^'
            ? 'Anchor at the start of the input, or of each line with the m flag.'
            : 'Anchor at the end of the input, or of each line with the m flag.',
      });
      i += 1;
      continue;
    }

    if (char === '.') {
      tokens.push({
        text: '.',
        kind: 'dot',
        note: 'Any character except a line break; also matches line breaks with the s flag.',
      });
      i += 1;
      continue;
    }

    if (char === '*' || char === '+' || char === '?') {
      let end = i + 1;
      if (pattern[end] === '?') end += 1;
      const text = pattern.slice(i, end);
      tokens.push({ text, kind: 'quantifier', note: quantifierNote(text) });
      i = end;
      continue;
    }

    if (char === '{') {
      const match = pattern.slice(i).match(/^\{\d+(?:,\d*)?\}\??/);
      if (match) {
        tokens.push({ text: match[0], kind: 'quantifier', note: quantifierNote(match[0]) });
        i += match[0].length;
        continue;
      }
    }

    let end = i + 1;
    while (end < pattern.length && !'\\[](){}*+?.^$|'.includes(pattern[end] ?? '')) {
      end += 1;
    }
    pushLiteral(i, end);
    i = end;
  }

  return tokens;
}

function bodyIsBackref(sequence: string): boolean {
  return /^\\\d+$/.test(sequence) || /^\\k<.+>$/.test(sequence);
}
