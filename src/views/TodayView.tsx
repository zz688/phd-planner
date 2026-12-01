import { useEffect, useMemo, useRef, useState } from 'react';
import { alive, useStore } from '../store';
import { Empty, QuickAdd, TaskRow } from '../components/common';
import { PomodoroPanel } from '../components/Pomodoro';
import { addDays, cx, diffDays, dueDate, fmtDateCn, fmtMin, ymd } from '../util';
import type { TimeBlock } from '../types';

const HOUR_PX = 56;
const SNAP = 15;
const snap = (m: number) => Math.round(m / SNAP) * SNAP;

/** Current calendar day; re-renders when the day rolls over (checked each minute and on focus). */
function useToday() {
  const [today, setToday] = useState(ymd());
  useEffect(() => {
    const check = () => setToday(ymd());
    const id = setInterval(check, 60000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return today;
}

export function TodayView() {
  const today = useToday();
  const [date, setDate] = useState(today);
  // If the user was looking at "today" when the day rolled over, follow it to the new day.
  const prevToday = useRef(today);
  useEffect(() => {
    const prev = prevToday.current;
    if (prev !== today) {
      setDate((d) => (d === prev ? today : d));
      prevToday.current = today;
    }
  }, [today]);
  const { tasks } = useStore();
  const live = alive(tasks).filter((t) => t.status !== 'dropped');

  const groups = useMemo(() => {
    const open = live.filter((t) => t.status !== 'done');
    const overdue = date === today ? open.filter((t) => t.due && dueDate(t.due)! < date) : [];
    const dueToday = live.filter((t) => t.due && dueDate(t.due) === date);
    const pinned = open.filter((t) => t.today === date && !(t.due && dueDate(t.due)! <= date));
    const soon = open
      .filter((t) => t.due && dueDate(t.due)! > date && diffDays(dueDate(t.due)!, date) <= 7 && t.today !== date)
      .sort((a, b) => a.due!.localeCompare(b.due!));
    const doing = open.filter(
      (t) => t.status === 'doing' && ![...overdue, ...dueToday, ...pinned, ...soon].includes(t),
    );
    return { overdue, dueToday, pinned, soon, doing };
  }, [tasks, date]);

  const count = groups.overdue.length + groups.dueToday.length + groups.pinned.length;

  return (
    <div className="today">
      <header className="view-head">
        <div className="date-nav">
          <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="前一天">
            ‹
          </button>
          <h1 className={cx(date === today && 'hl')}>{fmtDateCn(date)}</h1>
          <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} aria-label="后一天">
            ›
          </button>
          {date !== today && (
            <button className="btn small" onClick={() => setDate(today)}>
              回到今天
            </button>
          )}
        </div>
        <p className="muted">{count ? `今天有 ${count} 件事要处理，把它们拖到时间轴上排进具体时段。` : '今天没有到期任务。从右侧或任务列表里挑几件加入今天吧。'}</p>
      </header>

      <div className="today-grid">
        <section className="col col-list">
          <QuickAdd placeholder="添加到今天，如：读两篇文献 !1" defaults={{ today: date }} />
          <Group title="已逾期" tone="red" list={groups.overdue} />
          <Group title={date === today ? '今天到期' : '当天到期'} tone="red" list={groups.dueToday} />
          <Group title="计划今天做" list={groups.pinned} />
          <Group title="7 天内到期" list={groups.soon} />
          <Group title="进行中" list={groups.doing} />
          {!count && !groups.soon.length && !groups.doing.length && <Empty>这里会出现今天到期、逾期和计划今天做的任务。</Empty>}
        </section>

        <section className="col col-timeline">
          <Timeline date={date} />
        </section>

        <section className="col col-side">
          <PomodoroPanel />
        </section>
      </div>
    </div>
  );
}

function Group({ title, list, tone }: { title: string; list: any[]; tone?: 'red' }) {
  if (!list.length) return null;
  return (
    <div className="group">
      <h2 className={cx('group-title', tone && `tone-${tone}`)}>
        {title} <span className="muted">{list.length}</span>
      </h2>
      {list.map((t) => (
        <TaskRow key={t.id} task={t} draggable showPath />
      ))}
    </div>
  );
}

function Timeline({ date }: { date: string }) {
  const { blocks, tasks, settings, addBlock, updateBlock, deleteBlock, select, addTask } = useStore();
  const startMin = settings.dayStartHour * 60;
  const endMin = settings.dayEndHour * 60;
  const pxPerMin = HOUR_PX / 60;
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; mode: 'move' | 'resize'; y0: number; s0: number; e0: number; s: number; e: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  const dayBlocks = blocks.filter((b) => !b.deleted && b.date === date).sort((a, b) => a.startMin - b.startMin);
  const taskOf = (b: TimeBlock) => (b.taskId ? tasks.find((t) => t.id === b.taskId && !t.deleted) : undefined);

  const minAtY = (clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.min(endMin - SNAP, Math.max(startMin, snap((clientY - r.top) / pxPerMin + startMin)));
  };

  useEffect(() => {
    if (!ref.current) return;
    const d = new Date();
    const m = d.getHours() * 60 + d.getMinutes();
    const target = Math.max(0, (Math.max(startMin, m - 90) - startMin) * pxPerMin);
    ref.current.parentElement?.scrollTo({ top: target });
  }, [date]);

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const dm = snap((e.clientY - drag.y0) / pxPerMin);
      if (drag.mode === 'move') {
        const len = drag.e0 - drag.s0;
        const s = Math.min(endMin - len, Math.max(startMin, drag.s0 + dm));
        setDrag({ ...drag, s, e: s + len });
      } else {
        setDrag({ ...drag, e: Math.min(endMin, Math.max(drag.s0 + SNAP, drag.e0 + dm)) });
      }
    };
    const up = () => {
      if (drag.s !== drag.s0 || drag.e !== drag.e0) updateBlock(drag.id, { startMin: drag.s, endMin: drag.e });
      else if (drag.mode === 'move') {
        const b = blocks.find((x) => x.id === drag.id);
        if (b?.taskId) select(b.taskId);
      }
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [drag]);

  const hours = [];
  for (let h = settings.dayStartHour; h < settings.dayEndHour; h++) hours.push(h);
  const nowD = new Date(now);
  const nowMin = nowD.getHours() * 60 + nowD.getMinutes();
  const showNow = date === ymd() && nowMin >= startMin && nowMin <= endMin;
  const planned = dayBlocks.reduce((a, b) => a + b.endMin - b.startMin, 0);

  return (
    <div className="timeline-wrap">
      <div className="timeline-head">
        <span>时间轴</span>
        <span className="muted">已排 {Math.floor(planned / 60)} 小时 {planned % 60} 分 · 双击空白处新建</span>
      </div>
      <div className="timeline-scroll">
        <div
          className="timeline"
          ref={ref}
          style={{ height: (endMin - startMin) * pxPerMin }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('text/task-id')) e.preventDefault();
          }}
          onDrop={(e) => {
            const id = e.dataTransfer.getData('text/task-id');
            if (!id) return;
            e.preventDefault();
            const t = tasks.find((x) => x.id === id);
            const s = minAtY(e.clientY);
            const left = t ? Math.max(1, t.estimate - t.pomodoros) : 2;
            const len = Math.min(180, Math.max(30, left * 30));
            addBlock({ taskId: id, date, startMin: s, endMin: Math.min(endMin, s + len) });
          }}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('.block')) return;
            const s = minAtY(e.clientY);
            const title = prompt(`${fmtMin(s)} 开始做什么？`);
            if (!title?.trim()) return;
            const id = addTask({ title: title.trim(), today: date, level: 5 });
            addBlock({ taskId: id, date, startMin: s, endMin: Math.min(endMin, s + 30) });
          }}
        >
          {hours.map((h) => (
            <div key={h} className="hour" style={{ top: (h * 60 - startMin) * pxPerMin, height: HOUR_PX }}>
              <span>{String(h).padStart(2, '0')}:00</span>
            </div>
          ))}
          {showNow && <div className="now-line" style={{ top: (nowMin - startMin) * pxPerMin }} />}
          {dayBlocks.map((b) => {
            const t = taskOf(b);
            const s = drag?.id === b.id ? drag.s : b.startMin;
            const en = drag?.id === b.id ? drag.e : b.endMin;
            const h = (en - s) * pxPerMin;
            return (
              <div
                key={b.id}
                className={cx('block', t?.status === 'done' && 'is-done', drag?.id === b.id && 'is-drag', t && `pri-b-${t.priority}`)}
                style={{ top: (s - startMin) * pxPerMin, height: h }}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  e.preventDefault();
                  const mode = (e.target as HTMLElement).classList.contains('resize') ? 'resize' : 'move';
                  setDrag({ id: b.id, mode, y0: e.clientY, s0: b.startMin, e0: b.endMin, s: b.startMin, e: b.endMin });
                }}
              >
                <div className="block-time">
                  {fmtMin(s)}–{fmtMin(en)}
                </div>
                <div className="block-title">{t?.title || b.title || '已删除的任务'}</div>
                <button className="block-x" aria-label="移除时间块" onClick={() => deleteBlock(b.id)}>
                  ×
                </button>
                <div className="resize" aria-hidden />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
