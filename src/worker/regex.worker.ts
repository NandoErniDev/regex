import { findMatches, type MatchResult } from '../lib/regex';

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

const context = self as unknown as {
  onmessage: ((event: MessageEvent<MatchRequest>) => void) | null;
  postMessage: (message: MatchResponse) => void;
};

context.onmessage = (event) => {
  const { id, pattern, flags, text } = event.data;
  context.postMessage({ id, result: findMatches(pattern, flags, text) });
};
