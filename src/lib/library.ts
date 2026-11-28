export type LibraryCategory = 'Validation' | 'Web & markup' | 'Numbers & identifiers' | 'Text cleanup';

export interface LibraryPattern {
  id: string;
  title: string;
  category: LibraryCategory;
  pattern: string;
  flags: string;
  sample: string;
  note: string;
  caveat?: string;
}

/**
 * Patterns are starting points, not validators. Anything labelled "shape"
 * checks the form of the text only; real validity needs a parser or a server.
 */
export const LIBRARY: LibraryPattern[] = [
  {
    id: 'email-like',
    title: 'Email-like strings',
    category: 'Validation',
    pattern: String.raw`[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}`,
    flags: 'g',
    sample:
      'hello@naerdev.ch\nsupport@example.co.uk\nnando@\n@naerdev.ch\nnot an email',
    note: 'Finds the common local@domain.tld shape.',
    caveat:
      'Shape check only. It cannot prove an address exists and rejects valid international addresses. Send a confirmation mail instead of trusting a regex.',
  },
  {
    id: 'url-http',
    title: 'HTTP and HTTPS URLs',
    category: 'Validation',
    pattern: String.raw`https?://(?:[\w-]+\.)+[\w-]{2,}(?:/[^\s"'<>]*)?`,
    flags: 'gi',
    sample:
      'Docs: https://naerdev.ch/projects.html\nRepo: https://github.com/NandoErniDev/regex\nBare domain: naerdev.ch\nFTP: ftp://example.com/file',
    note: 'Matches http(s) URLs with an optional path, including case-insensitive schemes.',
    caveat:
      'Covers ordinary web URLs only. IPv6 hosts, IDNs, ports and trailing punctuation need more than one pattern.',
  },
  {
    id: 'date-iso',
    title: 'ISO date shape',
    category: 'Validation',
    pattern: String.raw`\b(\d{4})-(\d{2})-(\d{2})\b`,
    flags: 'g',
    sample: 'Released 2026-11-28.\nImpossible but well-shaped: 2026-02-31.\nWrong order: 28.11.2026.',
    note: 'Captures year, month and day separately.',
    caveat:
      'Shape only: 2026-02-31 and 2026-13-45 both match. Validate the calendar date in code after matching.',
  },
  {
    id: 'numbers',
    title: 'Decimal numbers',
    category: 'Numbers & identifiers',
    pattern: String.raw`-?\d+(?:[.,]\d+)?`,
    flags: 'g',
    sample: 'Total: 1284.50\nDelta: -12\nSwiss format: 1’284,50\nVersion: v2',
    note: 'Signed integers and decimals with a dot or comma separator.',
    caveat:
      'No thousands separators, locale rules, currency symbols or scientific notation. Not a number parser.',
  },
  {
    id: 'date-named',
    title: 'ISO date with named groups',
    category: 'Numbers & identifiers',
    pattern: String.raw`(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})`,
    flags: 'g',
    sample: 'Deployed 2026-11-28\nRevision 2027-01-04\nUnstructured 28.11.2026',
    note: 'Named groups appear in the match panel and are usable as $<year> in replace mode.',
  },
  {
    id: 'semver',
    title: 'Semantic versions',
    category: 'Numbers & identifiers',
    pattern: String.raw`\b(?<major>0|[1-9]\d*)\.(?<minor>0|[1-9]\d*)\.(?<patch>0|[1-9]\d*)(?:-(?<pre>[0-9A-Za-z.-]+))?(?:\+(?<build>[0-9A-Za-z.-]+))?\b`,
    flags: 'g',
    sample: 'regex@1.4.2\nnext@2.0.0-rc.1\ninvalid 01.2.3\nplain 7.8.9+build.42',
    note: 'Strict SemVer 2.0.0 core, plus optional pre-release and build metadata.',
  },
  {
    id: 'ipv4',
    title: 'IPv4 addresses',
    category: 'Validation',
    pattern: String.raw`\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b`,
    flags: 'g',
    sample: 'Gateway 192.168.0.1\nPublic 203.0.113.42\nInvalid 999.1.1.1\nOnly three 10.0.0',
    note: 'Each octet is limited to 0–255.',
    caveat: 'IPv4 only. It says nothing about reachability, private ranges or IPv6.',
  },
  {
    id: 'hex-colour',
    title: 'Hex colours',
    category: 'Web & markup',
    pattern: String.raw`#(?:[0-9a-f]{3}|[0-9a-f]{6})\b`,
    flags: 'gi',
    sample: '--accent: #57e0c0;\n--ink: #0f1317;\n--short: #abc;\n--invalid: #12',
    note: 'Three- or six-digit hex colours, with an optional leading hash.',
  },
  {
    id: 'markdown-link',
    title: 'Markdown links',
    category: 'Web & markup',
    pattern: String.raw`\[(?<text>[^\]]+)\]\((?<href>[^)\s]+)\)`,
    flags: 'g',
    sample: 'Read the [docs](https://naerdev.ch/docs) or the [repo](https://github.com/NandoErniDev/regex).\nBroken [link] (no url).',
    note: 'Captures the link text and the target separately.',
    caveat: 'Inline links only; reference-style links and nested brackets are out of scope.',
  },
  {
    id: 'html-tag',
    title: 'Paired HTML tags',
    category: 'Web & markup',
    pattern: String.raw`<(?<tag>[a-z][\w-]*)(?:\s[^>]*)?>.*?</\k<tag>>`,
    flags: 'gis',
    sample: '<p class="lede">A quiet paragraph.</p>\n<div><span>nested</span></div>',
    note: 'Uses a named backreference so the closing tag must match the opening one.',
    caveat:
      'Regex is the wrong tool for real HTML. This fails on nesting, comments and malformed markup; use a DOM parser.',
  },
  {
    id: 'duplicate-words',
    title: 'Repeated words',
    category: 'Text cleanup',
    pattern: String.raw`\b(?<word>\w+)\s+\k<word>\b`,
    flags: 'gi',
    sample: 'This is is a test.\nThe the quick brown fox jumps over over the lazy dog.',
    note: 'Case-insensitive backreference finds accidental duplicates.',
  },
  {
    id: 'trailing-space',
    title: 'Trailing spaces',
    category: 'Text cleanup',
    pattern: String.raw`[ \t]+$`,
    flags: 'gm',
    sample: 'clean line\nline with spaces   \nline with a tab\t\n   leading spaces are fine',
    note: 'Use replace mode with an empty replacement to trim line endings.',
  },
  {
    id: 'log-level',
    title: 'Log levels',
    category: 'Text cleanup',
    pattern: String.raw`\b(?<level>TRACE|DEBUG|INFO|WARN|ERROR|FATAL)\b`,
    flags: 'g',
    sample: 'INFO boot\nDEBUG cache warm\nWARN fallback\nERROR fetch failed\nFATAL abort',
    note: 'The named level group makes severity easy to post-process.',
  },
  {
    id: 'slug',
    title: 'URL slugs',
    category: 'Web & markup',
    pattern: String.raw`^[a-z0-9]+(?:-[a-z0-9]+)*$`,
    flags: 'gm',
    sample: 'regex-workbench\nnando-erni\nBad_Slug\n- leading-dash',
    note: 'Lowercase words joined by single hyphens, anchored per line.',
  },
];
