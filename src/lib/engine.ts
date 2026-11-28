import { findMatches, type MatchResult } from './regex';

/** A single native RegExp call cannot be interrupted; we terminate its worker. */
export const MATCH_TIMEOUT_MS = 600;

interface MatchRequest {
  id: number;
  pattern: string;
  flags: string;
  text: string;
}

interface MatchResponse {
  id: number;
  result: MatchResult;
}

function timedOutResult(pattern: string, flags: string): MatchResult {
  return {
    ok: false,
    error: `Stopped after ${MATCH_TIMEOUT_MS} ms. The pattern needs too much time on this text — usually catastrophic backtracking. Simplify nested quantifiers or shorten the test string.`,
    matches: [],
    flags,
    emptyPattern: pattern.length === 0,
    truncated: false,
    ms: MATCH_TIMEOUT_MS,
    timedOut: true,
  };
}

function cancelledResult(flags: string): MatchResult {
  return {
    ok: true,
    matches: [],
    flags,
    emptyPattern: false,
    truncated: false,
    ms: 0,
  };
}

/**
 * Owns exactly one matching worker. A slow pattern is stopped by terminating
 * the worker and creating a fresh one for the next run, so a hung regex can
 * never freeze the interface.
 */
export class MatchEngine {
  private worker: Worker | null = null;
  private sequence = 0;
  private pending: { id: number; timer: number; resolve: (result: MatchResult) => void } | null =
    null;
  private disposed = false;

  private createWorker(): Worker | null {
    try {
      const worker = new Worker(new URL('../worker/regex.worker.ts', import.meta.url), {
        type: 'module',
        name: 'regex-match',
      });

      worker.onmessage = (event: MessageEvent<MatchResponse>) => {
        const pending = this.pending;
        if (!pending || event.data.id !== pending.id) return;
        window.clearTimeout(pending.timer);
        this.pending = null;
        pending.resolve(event.data.result);
      };

      worker.onerror = () => {
        const pending = this.pending;
        this.pending = null;
        this.destroy();
        pending?.resolve({
          ok: false,
          error: 'The matching worker failed to start. Reload the page and try again.',
          matches: [],
          flags: '',
          emptyPattern: false,
          truncated: false,
          ms: 0,
        });
      };

      return worker;
    } catch {
      return null;
    }
  }

  private destroy(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  private settlePending(): void {
    if (!this.pending) return;
    window.clearTimeout(this.pending.timer);
    this.pending.resolve(cancelledResult(''));
    this.pending = null;
  }

  run(pattern: string, flags: string, text: string): Promise<MatchResult> {
    if (this.disposed) return Promise.resolve(timedOutResult(pattern, flags));

    this.settlePending();
    if (!this.worker) this.worker = this.createWorker();

    // Workers are universally available in supported browsers. Keeping a
    // synchronous fallback means the tool still works in exotic embeddings.
    if (!this.worker) return Promise.resolve(findMatches(pattern, flags, text));

    const worker = this.worker;
    const id = (this.sequence += 1);

    return new Promise<MatchResult>((resolve) => {
      const timer = window.setTimeout(() => {
        if (!this.pending || this.pending.id !== id) return;
        this.pending = null;
        this.destroy();
        resolve(timedOutResult(pattern, flags));
      }, MATCH_TIMEOUT_MS);

      this.pending = { id, timer, resolve };
      const request: MatchRequest = { id, pattern, flags, text };
      worker.postMessage(request);
    });
  }

  dispose(): void {
    this.disposed = true;
    this.settlePending();
    this.destroy();
  }
}
