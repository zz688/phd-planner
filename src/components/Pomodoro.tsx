import { alive, useStore } from '../store';
import { fmtMs, pomo, useRemaining } from '../pomodoro';
import { cx, ymd } from '../util';

const MODE_LABEL = { focus: '专注', short: '短休息', long: '长休息' };

export function PomodoroPanel() {
  const { pomo: p, tasks, settings, logs } = useStore();
  const remaining = useRemaining();
  const total =
    (p.mode === 'focus' ? settings.focusMin : p.mode === 'short' ? settings.shortBreakMin : settings.longBreakMin) * 60000;
  const frac = Math.min(1, Math.max(0, 1 - remaining / total));
  const bound = tasks.find((t) => t.id === p.taskId && !t.deleted);
  const today = ymd();
  const todayLogs = logs.filter((l) => !l.deleted && ymd(new Date(l.startedAt)) === today);
  const minutes = todayLogs.reduce((a, l) => a + l.minutes, 0);
  const candidates = alive(tasks)
    .filter((t) => t.status !== 'done' && t.status !== 'dropped' && t.level >= 3)
    .sort((a, b) => (a.due || '9') .localeCompare(b.due || '9'))
    .slice(0, 60);

  const R = 70;
  const C = 2 * Math.PI * R;

  return (
    <div className={cx('pomo', `pomo-${p.mode}`)}>
      <div className="pomo-modes" role="tablist">
        {(['focus', 'short', 'long'] as const).map((m) => (
          <button key={m} role="tab" aria-selected={p.mode === m} className={cx(p.mode === m && 'on')} onClick={() => pomo.reset(m)}>
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
      <div className="pomo-dial">
        <svg viewBox="0 0 160 160" aria-hidden>
          <circle cx="80" cy="80" r={R} className="dial-bg" />
          <circle
            cx="80"
            cy="80"
            r={R}
            className="dial-fg"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - frac)}
            transform="rotate(-90 80 80)"
          />
        </svg>
        <div className="pomo-time" aria-live="polite">
          {fmtMs(remaining)}
        </div>
      </div>
      <select className="pomo-task" value={p.taskId || ''} onChange={(e) => pomo.bind(e.target.value || null)} aria-label="番茄钟绑定的任务">
        <option value="">不绑定任务</option>
        {bound && !candidates.includes(bound) && <option value={bound.id}>{bound.title}</option>}
        {candidates.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title}
          </option>
        ))}
      </select>
      <div className="btnrow center">
        {p.running ? (
          <button className="btn btn-pen" onClick={() => pomo.pause()}>
            暂停
          </button>
        ) : (
          <button className="btn btn-pen" onClick={() => pomo.start()}>
            {remaining < total ? '继续' : '开始'}
          </button>
        )}
        <button className="btn" onClick={() => pomo.reset()}>
          重置
        </button>
        <button className="btn" onClick={() => pomo.finish(p.mode !== 'focus')} title="跳过当前阶段">
          跳过
        </button>
      </div>
      <div className="pomo-stats">
        <div className="tomatoes" aria-label={`本轮已完成 ${p.count % settings.longEvery} 个`}>
          {Array.from({ length: settings.longEvery }).map((_, i) => (
            <i key={i} className={cx(i < p.count % settings.longEvery && 'on')} />
          ))}
        </div>
        <span>
          今天专注 {todayLogs.length} 个番茄，共 {Math.floor(minutes / 60)} 小时 {minutes % 60} 分
        </span>
      </div>
    </div>
  );
}

export function PomodoroMini() {
  const p = useStore((s) => s.pomo);
  const remaining = useRemaining();
  if (!p.running) return null;
  return (
    <button className="pomo-mini" onClick={() => useStore.getState().setView('today')} title="番茄钟进行中">
      <span className={`dot dot-${p.mode}`} />
      {fmtMs(remaining)}
    </button>
  );
}
