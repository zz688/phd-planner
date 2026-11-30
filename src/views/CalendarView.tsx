import { useMemo, useState } from 'react';
import { alive, useStore } from '../store';
import { DueTag, Empty, QuickAdd, TaskRow } from '../components/common';
import { addDays, cx, dueDate, dueTime, fmtDateCn, fmtMin, parseYmd, WEEK, ymd } from '../util';
import type { Task } from '../types';

export function CalendarView() {
  const today = ymd();
  const [mode, setMode] = useState<'month' | 'week'>('month');
  const [cursor, setCursor] = useState(today);
  const [day, setDay] = useState(today);
  const { tasks, blocks, updateTask } = useStore();

  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of alive(tasks)) {
      if (!t.due || t.status === 'dropped') continue;
      const d = dueDate(t.due)!;
      if (!m.has(d)) m.set(d, []);
      m.get(d)!.push(t);
    }
    for (const l of m.values()) l.sort((a, b) => a.priority - b.priority || (a.due! < b.due! ? -1 : 1));
    return m;
  }, [tasks]);
  const blocksByDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of blocks) if (!b.deleted) m.set(b.date, (m.get(b.date) || 0) + 1);
    return m;
  }, [blocks]);

  const cur = parseYmd(cursor);
  let days: string[] = [];
  if (mode === 'month') {
    const first = new Date(cur.getFullYear(), cur.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7; // Monday first
    const start = addDays(ymd(first), -offset);
    days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  } else {
    const offset = (cur.getDay() + 6) % 7;
    const start = addDays(cursor, -offset);
    days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }
  const move = (n: number) => {
    if (mode === 'month') setCursor(ymd(new Date(cur.getFullYear(), cur.getMonth() + n, 1)));
    else setCursor(addDays(cursor, 7 * n));
  };

  const onDrop = (e: React.DragEvent, d: string) => {
    const id = e.dataTransfer.getData('text/task-id');
    if (!id) return;
    e.preventDefault();
    const t = tasks.find((x) => x.id === id);
    if (t) updateTask(id, { due: d + (dueTime(t.due) ? 'T' + dueTime(t.due) : '') });
    setDay(d);
  };

  const title =
    mode === 'month'
      ? `${cur.getFullYear()} 年 ${cur.getMonth() + 1} 月`
      : `${days[0].slice(5).replace('-', '/')} – ${days[6].slice(5).replace('-', '/')}`;
  const weekHead = ['一', '二', '三', '四', '五', '六', '日'];
  const monthDdl = days.filter((d) => parseYmd(d).getMonth() === cur.getMonth()).reduce((a, d) => a + (byDay.get(d)?.filter((t) => t.status !== 'done').length || 0), 0);

  return (
    <div className="calendar">
      <header className="view-head">
        <div className="date-nav">
          <button className="icon-btn" onClick={() => move(-1)} aria-label="上一页">
            ‹
          </button>
          <h1>{title}</h1>
          <button className="icon-btn" onClick={() => move(1)} aria-label="下一页">
            ›
          </button>
          <button className="btn small" onClick={() => (setCursor(today), setDay(today))}>
            今天
          </button>
          <div className="seg" role="tablist">
            <button role="tab" aria-selected={mode === 'month'} className={cx(mode === 'month' && 'on')} onClick={() => setMode('month')}>
              月
            </button>
            <button role="tab" aria-selected={mode === 'week'} className={cx(mode === 'week' && 'on')} onClick={() => setMode('week')}>
              周
            </button>
          </div>
        </div>
        <p className="muted">
          {mode === 'month' ? `本月还有 ${monthDdl} 个未完成的 DDL。` : ''}红圈表示当天有未完成的 DDL。点击日期查看并直接添加任务，把任务拖到另一天可以改 DDL。
        </p>
      </header>

      <div className="cal-layout">
        <div className={cx('cal-grid', mode)}>
          {weekHead.map((w) => (
            <div key={w} className="cal-wh">
              周{w}
            </div>
          ))}
          {days.map((d) => {
            const list = byDay.get(d) || [];
            const open = list.filter((t) => t.status !== 'done');
            const out = mode === 'month' && parseYmd(d).getMonth() !== cur.getMonth();
            const limit = mode === 'month' ? 3 : 12;
            const nb = blocksByDay.get(d) || 0;
            return (
              <div
                key={d}
                className={cx('cal-cell', out && 'out', d === today && 'is-today', d === day && 'is-sel', d < today && 'past')}
                onClick={() => setDay(d)}
                onDragOver={(e) => e.dataTransfer.types.includes('text/task-id') && e.preventDefault()}
                onDrop={(e) => onDrop(e, d)}
              >
                <div className="cal-num">
                  <span className={cx('num', open.length > 0 && 'ringed')}>{parseYmd(d).getDate()}</span>
                  {nb > 0 && <span className="nb" title={`已排 ${nb} 个时间块`}>{nb} 段</span>}
                </div>
                {list.slice(0, limit).map((t) => (
                  <div
                    key={t.id}
                    className={cx('chip', `pri-c-${t.priority}`, t.status === 'done' && 'is-done')}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/task-id', t.id)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDay(d);
                      useStore.getState().select(t.id);
                    }}
                    title={t.title}
                  >
                    {dueTime(t.due) && <b>{dueTime(t.due)} </b>}
                    {t.title}
                  </div>
                ))}
                {list.length > limit && <div className="more">还有 {list.length - limit} 项</div>}
              </div>
            );
          })}
        </div>

        <DayPanel day={day} list={byDay.get(day) || []} />
      </div>
    </div>
  );
}

function DayPanel({ day, list }: { day: string; list: Task[] }) {
  const { blocks, tasks, setView } = useStore();
  const dayBlocks = blocks.filter((b) => !b.deleted && b.date === day).sort((a, b) => a.startMin - b.startMin);
  return (
    <aside className="day-panel">
      <h2>{fmtDateCn(day)}</h2>
      <QuickAdd key={day} placeholder="在这天添加 DDL，如：提交中期报告 18:00 前" fallbackDue={day} />
      <p className="muted small">这里添加的任务 DDL 会设为当天，并同步出现在任务总览中。</p>
      <h3>DDL</h3>
      {list.length ? list.map((t) => <TaskRow key={t.id} task={t} showPath draggable />) : <Empty>这天没有 DDL。</Empty>}
      <h3>时间安排</h3>
      {dayBlocks.length ? (
        <ul className="blocklist">
          {dayBlocks.map((b) => {
            const t = tasks.find((x) => x.id === b.taskId);
            return (
              <li key={b.id}>
                <span className="muted">
                  {fmtMin(b.startMin)}–{fmtMin(b.endMin)}
                </span>{' '}
                {t?.title || b.title}
                {t && <DueTag due={t.due} done={t.status === 'done'} />}
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty>还没有排时间。</Empty>
      )}
      {day === ymd() && (
        <button className="btn" onClick={() => setView('today')}>
          去今天的时间轴安排
        </button>
      )}
    </aside>
  );
}

export { WEEK };
