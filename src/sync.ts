import { useEffect, useRef } from 'react';
import { useStore } from './store';
import { syncWithGithub } from './sync/github';
import { nowIso } from './util';

let running = false;

export async function runSync(manual = false) {
  const s = useStore.getState();
  const g = s.local.github;
  if (!g.owner || !g.repo || !g.token) {
    s.setSync({ status: 'off', message: '未配置 GitHub 同步' });
    if (manual) s.setView('settings');
    return;
  }
  if (running) return;
  running = true;
  const revAtStart = s.rev;
  s.setSync({ status: 'syncing', message: '同步中…' });
  try {
    const { merged, pushed } = await syncWithGithub(g, s.getData(), s.device);
    // If the user edited while we were syncing, merge again next round instead of clobbering.
    if (useStore.getState().rev === revAtStart) useStore.getState().replaceData(merged);
    else setTimeout(() => runSync(), 1000);
    useStore.getState().setSync({ status: 'ok', message: pushed ? '已推送到 GitHub' : '已是最新', lastAt: nowIso() });
  } catch (e: any) {
    useStore.getState().setSync({ status: 'error', message: e.message || String(e) });
  } finally {
    running = false;
  }
}

/** Auto sync: on start, on window focus, and 5s after the last edit. */
export function useAutoSync() {
  const rev = useStore((s) => s.rev);
  const auto = useStore((s) => s.local.github.auto);
  const first = useRef(true);

  useEffect(() => {
    if (!auto) return;
    runSync();
    const onFocus = () => runSync();
    const onVis = () => document.visibilityState === 'visible' && runSync();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [auto]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!auto) return;
    const t = setTimeout(() => runSync(), 5000);
    return () => clearTimeout(t);
  }, [rev, auto]);
}
