# REGEX — pattern workbench

A precise, local regular expression workbench for JavaScript. Live matching, every capture group, exact positions, a guarded engine, and a replacement preview.

**Live:** [regex.naerdev.ch](https://regex.naerdev.ch) · **Source:** [NandoErniDev/regex](https://github.com/NandoErniDev/regex)

No accounts, no AI, no analytics. Patterns and test text stay in the browser.

## What it does

- **Live matching** against your browser's native `RegExp`, debounced while typing.
- **Flags** `g`, `i`, `m`, `s`, `u` and `y`, with a readable `/pattern/flags` readout.
- **Highlights** every match in the test string; named capture groups get their own colour and are labelled in the result panel.
- **Match details** for every match: ordinal, `start–end` (UTF-16) range, whole value, and each numbered or named group with its own range. Click a match to select it in the editor.
- **Replace mode** with a live preview using JavaScript replacement semantics (`$1`, `$<name>`, `$&`, `$\``, `$'`, `$$`).
- **Explain** panel tokenising the pattern: anchors, classes, escapes, quantifiers, groups, lookarounds and backreferences, with capture numbering.
- **Library** of useful patterns — email-like strings, URLs, dates, numbers, SemVer, IPv4, hex colours, Markdown links, repeated words and more. Validation-shaped examples carry an explicit caveat.
- **Saved patterns** in `localStorage`, plus copy-as-literal, copy-match-JSON and JSON export.
- **Quick reference** for the syntax most people actually reach for.
- **Invalid patterns** produce a readable error instead of a broken view.
- **Dark and light themes**, following the system preference until you choose one.

## Safety and its limits

JavaScript's `RegExp` is synchronous and **cannot be interrupted while it backtracks**. No browser tool can promise that an arbitrary pattern is harmless. This app reduces the risk instead of pretending it is gone:

- Matching runs in a **Web Worker**, never on the UI thread.
- Each run has a **600 ms hard stop**. When it expires, the worker is terminated and replaced, so a catastrophic pattern cannot freeze the page.
- Results are capped at **2,000 matches**; subjects over **2,000,000 characters** are rejected.
- A conservative heuristic flags classic nested-quantifier shapes such as `(a+)+`, but it is only an advisory — the timeout is the actual guard.
- A terminated pattern reports an explicit error; it is never silently truncated to look successful.

Other deliberate limits:

- Syntax and behaviour are the **host browser's JavaScript engine** (ES2024-era). There can be small differences between engines, and there is no PCRE/RE2 compatibility layer.
- The `y` (sticky) flag starts each run at index 0.
- Highlights are an overlay on a transparent `<textarea>`; extremely long unbroken tokens may wrap slightly differently in rare font/engine combinations.
- Saved patterns live in this origin's `localStorage`. Clearing site data removes them; export first if they matter.
- The library's email, URL, date and number examples are **shape checks, not validators**. An email regex cannot prove an address exists; a date regex accepts `2026-02-31`. Validate with a parser or a server after matching.

## Stack

- TypeScript (strict), Vite, no runtime dependencies.
- Native `RegExp` + `String.prototype.replace` semantics, reimplemented for preview correctness and covered by tests.
- Vanilla DOM, hand-written CSS with custom properties for both themes.
- Vitest for unit tests.

## Development

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm test
npm run build      # typecheck + static build to dist/
npm run preview
```

Node 20+.

## Architecture

```
index.html                 Page shell and all panels
src/main.ts                State, events, rendering, local persistence
src/style.css              Layout, themes, highlight overlay, responsive rules
src/lib/regex.ts           Matching, groups, replacement, highlighting, explanations
src/lib/engine.ts          Worker lifecycle + 600 ms termination guard
src/worker/regex.worker.ts Off-thread matching entry point
src/lib/library.ts         Caveated pattern examples
src/lib/reference.ts       Syntax quick reference
src/lib/storage.ts         Defensive localStorage for draft, theme and saved patterns
tests/                     Matching, flags, groups, replacement, highlight, explanation
```

## Tests

`npm test` covers:

- **Matching** — global vs first-only, UTF-16 indexes, zero-length progress, result caps, empty patterns, invalid patterns and flags, and compilation of every library example against its sample.
- **Flags** — `g`, `i`, `m`, `s`, `u` (Unicode properties) and `y` (alone and with `g`), plus flag normalization and duplicate rejection.
- **Groups** — numbered ranges, nested numbering, named groups, unmatched vs empty groups, name parsing around lookarounds and escaped parentheses.
- **Replacement** — `$1`, `$<name>`, `$&`, `$$`, prefix/suffix, out-of-range references, zero-length insertion, replacement counts, and parity with native `String.prototype.replace`.

## Deployment

Static Vite build, hosted on **Vercel** (production), with `regex.naerdev.ch` attached through Cloudflare DNS as a DNS-only `CNAME` to `cname.vercel-dns.com`. HTTPS is issued by Vercel. The domain is not proxied, matching the other Vercel-hosted NAERdev subdomains.

## Licence

Personal project by [Nando Erni](https://naerdev.ch). No licence file is included; all rights reserved.
