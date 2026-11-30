import { useMemo, useState } from 'react';
import type { Task } from '../types';
import { alive, ancestry, childrenOf, useStore } from '../store';
import { chat, extractJson } from '../agent/llm';
import { execSystem, execUser, gradeSystem, gradeUser, nextSteps } from '../agent/prompts';
import { Markdown } from './Markdown';
import { QuickAdd, TaskRow } from './common';
import { pomo } from '../pomodoro';
import { dueDate, dueTime, PRIORITY_LABEL } from '../util';

interface Grade {
  id: string;
  level: number;
  priority: number;
  estimate: number;
  agentSuitable: boolean;
  agentReason?: string;
}

export function TaskDetail() {
  const { selectedId, tasks, select, updateTask, deleteTask, settings, local, importTree } = useStore();
  const task = tasks.find((t) => t.id === selectedId && !t.deleted);
  const [grades, setGrades] = useState<Grade[] | null>(null);
  const [busy, setBusy] = useState<'grade' | 'exec' | null>(null);
  const [err, setErr] = useState('');

  const parentOptions = useMemo(() => {
    if (!task) return [];
    // exclude self and descendants
    const banned = new Set([task.id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of tasks) if (t.parentId && banned.has(t.parentId) && !banned.has(t.id)) (banned.add(t.id), (grew = true));
    }
    return alive(tasks)
      .filter((t) => !banned.has(t.id) && t.level < 5)
      .map((t) => ({ id: t.id, label: ancestry(tasks, t.id).map((a) => a.title).join(' › ') }))
      .sort((a, b) => a.label.localeCompare(b.label, 'zh'));
  }, [tasks, task?.id]);

  if (!task) return null;
  const kids = childrenOf(tasks, task.id);
  const chain = ancestry(tasks, task.parentId);
  const up = (p: Partial<Task>) => updateTask(task.id, p);

  const runGrade = async () => {
    setBusy('grade');
    setErr('');
    setGrades(null);
    try {
      const txt = await chat(local.llm, gradeSystem(settings.levelNames), gradeUser(tasks, task), 6000);
      const arr = extractJson<Grade[]>(txt);
      setGrades(Array.isArray(arr) ? arr.filter((g) => tasks.some((t) => t.id === g.id)) : []);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  };
  const applyGrades = () => {
    grades?.forEach((g) => {
      const t = tasks.find((x) => x.id === g.id);
      if (!t) return;
      updateTask(g.id, {
        level: Math.min(5, Math.max(1, g.level)) as Task['level'],
        priority: Math.min(3, Math.max(0, g.priority)) as Task['priority'],
        estimate: Math.max(0, Math.round(g.estimate || 0)),
        agent: { ...(t.agent || { status: 'idle' }), suitable: !!g.agentSuitable, reason: g.agentReason },
      });
    });
    setGrades(null);
  };

  const runExec = async () => {
    setBusy('exec');
    setErr('');
    const id = task.id;
    updateTask(id, { agent: { ...(task.agent || { suitable: true }), status: 'running' } as any });
    try {
      const txt = await chat(local.llm, execSystem, execUser(tasks, task), 8000);
      const cur = useStore.getState().tasks.find((t) => t.id === id);
      updateTask(id, {
        agent: { suitable: cur?.agent?.suitable ?? true, reason: cur?.agent?.reason, status: 'done', result: txt, runAt: new Date().toISOString() },
      });
    } catch (e: any) {
      setErr(e.message);
      const cur = useStore.getState().tasks.find((t) => t.id === id);
      updateTask(id, { agent: { ...(cur?.agent || { suitable: true }), status: 'error' } as any });
    } finally {
      setBusy(null);
    }
  };

  const steps = task.agent?.result ? nextSteps(task.agent.result) : [];

  return (
    <aside className="drawer" aria-label="任务详情">
      <div className="drawer-head">
        <div className="crumbs">
          {chain.map((c) => (
            <button key={c.id} className="crumb" onClick={() => select(c.id)}>
              {c.title}
            </button>
          ))}
        </div>
        <button className="icon-btn" onClick={() => select(null)} aria-label="关闭">
          ×
        </button>
      </div>

      <textarea
        className="title-input"
        rows={1}
        value={task.title}
        placeholder="任务名称"
        onChange={(e) => up({ title: e.target.value.replace(/\n/g, '') })}
      />

      <div className="fields">
        <label>
          <span>状态</span>
          <select value={task.status} onChange={(e) => up({ status: e.target.value as Task['status'] })}>
            <option value="todo">待办</option>
            <option value="doing">进行中</option>
            <option value="done">已完成</option>
            <option value="dropped">已放弃</option>
          </select>
        </label>
        <label>
          <span>层级</span>
          <select value={task.level} onChange={(e) => up({ level: Number(e.target.value) as Task['level'] })}>
            {settings.levelNames.map((n, i) => (
              <option key={i} value={i + 1}>
                L{i + 1} {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>优先级</span>
          <select value={task.priority} onChange={(e) => up({ priority: Number(e.target.value) as Task['priority'] })}>
            {PRIORITY_LABEL.map((p, i) => (
              <option key={i} value={i}>
                {p} {['紧急关键', '重要', '普通', '可延后'][i]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>DDL</span>
          <div className="row">
            <input
              type="date"
              value={dueDate(task.due) || ''}
              onChange={(e) => up({ due: e.target.value ? e.target.value + (dueTime(task.due) ? 'T' + dueTime(task.due) : '') : null })}
            />
            <input
              type="time"
              value={dueTime(task.due)}
              disabled={!task.due}
              onChange={(e) => up({ due: dueDate(task.due)! + (e.target.value ? 'T' + e.target.value : '') })}
            />
          </div>
        </label>
        <label>
          <span>番茄</span>
          <div className="row">
            <input
              type="number"
              min={0}
              value={task.estimate}
              onChange={(e) => up({ estimate: Math.max(0, Number(e.target.value) || 0) })}
              aria-label="预估番茄数"
            />
            <span className="muted">已完成 {task.pomodoros}</span>
          </div>
        </label>
        <label>
          <span>上级任务</span>
          <select value={task.parentId || ''} onChange={(e) => up({ parentId: e.target.value || null })}>
            <option value="">（无，作为顶层）</option>
            {parentOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>标签</span>
          <input
            value={task.tags.join(' ')}
            placeholder="用空格分隔"
            onChange={(e) => up({ tags: e.target.value.split(/\s+/).filter(Boolean) })}
          />
        </label>
      </div>

      <textarea
        className="notes"
        value={task.notes}
        placeholder="备注、验收标准、链接…"
        onChange={(e) => up({ notes: e.target.value })}
      />

      <div className="btnrow">
        <button className="btn" onClick={() => up({ today: task.today === todayKey() ? null : todayKey() })}>
          {task.today === todayKey() ? '移出今天' : '加入今天'}
        </button>
        <button
          className="btn"
          onClick={() => {
            pomo.bind(task.id);
            pomo.start(task.id);
            useStore.getState().setView('today');
          }}
        >
          开始番茄钟
        </button>
        <button className="btn" onClick={() => scheduleNext(task)} title="在今天时间轴上找下一个空闲时段（手机上没法拖拽时用这个）">
          排进今天的空闲时段
        </button>
      </div>

      <section className="sec">
        <h3>
          子任务 <span className="muted">{kids.filter((k) => k.status === 'done').length}/{kids.length}</span>
        </h3>
        {kids.map((k) => (
          <TaskRow key={k.id} task={k} compact />
        ))}
        <QuickAdd
          placeholder="添加子任务"
          defaults={{ parentId: task.id, level: Math.min(5, task.level + 1) as Task['level'] }}
        />
      </section>

      <section className="sec agent">
        <h3>Agent</h3>
        {task.agent?.reason && (
          <p className="muted">
            {task.agent.suitable ? 'AI 可做' : '需要你亲自完成'}：{task.agent.reason}
          </p>
        )}
        <div className="btnrow">
          <button className="btn" disabled={!!busy} onClick={runGrade}>
            {busy === 'grade' ? '分级中…' : kids.length ? '自动分级（含子任务）' : '自动分级'}
          </button>
          <button className="btn btn-pen" disabled={!!busy} onClick={runExec}>
            {busy === 'exec' ? 'Agent 执行中…' : task.agent?.result ? '重新指派给 Agent' : '指派给 Agent'}
          </button>
        </div>
        {err && <p className="err">{err}</p>}
        {grades && (
          <div className="grades">
            <p className="muted">建议的调整（{grades.length} 项）：</p>
            <ul>
              {grades.map((g) => {
                const t = tasks.find((x) => x.id === g.id)!;
                return (
                  <li key={g.id}>
                    <strong>{t.title}</strong>：L{t.level}→L{g.level}，P{t.priority}→P{g.priority}，{g.estimate} 番茄
                    {g.agentSuitable ? '，AI 可做' : ''}
                  </li>
                );
              })}
            </ul>
            <div className="btnrow">
              <button className="btn btn-pen" onClick={applyGrades}>
                应用调整
              </button>
              <button className="btn" onClick={() => setGrades(null)}>
                放弃
              </button>
            </div>
          </div>
        )}
        {task.agent?.result && (
          <div className="agent-result">
            <div className="muted small">
              Agent 结果 · {task.agent.runAt ? new Date(task.agent.runAt).toLocaleString('zh-CN') : ''}
            </div>
            <Markdown text={task.agent.result} />
            <div className="btnrow">
              <button className="btn" onClick={() => navigator.clipboard.writeText(task.agent!.result!)}>
                复制
              </button>
              <button className="btn" onClick={() => up({ notes: (task.notes ? task.notes + '\n\n' : '') + task.agent!.result })}>
                追加到备注
              </button>
              {steps.length > 0 && (
                <button
                  className="btn"
                  onClick={() =>
                    importTree(
                      steps.map((s) => ({ title: s, level: Math.min(5, task.level + 1) })),
                      task.id,
                    )
                  }
                >
                  把「下一步」导入为 {steps.length} 个子任务
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <button
        className="btn btn-danger"
        onClick={() => {
          if (confirm(kids.length ? `删除该任务及其所有子任务？` : '删除该任务？')) deleteTask(task.id);
        }}
      >
        删除任务
      </button>
    </aside>
  );
}

function scheduleNext(task: Task) {
  const s = useStore.getState();
  const date = todayKey();
  const len = Math.min(180, Math.max(30, Math.max(1, task.estimate - task.pomodoros) * 30));
  const d = new Date();
  let t = Math.max(s.settings.dayStartHour * 60, Math.ceil((d.getHours() * 60 + d.getMinutes()) / 15) * 15);
  const end = s.settings.dayEndHour * 60;
  const busy = s.blocks.filter((b) => !b.deleted && b.date === date).sort((a, b) => a.startMin - b.startMin);
  for (const b of busy) {
    if (b.endMin <= t) continue;
    if (b.startMin >= t + len) break;
    t = b.endMin;
  }
  if (t + len > end) return alert('今天剩下的时间排不下了，试试缩短预估或改到明天。');
  s.addBlock({ taskId: task.id, date, startMin: t, endMin: t + len });
  alert(`已排到今天 ${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}，可在「今天」的时间轴里拖动调整。`);
}

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
