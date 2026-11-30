import { useEffect, useState } from 'react';
import { useStore, type PomoState } from './store';
import { nowIso } from './util';

const durMs = (mode: PomoState['mode']) => {
  const s = useStore.getState().settings;
  return (mode === 'focus' ? s.focusMin : mode === 'short' ? s.shortBreakMin : s.longBreakMin) * 60000;
};

export const pomo = {
  start(taskId?: string | null) {
    const { pomo: p, setPomo } = useStore.getState();
    const remaining = p.running ? p.remainingMs : p.remainingMs || durMs(p.mode);
    setPomo({
      running: true,
      endsAt: Date.now() + remaining,
      taskId: taskId !== undefined ? taskId : p.taskId,
      startedAt: p.startedAt || nowIso(),
    });
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  },
  pause() {
    const { pomo: p, setPomo } = useStore.getState();
    if (!p.running || !p.endsAt) return;
    setPomo({ running: false, remainingMs: Math.max(0, p.endsAt - Date.now()), endsAt: null });
  },
  reset(mode?: PomoState['mode']) {
    const { pomo: p, setPomo } = useStore.getState();
    const m = mode || p.mode;
    setPomo({ running: false, endsAt: null, mode: m, remainingMs: durMs(m), startedAt: null });
  },
  bind(taskId: string | null) {
    useStore.getState().setPomo({ taskId });
  },
  /** finish current session (called by ticker or "skip") */
  finish(completed: boolean) {
    const st = useStore.getState();
    const p = st.pomo;
    let count = p.count;
    if (p.mode === 'focus' && completed) {
      const minutes = st.settings.focusMin;
      st.addLog({ taskId: p.taskId, startedAt: p.startedAt || nowIso(), minutes });
      if (p.taskId) {
        const t = st.tasks.find((x) => x.id === p.taskId);
        if (t) st.updateTask(t.id, { pomodoros: t.pomodoros + 1, status: t.status === 'todo' ? 'doing' : t.status });
      }
      count += 1;
      notify('专注完成', '休息一下吧。');
    } else if (p.mode !== 'focus' && completed) {
      notify('休息结束', '开始下一个番茄钟。');
    }
    const next: PomoState['mode'] =
      p.mode === 'focus' ? (count % st.settings.longEvery === 0 && count > 0 ? 'long' : 'short') : 'focus';
    st.setPomo({ mode: next, running: false, endsAt: null, remainingMs: durMs(next), count, startedAt: null });
  },
};

function notify(title: string, body: string) {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.15, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
  } catch {}
  if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body, icon: 'icon.svg' });
}

/** Mount once at app root: drives the timer. */
export function usePomodoroEngine() {
  useEffect(() => {
    const id = setInterval(() => {
      const p = useStore.getState().pomo;
      if (p.running && p.endsAt && Date.now() >= p.endsAt) pomo.finish(true);
    }, 500);
    return () => clearInterval(id);
  }, []);
}

/** Remaining ms, re-rendering every second while running. */
export function useRemaining() {
  const p = useStore((s) => s.pomo);
  const [, force] = useState(0);
  useEffect(() => {
    if (!p.running) return;
    const id = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [p.running]);
  return p.running && p.endsAt ? Math.max(0, p.endsAt - Date.now()) : p.remainingMs;
}

export const fmtMs = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
