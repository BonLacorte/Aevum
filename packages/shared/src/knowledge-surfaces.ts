import type { Page, RetrievalMode } from './chat';
export type SearchKind = 'MEMORY' | 'MESSAGE' | 'GOAL' | 'PROJECT';
export interface SearchResult {
  kind: SearchKind;
  id: string;
  title: string;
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
}
export interface TimelineEntry {
  key: string;
  id: string;
  kind: 'GOAL' | 'PROJECT';
  event: 'CREATED' | 'CURRENT_STATUS';
  title: string;
  currentStatus: string;
  occurredAt: string;
  href: string;
}
export interface TimelineResponse extends Page<TimelineEntry> {
  timezone: string;
}
