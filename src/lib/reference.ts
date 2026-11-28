export interface ReferenceItem {
  token: string;
  description: string;
}

export interface ReferenceGroup {
  title: string;
  items: ReferenceItem[];
}

export const REFERENCE: ReferenceGroup[] = [
  {
    title: 'Anchors & boundaries',
    items: [
      { token: '^', description: 'Start of input, or of a line with the m flag.' },
      { token: '$', description: 'End of input, or of a line with the m flag.' },
      { token: String.raw`\b`, description: 'Word boundary between \\w and non-\\w.' },
      { token: String.raw`\B`, description: 'Any position that is not a word boundary.' },
    ],
  },
  {
    title: 'Character classes',
    items: [
      { token: '.', description: 'Any character except a line break (all with s).' },
      { token: String.raw`\d`, description: 'A digit 0–9. \\D is the negated form.' },
      { token: String.raw`\w`, description: 'Word character: A–Z, a–z, 0–9, underscore.' },
      { token: String.raw`\s`, description: 'Whitespace: space, tab, newline, form feed.' },
      { token: '[abc]', description: 'One of the listed characters.' },
      { token: '[^abc]', description: 'One character that is not listed.' },
      { token: '[a-z0-9]', description: 'A range inside a character class.' },
      { token: String.raw`\p{L}`, description: 'A Unicode property, e.g. any letter. Needs u.' },
    ],
  },
  {
    title: 'Quantifiers',
    items: [
      { token: '*', description: 'Zero or more. Lazy form: *?.' },
      { token: '+', description: 'One or more. Lazy form: +?.' },
      { token: '?', description: 'Zero or one. Lazy form: ??.' },
      { token: '{3}', description: 'Exactly three repetitions.' },
      { token: '{2,}', description: 'At least two repetitions.' },
      { token: '{2,5}', description: 'Between two and five repetitions.' },
    ],
  },
  {
    title: 'Groups & references',
    items: [
      { token: '(...)', description: 'Capturing group, numbered from 1.' },
      { token: '(?:...)', description: 'Non-capturing group for grouping only.' },
      { token: '(?<name>...)', description: 'Named capturing group.' },
      { token: 'a|b', description: 'Alternation: either a or b.' },
      { token: String.raw`\1`, description: 'Backreference to capture group 1.' },
      { token: String.raw`\k<name>`, description: 'Backreference to a named group.' },
    ],
  },
  {
    title: 'Assertions',
    items: [
      { token: '(?=...)', description: 'Positive lookahead: what follows must match.' },
      { token: '(?!...)', description: 'Negative lookahead: what follows must not match.' },
      { token: '(?<=...)', description: 'Positive lookbehind: what precedes must match.' },
      { token: '(?<!...)', description: 'Negative lookbehind: what precedes must not match.' },
    ],
  },
  {
    title: 'Escapes',
    items: [
      { token: String.raw`\.`, description: 'A literal dot, and so on for metacharacters.' },
      { token: String.raw`\n`, description: 'Newline. Also \\t tab, \\r return.' },
      { token: String.raw`\u00e9`, description: 'A character by code point (é).' },
      { token: String.raw`\x41`, description: 'A character by two hex digits (A).' },
      { token: String.raw`\\`, description: 'A literal backslash.' },
    ],
  },
];
