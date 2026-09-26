import type { MemoryView } from './memory';
export type GoalStatus = 'ACTIVE' | 'COMPLETED' | 'ABANDONED';
export type ProjectStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';
export interface GoalView {
  id: string;
  title: string;
  description: string;
  status: GoalStatus;
  targetDate: string | null;
  statusChangedAt: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  projectCount?: number;
  memoryCount?: number;
}
export interface ProjectView {
  id: string;
  goalId: string;
  title: string;
  description: string;
  status: ProjectStatus;
  statusChangedAt: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  memoryCount?: number;
  goal?: { id: string; title: string; status: GoalStatus };
}
export interface RelatedMemory {
  memory: MemoryView;
  linkedAt: string;
}
