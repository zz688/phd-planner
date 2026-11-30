import { useEffect } from 'react';
import { useStore, type View } from './store';
import { useAutoSync, runSync } from './sync';
import { usePomodoroEngine } from './pomodoro';
import { TodayView } from './views/TodayView';
import { CalendarView } from './views/CalendarView';
import { TasksView } from './views/TasksView';
import { ResearchView } from './views/ResearchView';
import { SettingsView } from './views/SettingsView';
import { TaskDetail } from './components/TaskDetail';
import { PomodoroMini } from './components/Pomodoro';
import { cx } from './util';

const NAV: { id: View; label: string; key: string }[] = [
  { id: 'today', label: '今天', key: '1' },
  { id: 'calendar', label: '日历', key: '2' },
  { id: 'tasks', label: '任务', key: '3' },
  { id: 'research', label: '课题规划', key: '4' },
  { id: 'settings', label: '设置', key: '5' },
];

const ICONS: Record<View, JSX.Element> = {
  today: <path d="M4 6h16M4 12h10M4 18h7" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  tasks: <path d="M5 6h3M10 6h9M8 12h3M13 12h6M8 18h3M13 18h6M6.5 6v12" />,
  research: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M15.5 15.5 20 20M11 8v6M8 11h6" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
    </>
  ),
};

export default function App() {
  const { view, setView, selectedId, sync, select } = useStore();
  useAutoSync();
  usePomodoroEngine();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if (e.key === 'Escape') select(null);
      const n = NAV.find((x) => x.key === e.key);
      if (n && !e.metaKey && !e.ctrlKey) setView(n.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={cx('app', selectedId && 'has-drawer')}>
      <nav className="rail" aria-label="主导航">
        <div className="brand" aria-label="研途">
          <span className="brand-mark">研</span>
          <span className="brand-name">研途</span>
        </div>
        {NAV.map((n) => (
          <button key={n.id} className={cx('nav', view === n.id && 'on')} onClick={() => setView(n.id)} aria-current={view === n.id ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden>
              {ICONS[n.id]}
            </svg>
            <span>{n.label}</span>
          </button>
        ))}
        <div className="rail-foot">
          <PomodoroMini />
          <button className={`syncdot s-${sync.status}`} onClick={() => runSync(true)} title={sync.message || '点击同步'}>
            <i />
            <span>{{ off: '未同步', idle: '待同步', syncing: '同步中', ok: '已同步', error: '同步失败' }[sync.status]}</span>
          </button>
        </div>
      </nav>

      <main className="main">
        {view === 'today' && <TodayView />}
        {view === 'calendar' && <CalendarView />}
        {view === 'tasks' && <TasksView />}
        {view === 'research' && <ResearchView />}
        {view === 'settings' && <SettingsView />}
      </main>

      {selectedId && <div className="scrim" onClick={() => select(null)} />}
      {selectedId && <TaskDetail key={selectedId} />}
    </div>
  );
}
