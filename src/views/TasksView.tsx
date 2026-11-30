import { useMemo, useState } from 'react';
import { alive, ancestry, childrenOf, useStore } from '../store';
import { Empty, QuickAdd, TaskRow } from '../components/common';
import { cx, PRIORITY_LABEL } from '../util';
import type { Task } from '../types';

type StatusF = 'open' | 'all' | 'done';
type Sort = 'manual' | 'due' | 'priority';

export function TasksView() {
  const { tasks, settings } = useStore();
  const [status, setStatus] = useState<StatusF>('open');
  const [levels, setLevels] = useState<number[]>([]);
  const [pris, setPris] = useState<number[]>([]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('manual');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [aiOnly, setAiOnly] = useState(false);

  const live = alive(tasks);
  const flat = levels.length > 0 || pris.length > 0 || q.trim() !== '' || aiOnly;

  const passStatus = (t: Task) =>
    status === 'all' ? true : status === 'done' ? t.status === 'done' : t.status !== 'done' && t.status !== 'dropped';

  const sorter = (a: Task, b: Task) =>
    sort === 'due'
      ? (a.due || '9999').localeCompare(b.due || '9999') || a.priority - b.priority
      : sort === 'priority'
        ? a.priority - b.priority || (a.due || '9999').localeCompare(b.due || '9999')
        : a.order - b.order;

  const filtered = useMemo(() => {
    if (!flat) return [];
    const kw = q.trim().toLowerCase();
    return live
      .filter(passStatus)
      .filter((t) => !levels.length || levels.includes(t.level))
      .filter((t) => !pris.length || pris.includes(t.priority))
      .filter((t) => !aiOnly || t.agent?.suitable)
      .filter((t) => !kw || (t.title + ' ' + t.notes + ' ' + t.tags.join(' ')).toLowerCase().includes(kw))
      .sort(sorter);
  }, [tasks, flat, q, levels, pris, status, sort, aiOnly]);

  // in tree mode, a node is visible if it or any descendant passes the status filter
  const visible = useMemo(() => {
    const ok = new Set<string>();
    const byId = new Map(live.map((t) => [t.id, t]));
    for (const t of live)
      if (passStatus(t)) {
        let c: Task | undefined = t;
        let g = 0;
        while (c && !ok.has(c.id) && g++ < 50) {
          ok.add(c.id);
          c = c.parentId ? byId.get(c.parentId) : undefined;
        }
      }
    return ok;
  }, [tasks, status]);

  const toggle = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const roots = childrenOf(live, null).filter((t) => visible.has(t.id)).sort(sorter);
  // orphans (parent deleted) are shown at top level too
  const orphans = live.filter((t) => t.parentId && !live.some((p) => p.id === t.parentId) && visible.has(t.id));

  const Node = ({ t, depth }: { t: Task; depth: number }) => {
    const kids = childrenOf(live, t.id).filter((k) => visible.has(k.id)).sort(sorter);
    const isCol = collapsed.has(t.id);
    return (
      <div className="tnode" style={{ ['--d' as any]: depth }}>
        <div className="tnode-row">
          <button
            className={cx('caret', !kids.length && 'none', isCol && 'col')}
            onClick={() => kids.length && toggle(t.id)}
            aria-label={isCol ? '展开' : '折叠'}
            aria-expanded={!isCol}
            tabIndex={kids.length ? 0 : -1}
          >
            ▾
          </button>
          <TaskRow task={t} draggable />
        </div>
        {!isCol && kids.map((k) => <Node key={k.id} t={k} depth={depth + 1} />)}
      </div>
    );
  };

  const toggleIn = (arr: number[], v: number, set: (a: number[]) => void) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const total = live.filter((t) => t.status !== 'done' && t.status !== 'dropped').length;

  return (
    <div className="tasks">
      <header className="view-head">
        <h1>任务总览</h1>
        <p className="muted">共 {total} 个未完成任务。分层用缩进表示父子关系，左侧标签是层级，P0–P3 是优先级。</p>
      </header>

      <div className="filters">
        <input className="search" placeholder="搜索标题、备注、标签" value={q} onChange={(e) => setQ(e.target.value)} aria-label="搜索" />
        <div className="seg">
          {(['open', 'all', 'done'] as const).map((s) => (
            <button key={s} className={cx(status === s && 'on')} onClick={() => setStatus(s)}>
              {{ open: '未完成', all: '全部', done: '已完成' }[s]}
            </button>
          ))}
        </div>
        <div className="seg">
          {settings.levelNames.map((n, i) => (
            <button key={i} className={cx(levels.includes(i + 1) && 'on')} onClick={() => toggleIn(levels, i + 1, setLevels)}>
              {n}
            </button>
          ))}
        </div>
        <div className="seg">
          {PRIORITY_LABEL.map((p, i) => (
            <button key={i} className={cx(pris.includes(i) && 'on')} onClick={() => toggleIn(pris, i, setPris)}>
              {p}
            </button>
          ))}
        </div>
        <button className={cx('btn small', aiOnly && 'on')} onClick={() => setAiOnly(!aiOnly)}>
          AI 可做
        </button>
        <label className="sort">
          排序
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="manual">创建顺序</option>
            <option value="due">DDL</option>
            <option value="priority">优先级</option>
          </select>
        </label>
        {!flat && (
          <span className="treectl">
            <button className="linkish" onClick={() => setCollapsed(new Set())}>
              全部展开
            </button>
            <button className="linkish" onClick={() => setCollapsed(new Set(live.filter((t) => t.level <= 2).map((t) => t.id)))}>
              收起到阶段
            </button>
          </span>
        )}
      </div>

      <QuickAdd placeholder="添加顶层任务，如：博士课题 L1  或  投稿 ICML @01-28 !0" />

      <div className="tree">
        {flat ? (
          filtered.length ? (
            filtered.map((t) => (
              <div key={t.id} className="flatrow">
                <div className="flatpath muted small">{ancestry(live, t.parentId).map((a) => a.title).join(' › ')}</div>
                <TaskRow task={t} />
              </div>
            ))
          ) : (
            <Empty>没有符合筛选条件的任务。</Empty>
          )
        ) : roots.length + orphans.length ? (
          [...roots, ...orphans].map((t) => <Node key={t.id} t={t} depth={0} />)
        ) : (
          <Empty>还没有任务。在上面输入一个，或者去「课题规划」让 Agent 从选题帮你拆出一整棵任务树。</Empty>
        )}
      </div>
    </div>
  );
}
