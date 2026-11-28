/**
 * localStorage access is defensive: the app must keep working when storage is
 * blocked (private windows, embedded frames, disabled cookies).
 */

export interface SavedPattern {
  id: string;
  name: string;
  pattern: string;
  flags: string;
  sample: string;
  savedAt: number;
}

export interface Draft {
  pattern: string;
  flags: string;
  text: string;
  replacement: string;
  replaceMode: boolean;
}

export type Theme = 'dark' | 'light';

const SAVED_KEY = 'regex.naerdev.saved.v1';
const THEME_KEY = 'regex.naerdev.theme.v1';
const DRAFT_KEY = 'regex.naerdev.draft.v1';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage unavailable — in-memory session still works */
  }
}

function remove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function loadSaved(): SavedPattern[] {
  const raw = read(SAVED_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSavedPattern).sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

function isSavedPattern(value: unknown): value is SavedPattern {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.pattern === 'string' &&
    typeof item.flags === 'string' &&
    typeof item.sample === 'string' &&
    typeof item.savedAt === 'number'
  );
}

export function persistSaved(list: SavedPattern[]): void {
  write(SAVED_KEY, JSON.stringify(list));
}

export function addSaved(
  list: SavedPattern[],
  input: Pick<SavedPattern, 'name' | 'pattern' | 'flags' | 'sample'>,
): SavedPattern[] {
  const entry: SavedPattern = {
    ...input,
    id:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    savedAt: Date.now(),
  };
  const next = [entry, ...list].slice(0, 100);
  persistSaved(next);
  return next;
}

export function deleteSaved(list: SavedPattern[], id: string): SavedPattern[] {
  const next = list.filter((item) => item.id !== id);
  persistSaved(next);
  return next;
}

export function loadTheme(): Theme | null {
  const value = read(THEME_KEY);
  return value === 'light' || value === 'dark' ? value : null;
}

export function persistTheme(theme: Theme): void {
  write(THEME_KEY, theme);
}

export function loadDraft(): Draft | null {
  const raw = read(DRAFT_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Draft>;
    if (typeof parsed.pattern !== 'string' || typeof parsed.flags !== 'string') return null;
    return {
      pattern: parsed.pattern,
      flags: parsed.flags,
      text: typeof parsed.text === 'string' ? parsed.text : '',
      replacement: typeof parsed.replacement === 'string' ? parsed.replacement : '',
      replaceMode: parsed.replaceMode === true,
    };
  } catch {
    return null;
  }
}

export function persistDraft(draft: Draft): void {
  write(DRAFT_KEY, JSON.stringify(draft));
}

export function clearDraft(): void {
  remove(DRAFT_KEY);
}

export function preferredTheme(): Theme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}
