export function journalTagKey(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}
export function journalTags(values: string[]): {
  tags: string[];
  tagKeys: string[];
} {
  const set = new Map<string, string>();
  if (values.length > 20) throw new Error('Use at most 20 tags.');
  for (const value of values) {
    if (typeof value !== 'string') throw new Error('Tags must be text.');
    const display = value.trim(),
      key = journalTagKey(display);
    if (!display || [...display].length > 50 || !key)
      throw new Error('Tags require 1–50 characters.');
    if (!set.has(key)) set.set(key, display);
  }
  const entries = [...set].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return {
    tags: entries.map(([, label]) => label),
    tagKeys: entries.map(([key]) => key),
  };
}
export interface JournalSnapshot {
  id: string;
  ordinal: number;
  entryDate: string;
  title: string | null;
  body: string;
  tags: string[];
  createdAt: string;
}
export type JournalHistory = Omit<JournalSnapshot, 'body'>;
export interface JournalView {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  currentVersion: JournalSnapshot;
  processing: import('./memory').MemoryProcessing | null;
}
export interface JournalSummary extends Omit<
  JournalView,
  'currentVersion' | 'processing'
> {
  currentVersion: JournalHistory;
}
export interface JournalInput {
  body: string;
  title?: string | null;
  entryDate?: string;
  tags?: string[];
}
