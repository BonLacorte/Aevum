import { tokenCounter } from '../generation/context';
import { JOURNAL_INDEX_VERSION, type SearchEnvironment } from './config';
import { textHash } from './text';

// Bump when token counting changes, even if the provider embedding space does not.
export const JOURNAL_TOKEN_POLICY =
  'js-tiktoken-1.0.21-margin-1.2-utf8-fallback-v1';
export function journalSkipConfigHash(env: SearchEnvironment) {
  return textHash(
    JSON.stringify([
      env.model,
      env.dimensions,
      env.embeddingVersion,
      JOURNAL_INDEX_VERSION,
      env.documentTokens,
      JOURNAL_TOKEN_POLICY,
    ]),
  );
}
type Skip = {
  journalEntryId: string | null;
  contentHash: string;
  embeddingSkipReason: string | null;
  embeddingSkipContentHash: string | null;
  embeddingSkipConfigHash: string | null;
};
export function journalSkipValid(doc: Skip, env: SearchEnvironment) {
  return (
    !!doc.journalEntryId &&
    doc.embeddingSkipReason === 'INPUT_TOO_LARGE' &&
    doc.embeddingSkipContentHash === doc.contentHash &&
    doc.embeddingSkipConfigHash === journalSkipConfigHash(env)
  );
}
export function journalOversizeMarker(
  doc: { searchableText: string; contentHash: string },
  env: SearchEnvironment,
) {
  const oversized =
    tokenCounter(env.model)(doc.searchableText) > env.documentTokens;
  return {
    embeddingSkipReason: oversized ? 'INPUT_TOO_LARGE' : null,
    embeddingSkipContentHash: oversized ? doc.contentHash : null,
    embeddingSkipConfigHash: oversized ? journalSkipConfigHash(env) : null,
  };
}
