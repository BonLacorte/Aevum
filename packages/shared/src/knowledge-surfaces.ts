import type { Page, RetrievalMode } from './chat';
export type SearchKind = 'MEMORY' | 'MESSAGE' | 'GOAL' | 'PROJECT' | 'JOURNAL';
export interface SearchResult {
  kind: SearchKind;
  id: string;
  title: string | null;
  entryDate?: string;
  tags?: string[];
  snippet: string;
  status: string | null;
  role: 'USER' | 'ASSISTANT' | null;
  archived: boolean | null;
  createdAt: string;
  updatedAt: string | null;
  targetDate: string | null;
  href: string;
}
export interface SearchResponse extends Page<SearchResult> {
  retrieval: {
    status: 'COMPLETED' | 'DEGRADED';
    mode: Exclude<RetrievalMode, 'NONE'>;
  };
  notice: string | null;
}
export interface SurfaceItem {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
  targetDate: string | null;
  targetDateLabel: 'Today' | 'Upcoming' | 'Past target date' | null;
  goalId: string | null;
  goalTitle: string | null;
  href: string;
}
export interface TodayResponse {
  timezone: string;
  localDate: string;
  goals: SurfaceItem[];
  projects: SurfaceItem[];
  recentJournal: {
    id: string;
    title: string | null;
    entryDate: string;
    preview: string;
    href: string;
  }[];
}
type TimelineBase = {
  key: string;
  id: string;
  title: string | null;
  calendarDate: string;
  href: string;
};
export type TimelineEntry = TimelineBase &
  (
    | {
        kind: 'GOAL' | 'PROJECT';
        event: 'CREATED' | 'CURRENT_STATUS';
        precision: 'TIMESTAMP';
        occurredAt: string;
        entryDate: null;
        currentStatus: string;
        versionId: null;
      }
    | {
        kind: 'JOURNAL';
        event: 'ENTRY';
        precision: 'DATE';
        occurredAt: null;
        entryDate: string;
        currentStatus: null;
        versionId: string;
      }
  );
export interface TimelineResponse extends Page<TimelineEntry> {
  timezone: string;
}
