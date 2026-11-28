import './style.css';
import {
  DEFAULT_FLAGS,
  FLAG_INFO,
  applyReplacement,
  buildHighlight,
  explainPattern,
  normalizeFlags,
  toggleFlag,
  type MatchResult,
  type PatternToken,
  type RegexMatch,
} from './lib/regex';
import { MatchEngine } from './lib/engine';
import { LIBRARY } from './lib/library';
import { REFERENCE } from './lib/reference';
import {
  addSaved,
  deleteSaved,
  loadDraft,
  loadSaved,
  loadTheme,
  persistDraft,
  persistTheme,
  preferredTheme,
  type Draft,
  type SavedPattern,
  type Theme,
} from './lib/storage';

type TabName = 'explain' | 'library' | 'saved' | 'reference';

const STARTER: Draft = {
  pattern: String.raw`(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})`,
  flags: DEFAULT_FLAGS,
  text: 'Deployed 2026-11-28\nReworked 2027-01-04\nNot a date: 28.11.2026\nImpossible: 2026-02-31',
  replacement: '$<day>.$<month>.$<year>',
  replaceMode: false,
};

function el<T extends Element>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

const els = {
  pattern: el<HTMLInputElement>('#pattern'),
  flags: el<HTMLDivElement>('#flags'),
  flagReadout: el<HTMLSpanElement>('#flag-readout'),
  notice: el<HTMLDivElement>('#regex-error'),
  subject: el<HTMLTextAreaElement>('#subject'),
  highlight: el<HTMLDivElement>('#highlight'),
  textMeta: el<HTMLSpanElement>('#text-meta'),
  clearText: el<HTMLButtonElement>('#clear-text'),
  replaceToggle: el<HTMLInputElement>('#replace-toggle'),
  replaceControls: el<HTMLDivElement>('#replace-controls'),
  replacement: el<HTMLInputElement>('#replacement'),
  replaceMeta: el<HTMLSpanElement>('#replace-meta'),
  replaceOutput: el<HTMLPreElement>('#replace-output'),
  copyReplace: el<HTMLButtonElement>('#copy-replace'),
  matchMeta: el<HTMLSpanElement>('#match-meta'),
  matchList: el<HTMLDivElement>('#match-list'),
  copyJson: el<HTMLButtonElement>('#copy-json'),
  copyRegex: el<HTMLButtonElement>('#copy-regex'),
  savePattern: el<HTMLButtonElement>('#save-pattern'),
  exportButton: el<HTMLButtonElement>('#export'),
  explainList: el<HTMLDivElement>('#explain-list'),
  librarySearch: el<HTMLInputElement>('#library-search'),
  libraryList: el<HTMLDivElement>('#library-list'),
  saveForm: el<HTMLFormElement>('#save-form'),
  saveName: el<HTMLInputElement>('#save-name'),
  savedList: el<HTMLDivElement>('#saved-list'),
  referenceList: el<HTMLDivElement>('#reference-list'),
  themeToggle: el<HTMLButtonElement>('#theme-toggle'),
  themeLabel: el<HTMLSpanElement>('#theme-label'),
  toast: el<HTMLDivElement>('#toast'),
  tabs: Array.from(document.querySelectorAll<HTMLButtonElement>('.tab')),
  panels: Array.from(document.querySelectorAll<HTMLElement>('.panel')),
};

const draft = loadDraft();
const state: Draft = draft ?? { ...STARTER };
state.flags = normalizeFlags(state.flags).ok ? normalizeFlags(state.flags).flags : DEFAULT_FLAGS;

const engine = new MatchEngine();
let saved: SavedPattern[] = loadSaved();
let lastResult: MatchResult | null = null;
let lastReplacement = '';
let runSequence = 0;
let runTimer: number | undefined;
let draftTimer: number | undefined;
let toastTimer: number | undefined;

/* -------------------------------------------------------------------------- */
/* Theme                                                                      */
/* -------------------------------------------------------------------------- */

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  els.themeLabel.textContent = theme === 'dark' ? 'Light' : 'Dark';
  els.themeToggle.setAttribute('aria-pressed', String(theme === 'light'));
  els.themeToggle.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#0a0c0e' : '#f6f7f8');
}

function toggleTheme(): void {
  const next: Theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(next);
  persistTheme(next);
}

/* -------------------------------------------------------------------------- */
/* Flags                                                                      */
/* -------------------------------------------------------------------------- */

function renderFlags(): void {
  els.flags.replaceChildren();
  for (const info of FLAG_INFO) {
    const active = state.flags.includes(info.flag);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `flag${active ? ' is-on' : ''}`;
    button.textContent = info.flag;
    button.title = `${info.label} — ${info.description}`;
    button.setAttribute('aria-label', `${info.label} flag`);
    button.setAttribute('aria-pressed', String(active));
    button.addEventListener('click', () => {
      state.flags = toggleFlag(state.flags, info.flag);
      renderFlags();
      scheduleDraft();
      scheduleRun(0);
    });
    els.flags.append(button);
  }
  els.flagReadout.textContent = state.flags || '—';
}

/* -------------------------------------------------------------------------- */
/* Rendering                                                                  */
/* -------------------------------------------------------------------------- */

function updateTextMeta(): void {
  const characters = state.text.length;
  const lines = state.text.length === 0 ? 0 : state.text.split('\n').length;
  els.textMeta.textContent = `${characters.toLocaleString()} chars · ${lines.toLocaleString()} ${lines === 1 ? 'line' : 'lines'}`;
}

function showNotice(result: MatchResult): void {
  const message = !result.ok ? result.error : result.warning;
  if (!message) {
    els.notice.hidden = true;
    els.notice.textContent = '';
    els.notice.className = 'notice';
    return;
  }
  els.notice.hidden = false;
  els.notice.className = `notice ${result.ok ? 'is-warning' : 'is-error'}`;
  els.notice.textContent = message;
}

function previewValue(value: string, max = 180): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
  return escaped.length > max ? `${escaped.slice(0, max)}…` : escaped;
}

function makeMatchCard(match: RegexMatch): HTMLElement {
  const card = document.createElement('article');
  card.className = 'match';

  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'match-head';
  head.title = 'Select this match in the test string';

  const ordinal = document.createElement('span');
  ordinal.className = 'match-ordinal';
  ordinal.textContent = `#${match.index + 1}`;

  const range = document.createElement('span');
  range.className = 'match-range';
  range.textContent = `${match.start}–${match.end}`;

  const value = document.createElement('code');
  value.className = 'match-value';
  value.textContent = `"${previewValue(match.value)}"`;

  head.append(ordinal, value, range);
  head.addEventListener('click', () => selectRange(match.start, match.end, card));
  card.append(head);

  if (match.groups.length > 1) {
    const groups = document.createElement('div');
    groups.className = 'groups';

    for (const group of match.groups.slice(1)) {
      const row = document.createElement('div');
      row.className = `group-row${group.matched ? '' : ' is-unmatched'}`;

      const label = document.createElement('span');
      label.className = 'group-label';
      label.textContent = group.name ?? String(group.index);

      if (group.name) {
        const tag = document.createElement('span');
        tag.className = 'group-tag';
        tag.textContent = `#${group.index}`;
        label.append(tag);
      }

      const groupValue = document.createElement('code');
      groupValue.className = 'group-value';
      groupValue.textContent = group.matched ? `"${previewValue(group.value, 120)}"` : 'unmatched';

      const position = document.createElement('span');
      position.className = 'group-pos';
      position.textContent = group.matched ? `${group.start}–${group.end}` : '—';

      row.append(label, groupValue, position);
      groups.append(row);
    }

    card.append(groups);
  }

  return card;
}

function renderMatches(result: MatchResult): void {
  els.matchList.replaceChildren();

  if (!result.ok) {
    els.matchMeta.textContent = '—';
    const empty = document.createElement('p');
    empty.className = 'empty is-error';
    empty.textContent = 'No results: the pattern is not valid.';
    els.matchList.append(empty);
    return;
  }

  if (result.emptyPattern) {
    els.matchMeta.textContent = 'waiting for a pattern';
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Type a pattern above to start matching.';
    els.matchList.append(empty);
    return;
  }

  const count = result.matches.length;
  els.matchMeta.textContent = `${count.toLocaleString()} ${count === 1 ? 'match' : 'matches'}${
    result.truncated ? ' (capped)' : ''
  } · ${result.ms < 1 ? '<1' : result.ms.toFixed(1)} ms`;

  if (count === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'No matches in this test string.';
    els.matchList.append(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  const visible = result.matches.slice(0, 200);
  for (const match of visible) fragment.append(makeMatchCard(match));

  if (result.matches.length > visible.length) {
    const more = document.createElement('p');
    more.className = 'empty';
    more.textContent = `Showing the first ${visible.length} of ${result.matches.length} matches. Refine the pattern to see the rest.`;
    fragment.append(more);
  }

  els.matchList.append(fragment);
}

function selectRange(start: number, end: number, card: HTMLElement): void {
  els.subject.focus({ preventScroll: true });
  els.subject.setSelectionRange(start, end);
  els.matchList.querySelectorAll('.match.is-selected').forEach((node) => {
    node.classList.remove('is-selected');
  });
  card.classList.add('is-selected');
}

function renderHighlight(matches: RegexMatch[]): void {
  const fragment = document.createDocumentFragment();
  for (const span of buildHighlight(state.text, matches)) {
    if (span.kind === 'plain') {
      fragment.append(document.createTextNode(span.text));
      continue;
    }
    const node = document.createElement('span');
    node.className =
      span.kind === 'group' ? 'hl hl-group' : `hl hl-match hl-tone-${span.matchIndex % 6}`;
    node.textContent = span.text;
    fragment.append(node);
  }
  fragment.append(document.createTextNode('\n'));
  els.highlight.replaceChildren(fragment);
  syncScroll();
}

function syncScroll(): void {
  els.highlight.scrollTop = els.subject.scrollTop;
  els.highlight.scrollLeft = els.subject.scrollLeft;
}

function renderReplace(result: MatchResult | null): void {
  els.replaceControls.hidden = !state.replaceMode;
  if (!state.replaceMode) return;

  if (!result || !result.ok) {
    lastReplacement = '';
    els.replaceMeta.textContent = 'waiting for a valid pattern';
    els.replaceOutput.textContent = '';
    return;
  }

  const { output, count } = applyReplacement(state.text, state.replacement, result.matches);
  lastReplacement = output;
  els.replaceMeta.textContent = `${count.toLocaleString()} ${count === 1 ? 'replacement' : 'replacements'} · ${output.length.toLocaleString()} chars`;
  els.replaceOutput.textContent = output;
}

function displayToken(token: PatternToken): string {
  if (token.text === ' ') return '␠';
  if (token.text === '\n') return '\\n';
  return token.text.length > 40 ? `${token.text.slice(0, 40)}…` : token.text;
}

function renderExplain(): void {
  els.explainList.replaceChildren();

  if (state.pattern.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Token explanations appear as you type a pattern.';
    els.explainList.append(empty);
    return;
  }

  const tokens = explainPattern(state.pattern);
  const captures = tokens.filter((token) => token.capture !== undefined).length;

  const summary = document.createElement('p');
  summary.className = 'explain-summary';
  summary.textContent = `${tokens.length} token${tokens.length === 1 ? '' : 's'} · ${captures} capture group${captures === 1 ? '' : 's'}`;
  els.explainList.append(summary);

  for (const token of tokens) {
    const row = document.createElement('div');
    row.className = 'token-row';

    const code = document.createElement('code');
    code.className = `token token-${token.kind}`;
    code.textContent = displayToken(token);

    const note = document.createElement('span');
    note.className = 'token-note';
    note.textContent = token.note;

    row.append(code, note);
    els.explainList.append(row);
  }
}

function renderLibrary(filter: string): void {
  els.libraryList.replaceChildren();
  const query = filter.trim().toLowerCase();
  const items = LIBRARY.filter((item) => {
    if (!query) return true;
    return `${item.title} ${item.pattern} ${item.category} ${item.note}`.toLowerCase().includes(query);
  });

  if (items.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'No patterns match that filter.';
    els.libraryList.append(empty);
    return;
  }

  const categories = Array.from(new Set(items.map((item) => item.category)));
  for (const category of categories) {
    const section = document.createElement('section');
    section.className = 'library-section';

    const heading = document.createElement('h3');
    heading.className = 'section-title';
    heading.textContent = category;
    section.append(heading);

    for (const item of items.filter((entry) => entry.category === category)) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'lib-card';

      const title = document.createElement('span');
      title.className = 'lib-title';
      title.textContent = item.title;

      const regex = document.createElement('code');
      regex.className = 'lib-regex';
      regex.textContent = `/${item.pattern}/${item.flags}`;

      const note = document.createElement('span');
      note.className = 'lib-note';
      note.textContent = item.note;

      card.append(title, regex, note);

      if (item.caveat) {
        const caveat = document.createElement('span');
        caveat.className = 'lib-caveat';
        caveat.textContent = `Caveat: ${item.caveat}`;
        card.append(caveat);
      }

      card.addEventListener('click', () => loadPattern(item.pattern, item.flags, item.sample));
      section.append(card);
    }

    els.libraryList.append(section);
  }
}

function renderSaved(): void {
  els.savedList.replaceChildren();

  if (saved.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'No saved patterns yet. Save the current one above.';
    els.savedList.append(empty);
    return;
  }

  for (const item of saved) {
    const article = document.createElement('article');
    article.className = 'saved-item';

    const top = document.createElement('div');
    top.className = 'saved-top';

    const name = document.createElement('span');
    name.className = 'saved-name';
    name.textContent = item.name;

    const time = document.createElement('time');
    time.className = 'saved-time';
    time.dateTime = new Date(item.savedAt).toISOString();
    time.textContent = new Date(item.savedAt).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });

    top.append(name, time);

    const regex = document.createElement('code');
    regex.className = 'saved-regex';
    regex.textContent = `/${item.pattern}/${item.flags}`;

    const actions = document.createElement('div');
    actions.className = 'saved-actions';

    const load = document.createElement('button');
    load.type = 'button';
    load.className = 'btn btn-quiet btn-small';
    load.textContent = 'Load';
    load.addEventListener('click', () => loadPattern(item.pattern, item.flags, item.sample));

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'btn btn-quiet btn-small';
    copy.textContent = 'Copy';
    copy.addEventListener('click', () => copyText(`/${item.pattern}/${item.flags}`, 'Pattern'));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn-quiet btn-small is-danger';
    remove.textContent = 'Delete';
    remove.addEventListener('click', () => {
      saved = deleteSaved(saved, item.id);
      renderSaved();
      toast(`Deleted “${item.name}”.`);
    });

    actions.append(load, copy, remove);
    article.append(top, regex, actions);
    els.savedList.append(article);
  }
}

function renderReference(): void {
  els.referenceList.replaceChildren();
  for (const group of REFERENCE) {
    const section = document.createElement('section');
    section.className = 'reference-section';

    const heading = document.createElement('h3');
    heading.className = 'section-title';
    heading.textContent = group.title;

    const list = document.createElement('dl');
    list.className = 'reference-list';

    for (const item of group.items) {
      const term = document.createElement('dt');
      const code = document.createElement('code');
      code.textContent = item.token;
      term.append(code);

      const description = document.createElement('dd');
      description.textContent = item.description;

      list.append(term, description);
    }

    section.append(heading, list);
    els.referenceList.append(section);
  }
}

function renderAll(result: MatchResult): void {
  showNotice(result);
  renderMatches(result);
  renderHighlight(result.ok ? result.matches : []);
  renderReplace(result);
  renderExplain();
}

/* -------------------------------------------------------------------------- */
/* Running                                                                    */
/* -------------------------------------------------------------------------- */

function scheduleRun(delay = 140): void {
  window.clearTimeout(runTimer);
  runTimer = window.setTimeout(() => {
    void run();
  }, delay);
}

async function run(): Promise<void> {
  const sequence = (runSequence += 1);
  els.matchMeta.textContent = 'matching…';
  const flags = state.flags;
  const result = await engine.run(state.pattern, flags, state.text);
  if (sequence !== runSequence) return;
  lastResult = result;
  renderAll(result);
}

/* -------------------------------------------------------------------------- */
/* Persistence & actions                                                      */
/* -------------------------------------------------------------------------- */

function scheduleDraft(): void {
  window.clearTimeout(draftTimer);
  draftTimer = window.setTimeout(() => persistDraft({ ...state }), 350);
}

function loadPattern(pattern: string, flags: string, sample: string): void {
  state.pattern = pattern;
  state.flags = normalizeFlags(flags).ok ? normalizeFlags(flags).flags : DEFAULT_FLAGS;
  state.text = sample;
  els.pattern.value = pattern;
  els.subject.value = sample;
  els.pattern.focus({ preventScroll: true });
  renderFlags();
  updateTextMeta();
  renderHighlight([]);
  scheduleDraft();
  scheduleRun(0);
}

function saveCurrent(): void {
  const typed = els.saveName.value.trim();
  const fallback = state.pattern.trim().slice(0, 40) || 'Untitled pattern';
  const name = typed || fallback;
  saved = addSaved(saved, {
    name,
    pattern: state.pattern,
    flags: state.flags,
    sample: state.text,
  });
  els.saveName.value = '';
  renderSaved();
  toast(`Saved “${name}” in this browser.`);
}

function exportPatterns(): void {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    current: {
      pattern: state.pattern,
      flags: state.flags,
      text: state.text,
      replacement: state.replacement,
      replaceMode: state.replaceMode,
    },
    saved,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'regex-naerdev-patterns.json';
  link.click();
  URL.revokeObjectURL(url);
  toast('Exported patterns as JSON.');
}

async function copyText(text: string, label: string): Promise<void> {
  if (text.length === 0) {
    toast('Nothing to copy yet.');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} copied.`);
  } catch {
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.append(helper);
    helper.select();
    const copied = document.execCommand('copy');
    helper.remove();
    toast(copied ? `${label} copied.` : 'Copy blocked by the browser.');
  }
}

function toast(message: string): void {
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => els.toast.classList.remove('is-visible'), 2400);
}

function selectTab(name: TabName): void {
  for (const tab of els.tabs) {
    const active = tab.dataset.tab === name;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  for (const panel of els.panels) {
    const active = panel.id === `panel-${name}`;
    panel.classList.toggle('is-active', active);
    panel.hidden = !active;
  }
}

/* -------------------------------------------------------------------------- */
/* Events                                                                     */
/* -------------------------------------------------------------------------- */

els.pattern.addEventListener('input', () => {
  state.pattern = els.pattern.value;
  renderExplain();
  scheduleDraft();
  scheduleRun();
});

els.subject.addEventListener('input', () => {
  state.text = els.subject.value;
  updateTextMeta();
  renderHighlight([]);
  renderReplace(null);
  scheduleDraft();
  scheduleRun();
});

els.subject.addEventListener('scroll', syncScroll);

els.clearText.addEventListener('click', () => {
  state.text = '';
  els.subject.value = '';
  updateTextMeta();
  renderHighlight([]);
  els.subject.focus();
  scheduleDraft();
  scheduleRun(0);
});

els.replaceToggle.addEventListener('change', () => {
  state.replaceMode = els.replaceToggle.checked;
  renderReplace(lastResult);
  scheduleDraft();
  if (state.replaceMode) els.replacement.focus();
});

els.replacement.addEventListener('input', () => {
  state.replacement = els.replacement.value;
  renderReplace(lastResult);
  scheduleDraft();
});

els.copyReplace.addEventListener('click', () => {
  void copyText(lastReplacement, 'Replacement result');
});

els.copyRegex.addEventListener('click', () => {
  void copyText(`/${state.pattern}/${state.flags}`, 'Regex');
});

els.copyJson.addEventListener('click', () => {
  const payload = {
    pattern: state.pattern,
    flags: state.flags,
    matches: lastResult?.matches ?? [],
  };
  void copyText(JSON.stringify(payload, null, 2), 'Match JSON');
});

els.savePattern.addEventListener('click', saveCurrent);

els.saveForm.addEventListener('submit', (event) => {
  event.preventDefault();
  saveCurrent();
});

els.exportButton.addEventListener('click', exportPatterns);

els.themeToggle.addEventListener('click', toggleTheme);

els.librarySearch.addEventListener('input', () => renderLibrary(els.librarySearch.value));

for (const tab of els.tabs) {
  tab.addEventListener('click', () => selectTab(tab.dataset.tab as TabName));
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */

applyTheme(loadTheme() ?? preferredTheme());
renderFlags();
renderReference();
renderLibrary('');
renderSaved();
renderExplain();

els.pattern.value = state.pattern;
els.subject.value = state.text;
els.replacement.value = state.replacement;
els.replaceToggle.checked = state.replaceMode;
updateTextMeta();
renderHighlight([]);
void run();
