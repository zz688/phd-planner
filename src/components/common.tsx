import { useState } from 'react';
import type { Task } from '../types';
import { progressOf, useStore } from '../store';
import { addDays, cx, dueDate, dueTime, PRIORITY_LABEL, relDue, ymd } from '../util';

/** Parse quick-add syntax: "写综述 @12-15 18:00 !1 #文献 L3" */
export function parseQuick(input: string, fallbackDue: string | null = null): Partial<Task> {
  let s = ' ' + input + ' ';
  const out: Partial<Task> = {};
  const year = new Date().getFullYear();
  const dm = s.match(/\s@(\d{4}-)?(\d{1,2})[-/.](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?(?=\s)/);
  if (dm) {
    const y = dm[1] ? dm[1].slice(0, 4) : String(year);
    let d = `${y}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}`;
    if (!dm[1] && d < ymd()) d = `${year + 1}${d.slice(4)}`;
    out.due = dm[4] ? `${d}T${dm[4].padStart(2, '0')}:${dm[5]}` : d;
    s = s.replace(dm[0], ' ');
  } else {
    const rel = s.match(/\s@(今天|明天|后天)(?=\s)/);
    if (rel) {
      const n = { 今天: 0, 明天: 1, 后天: 2 }[rel[1] as '今天'];
      const d = new Date();
      d.setDate(d.getDate() + n);
      out.due = ymd(d);
      s = s.replace(rel[0], ' ');
    } else if (fallbackDue) out.due = fallbackDue;
  }
  const pm = s.match(/\s!([0-3])(?=\s)/);
  if (pm) {
    out.priority = Number(pm[1]) as Task['priority'];
    s = s.replace(pm[0], ' ');
  }
  const lm = s.match(/\s[Ll]([1-5])(?=\s)/);
  if (lm) {
    out.level = Number(lm[1]) as Task['level'];
    s = s.replace(lm[0], ' ');
  }
  const tags = [...s.matchAll(/\s#([^\s#]+)/g)].map((m) => m[1]);
  if (tags.length) {
    out.tags = tags;
    s = s.replace(/\s#[^\s#]+/g, ' ');
  }
  out.title = s.trim().replace(/\s+/g, ' ');
  return out;
}

export function QuickAdd({
  placeholder = '添加任务，如：写综述第二节 @12-15 !1 #文献',
  defaults = {},
  fallbackDue = null,
  onAdded,
  autoFocus,
}: {
  placeholder?: string;
  defaults?: Partial<Task>;
  fallbackDue?: string | null;
  onAdded?: (id: string) => void;
  autoFocus?: boolean;
}) {
  const [v, setV] = useState('');
  const addTask = useStore((s) => s.addTask);
  const submit = () => {
    const p = parseQuick(v, fallbackDue);
    if (!p.title) return;
    const id = addTask({ ...defaults, ...p });
    setV('');
    onAdded?.(id);
  };
  return (
    <form
      className="quickadd"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <span className="quickadd-plus" aria-hidden>
        +
      </span>
      <input
        value={v}
        autoFocus={autoFocus}
        onChange={(e) => setV(e.target.value)}
        placeholder={placeholder}
        aria-label="添加任务"
      />
    </form>
  );
}

export function LevelChip({ level }: { level: number }) {
  const names = useStore((s) => s.settings.levelNames);
  return (
    <span className={`lvl lvl-${level}`} title={`层级 L${level}`}>
      {names[level - 1]}
    </span>
  );
}

export function DueTag({ due, done }: { due: string | null; done?: boolean }) {
  if (!due) return null;
  const today = ymd();
  const d = dueDate(due)!;
  const cls = done ? 'due-done' : d < today ? 'due-over' : d === today ? 'due-today' : d <= addDays(today, 3) ? 'due-soon' : '';
  return (
    <span className={cx('due', cls)} title={`DDL ${due.replace('T', ' ')}`}>
      {relDue(due)}
      {dueTime(due) && ` ${dueTime(due)}`}
    </span>
  );
}

export function TaskRow({
  task,
  draggable,
  showPath,
  compact,
}: {
  task: Task;
  draggable?: boolean;
  showPath?: boolean;
  compact?: boolean;
}) {
  const { toggleDone, select, selectedId, tasks } = useStore();
  const prog = progressOf(tasks, task.id);
  const parent = showPath && task.parentId ? tasks.find((t) => t.id === task.parentId) : null;
  const done = task.status === 'done';
  return (
    <div
      className={cx('trow', done && 'is-done', selectedId === task.id && 'is-sel', compact && 'compact')}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/task-id', task.id);
        e.dataTransfer.effectAllowed = 'copyMove';
      }}
      onClick={() => select(task.id)}
    >
      <button
        className={cx('check', done && 'on')}
        aria-label={done ? '标记为未完成' : '标记为完成'}
        onClick={(e) => {
          e.stopPropagation();
          toggleDone(task.id);
        }}
      />
      <div className="trow-main">
        <div className="trow-title">
          <span className={`pri pri-${task.priority}`} title={`优先级 ${PRIORITY_LABEL[task.priority]}`}>
            {PRIORITY_LABEL[task.priority]}
          </span>
          <span className="ttl">{task.title || '未命名任务'}</span>
        </div>
        {!compact && (
          <div className="trow-meta">
            <LevelChip level={task.level} />
            {parent && <span className="path">{parent.title}</span>}
            {prog && (
              <span className="prog">
                {prog.done}/{prog.total}
              </span>
            )}
            {task.estimate > 0 && (
              <span className="tomato" title="已完成/预估番茄">
                {task.pomodoros}/{task.estimate} 番茄
              </span>
            )}
            {task.agent?.suitable && <span className="ai">AI 可做</span>}
            {task.tags.map((t) => (
              <span key={t} className="tag">
                #{t}
              </span>
            ))}
          </div>
        )}
      </div>
      <DueTag due={task.due} done={done} />
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}
