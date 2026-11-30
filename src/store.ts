import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { DataFile, LocalSettings, PomodoroLog, SyncedSettings, Task, TimeBlock } from './types';
import { nowIso, uid, ymd } from './util';

export type View = 'today' | 'calendar' | 'tasks' | 'research' | 'settings';

export interface PomoState {
  mode: 'focus' | 'short' | 'long';
  running: boolean;
  endsAt: number | null;
  remainingMs: number;
  taskId: string | null;
  count: number; // focus sessions finished in the current cycle
  startedAt: string | null;
}

export interface SyncState {
  status: 'idle' | 'syncing' | 'ok' | 'error' | 'off';
  message: string;
  lastAt: string | null;
}

interface Store {
  tasks: Task[];
  blocks: TimeBlock[];
  logs: PomodoroLog[];
  settings: SyncedSettings;
  local: LocalSettings;
  device: string;
  pomo: PomoState;
  // ui (not persisted)
  view: View;
  selectedId: string | null;
  sync: SyncState;
  rev: number; // bumps on every data mutation

  setView: (v: View) => void;
  select: (id: string | null) => void;
  addTask: (p: Partial<Task>) => string;
  updateTask: (id: string, patch: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  toggleDone: (id: string) => void;
  importTree: (nodes: PlanNode[], parentId: string | null) => number;
  addBlock: (b: Omit<TimeBlock, 'id' | 'updatedAt'>) => string;
  updateBlock: (id: string, patch: Partial<TimeBlock>) => void;
  deleteBlock: (id: string) => void;
  addLog: (l: Omit<PomodoroLog, 'id' | 'updatedAt'>) => void;
  setSettings: (p: Partial<SyncedSettings>) => void;
  setLocal: (p: Partial<LocalSettings>) => void;
  setPomo: (p: Partial<PomoState>) => void;
  setSync: (p: Partial<SyncState>) => void;
  getData: () => DataFile;
  replaceData: (d: DataFile) => void;
}

export interface PlanNode {
  title: string;
  notes?: string;
  level?: number;
  priority?: number;
  due?: string | null;
  estimate?: number;
  agentSuitable?: boolean;
  agentReason?: string;
  children?: PlanNode[];
  _keep?: boolean;
}

export const defaultSettings: SyncedSettings = {
  levelNames: ['方向', '阶段', '里程碑', '任务', '行动'],
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  longEvery: 4,
  dayStartHour: 7,
  dayEndHour: 24,
  updatedAt: '1970-01-01T00:00:00.000Z',
};

const clampLevel = (n: any) => Math.min(5, Math.max(1, Math.round(Number(n) || 4))) as Task['level'];
const clampPri = (n: any) => Math.min(3, Math.max(0, Math.round(Number(n ?? 2)))) as Task['priority'];

export const newTask = (p: Partial<Task>): Task => {
  const t = nowIso();
  return {
    id: uid(),
    title: '',
    notes: '',
    parentId: null,
    level: 4,
    priority: 2,
    status: 'todo',
    due: null,
    start: null,
    tags: [],
    estimate: 0,
    pomodoros: 0,
    order: Date.now(),
    today: null,
    createdAt: t,
    updatedAt: t,
    ...p,
  };
};

const descendants = (tasks: Task[], id: string): Set<string> => {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of tasks) if (t.parentId && out.has(t.parentId) && !out.has(t.id)) (out.add(t.id), (grew = true));
  }
  return out;
};

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      tasks: [],
      blocks: [],
      logs: [],
      settings: defaultSettings,
      local: {
        github: { owner: '', repo: '', branch: 'main', path: 'planner-data.json', token: '', auto: true },
        llm: { provider: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: '', model: 'claude-sonnet-4-5' },
      },
      device:
        ((typeof navigator !== 'undefined' && navigator.platform) || 'device') + '-' + Math.random().toString(36).slice(2, 6),
      pomo: { mode: 'focus', running: false, endsAt: null, remainingMs: 25 * 60000, taskId: null, count: 0, startedAt: null },
      view: 'today',
      selectedId: null,
      sync: { status: 'off', message: '', lastAt: null },
      rev: 0,

      setView: (view) => set({ view }),
      select: (selectedId) => set({ selectedId }),

      addTask: (p) => {
        const t = newTask(p);
        set((s) => ({ tasks: [...s.tasks, t], rev: s.rev + 1 }));
        return t.id;
      },
      updateTask: (id, patch) =>
        set((s) => ({
          tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: nowIso() } : t)),
          rev: s.rev + 1,
        })),
      deleteTask: (id) =>
        set((s) => {
          const ids = descendants(s.tasks, id);
          const t = nowIso();
          return {
            tasks: s.tasks.map((x) => (ids.has(x.id) ? { ...x, deleted: true, updatedAt: t } : x)),
            blocks: s.blocks.map((b) => (b.taskId && ids.has(b.taskId) ? { ...b, deleted: true, updatedAt: t } : b)),
            selectedId: s.selectedId && ids.has(s.selectedId) ? null : s.selectedId,
            rev: s.rev + 1,
          };
        }),
      toggleDone: (id) => {
        const t = get().tasks.find((x) => x.id === id);
        if (t) get().updateTask(id, { status: t.status === 'done' ? 'todo' : 'done' });
      },
      importTree: (nodes, parentId) => {
        const created: Task[] = [];
        const walk = (list: PlanNode[], pid: string | null) =>
          list.forEach((n, i) => {
            if (n._keep === false) return;
            const t = newTask({
              title: String(n.title || '未命名'),
              notes: n.notes || '',
              parentId: pid,
              level: clampLevel(n.level),
              priority: clampPri(n.priority),
              due: n.due && /^\d{4}-\d{2}-\d{2}/.test(n.due) ? n.due.slice(0, 16) : null,
              estimate: Math.max(0, Math.round(Number(n.estimate) || 0)),
              order: Date.now() + created.length + i,
              agent:
                n.agentSuitable !== undefined
                  ? { suitable: !!n.agentSuitable, reason: n.agentReason, status: 'idle' }
                  : undefined,
            });
            created.push(t);
            if (n.children?.length) walk(n.children, t.id);
          });
        walk(nodes, parentId);
        set((s) => ({ tasks: [...s.tasks, ...created], rev: s.rev + 1 }));
        return created.length;
      },

      addBlock: (b) => {
        const id = uid();
        set((s) => ({ blocks: [...s.blocks, { ...b, id, updatedAt: nowIso() }], rev: s.rev + 1 }));
        return id;
      },
      updateBlock: (id, patch) =>
        set((s) => ({
          blocks: s.blocks.map((b) => (b.id === id ? { ...b, ...patch, updatedAt: nowIso() } : b)),
          rev: s.rev + 1,
        })),
      deleteBlock: (id) => get().updateBlock(id, { deleted: true }),
      addLog: (l) => set((s) => ({ logs: [...s.logs, { ...l, id: uid(), updatedAt: nowIso() }], rev: s.rev + 1 })),

      setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p, updatedAt: nowIso() }, rev: s.rev + 1 })),
      setLocal: (p) => set((s) => ({ local: { ...s.local, ...p } })),
      setPomo: (p) => set((s) => ({ pomo: { ...s.pomo, ...p } })),
      setSync: (p) => set((s) => ({ sync: { ...s.sync, ...p } })),

      getData: () => {
        const s = get();
        return { version: 1, tasks: s.tasks, blocks: s.blocks, logs: s.logs, settings: s.settings };
      },
      replaceData: (d) =>
        set({
          tasks: d.tasks,
          blocks: d.blocks,
          logs: d.logs,
          settings: { ...defaultSettings, ...d.settings },
        }),
    }),
    {
      name: 'phd-planner-v1',
      partialize: (s) => ({
        tasks: s.tasks,
        blocks: s.blocks,
        logs: s.logs,
        settings: s.settings,
        local: s.local,
        device: s.device,
        pomo: s.pomo,
        sync: { ...s.sync, status: s.sync.status === 'syncing' ? 'idle' : s.sync.status },
      }),
    },
  ),
);

/* ---------- selectors / helpers ---------- */

export const alive = (tasks: Task[]) => tasks.filter((t) => !t.deleted);

export const childrenOf = (tasks: Task[], pid: string | null) =>
  tasks.filter((t) => !t.deleted && t.parentId === pid).sort((a, b) => a.order - b.order);

export const ancestry = (tasks: Task[], id: string | null): Task[] => {
  const out: Task[] = [];
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let cur = id ? byId.get(id) : undefined;
  let guard = 0;
  while (cur && guard++ < 50) {
    out.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return out;
};

export const progressOf = (tasks: Task[], id: string) => {
  const kids = alive(tasks).filter((t) => t.parentId === id && t.status !== 'dropped');
  if (!kids.length) return null;
  return { done: kids.filter((k) => k.status === 'done').length, total: kids.length };
};

export const todayStr = () => ymd();
