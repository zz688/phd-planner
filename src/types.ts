export type Level = 1 | 2 | 3 | 4 | 5;
export type Priority = 0 | 1 | 2 | 3;
export type Status = 'todo' | 'doing' | 'done' | 'dropped';

export interface AgentInfo {
  suitable: boolean;
  reason?: string;
  status: 'idle' | 'running' | 'done' | 'error';
  result?: string;
  runAt?: string;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  parentId: string | null;
  level: Level;
  priority: Priority;
  status: Status;
  /** DDL: 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm' */
  due: string | null;
  start: string | null;
  tags: string[];
  estimate: number;
  pomodoros: number;
  order: number;
  /** date string when manually pinned to "today" list */
  today: string | null;
  agent?: AgentInfo;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

export interface TimeBlock {
  id: string;
  taskId: string | null;
  title?: string;
  date: string;
  startMin: number;
  endMin: number;
  updatedAt: string;
  deleted?: boolean;
}

export interface PomodoroLog {
  id: string;
  taskId: string | null;
  startedAt: string;
  minutes: number;
  updatedAt: string;
  deleted?: boolean;
}

export interface SyncedSettings {
  levelNames: [string, string, string, string, string];
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  longEvery: number;
  dayStartHour: number;
  dayEndHour: number;
  updatedAt: string;
}

export interface LocalSettings {
  github: { owner: string; repo: string; branch: string; path: string; token: string; auto: boolean };
  llm: { provider: 'anthropic' | 'openai'; baseUrl: string; apiKey: string; model: string };
}

export interface DataFile {
  version: 1;
  tasks: Task[];
  blocks: TimeBlock[];
  logs: PomodoroLog[];
  settings: SyncedSettings;
}

export interface Entity {
  id: string;
  updatedAt: string;
  deleted?: boolean;
}
