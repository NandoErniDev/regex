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
  return /\( (?:\?:|<[^>]*>)?[^()]*[*+][^()]*\)(?:[*+]|\{\d*,?\d*\})/.test(simplified);
}

%s
