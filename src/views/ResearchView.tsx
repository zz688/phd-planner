import { useState } from 'react';
import { alive, useStore, type PlanNode } from '../store';
import { chat, extractJson } from '../agent/llm';
import { planSystem, planUser } from '../agent/prompts';
import { addDays, cx, diffDays, ymd } from '../util';

/** Offline template so the planner is usable without an API key. */
function template(topic: string, start: string, end: string): PlanNode {
  const span = Math.max(30, diffDays(end, start));
  const at = (f: number) => addDays(start, Math.round(span * f));
  const n = (title: string, level: number, due: string, notes = '', children: PlanNode[] = [], extra: Partial<PlanNode> = {}): PlanNode => ({
    title, level, due, notes, children, priority: 2, ...extra,
  });
  return n(topic || '博士课题', 1, end, '最终产出：可投稿论文 / 学位论文章节', [
    n('选题论证', 2, at(0.1), '确定研究问题、意义与可行性', [
      n('明确研究问题与创新点', 3, at(0.06), '一页纸 research statement', [
        n('列出 3 个候选研究问题', 4, at(0.02), '', [], { estimate: 4, priority: 1 }),
        n('为每个问题写一段动机与预期贡献', 4, at(0.04), '', [], { estimate: 4, agentSuitable: true, agentReason: '可先由 AI 起草，你再修改' }),
        n('与导师讨论并选定方向', 4, at(0.06), '', [], { estimate: 2, priority: 0, agentSuitable: false, agentReason: '需要你和导师沟通决策' }),
      ]),
      n('可行性评估', 3, at(0.1), '数据、算力、时间是否够', [
        n('盘点可用数据集与工具', 4, at(0.08), '', [], { estimate: 3, agentSuitable: true, agentReason: 'AI 可整理候选清单' }),
      ]),
    ], { priority: 0 }),
    n('文献调研', 2, at(0.3), '形成相关工作地图与研究空白', [
      n('构建检索式并完成初筛', 3, at(0.16), '', [
        n('设计中英文检索关键词与检索式', 5, at(0.12), '', [], { estimate: 1, agentSuitable: true, agentReason: 'AI 擅长扩展关键词' }),
        n('Scholar / WoS 检索并导入 Zotero', 4, at(0.14), '', [], { estimate: 3 }),
        n('标题摘要初筛，保留 30–50 篇', 4, at(0.16), '', [], { estimate: 4 }),
      ]),
      n('精读与笔记', 3, at(0.25), '每篇一页结构化笔记', [], {}),
      n('完成文献综述初稿', 3, at(0.3), '', [], { priority: 1 }),
    ]),
    n('方法设计', 2, at(0.45), '', [n('确定技术路线', 3, at(0.38)), n('完成小规模验证实验', 3, at(0.45))]),
    n('实验与分析', 2, at(0.72), '', [n('主实验', 3, at(0.6)), n('消融与对比实验', 3, at(0.68)), n('结果分析与可视化', 3, at(0.72))]),
    n('写作与投稿', 2, at(1), '', [n('论文初稿', 3, at(0.85)), n('导师修改与润色', 3, at(0.93)), n('投稿', 3, at(1), '', [], { priority: 0 })]),
  ]);
}

export function ResearchView() {
  const { local, settings, importTree, tasks, setView } = useStore();
  const today = ymd();
  const [f, setF] = useState({ topic: '', background: '', start: today, end: addDays(today, 180), hours: '每周 25 小时' });
  const [plan, setPlan] = useState<PlanNode | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [parent, setParent] = useState('');
  const [done, setDone] = useState('');

  const gen = async () => {
    if (!f.topic.trim()) return setErr('先写下你的选题或研究方向。');
    setBusy(true);
    setErr('');
    setDone('');
    try {
      const txt = await chat(local.llm, planSystem(settings.levelNames), planUser(f), 12000);
      setPlan(extractJson<PlanNode>(txt));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const doImport = () => {
    if (!plan) return;
    const n = importTree([plan], parent || null);
    setDone(`已导入 ${n} 个任务。`);
    setPlan(null);
  };

  const parents = alive(tasks).filter((t) => t.level <= 2);

  return (
    <div className="research">
      <header className="view-head">
        <h1>课题规划</h1>
        <p className="muted">从选题出发，让 Agent 按「{settings.levelNames.join(' → ')}」拆出一棵带 DDL 的任务树。导入前可以逐项删改。</p>
      </header>

      <div className="research-grid">
        <form
          className="rform"
          onSubmit={(e) => {
            e.preventDefault();
            gen();
          }}
        >
          <label>
            <span>选题 / 研究方向</span>
            <input value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} placeholder="例如：基于扩散模型的蛋白质结构生成" />
          </label>
          <label>
            <span>背景与已有基础</span>
            <textarea
              rows={4}
              value={f.background}
              onChange={(e) => setF({ ...f, background: e.target.value })}
              placeholder="学科、已读过的文献、已有数据和代码、导师的要求、目标期刊或会议…"
            />
          </label>
          <div className="row">
            <label>
              <span>开始</span>
              <input type="date" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} />
            </label>
            <label>
              <span>目标完成</span>
              <input type="date" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} />
            </label>
          </div>
          <label>
            <span>可投入时间</span>
            <input value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} />
          </label>
          <div className="btnrow">
            <button className="btn btn-pen" disabled={busy}>
              {busy ? 'Agent 正在规划（约 30–60 秒）…' : '生成课题计划'}
            </button>
            <button type="button" className="btn" onClick={() => (setPlan(template(f.topic, f.start, f.end)), setErr(''))}>
              用通用模板
            </button>
          </div>
          {!local.llm.apiKey && (
            <p className="muted small">
              还没配置 LLM。<button type="button" className="linkish" onClick={() => setView('settings')}>去设置</button>，或先用通用模板。
            </p>
          )}
          {err && <p className="err">{err}</p>}
          {done && <p className="ok">{done} <button type="button" className="linkish" onClick={() => setView('tasks')}>去任务总览查看</button></p>}
        </form>

        <div className="preview">
          {plan ? (
            <>
              <div className="preview-head">
                <h2>预览</h2>
                <label className="small">
                  导入到
                  <select value={parent} onChange={(e) => setParent(e.target.value)}>
                    <option value="">顶层</option>
                    {parents.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn btn-pen" onClick={doImport}>
                  导入 {countKeep(plan)} 个任务
                </button>
              </div>
              <PlanTree node={plan} onChange={() => setPlan({ ...plan })} />
            </>
          ) : (
            <div className="empty">生成的计划会显示在这里。取消勾选不需要的节点，点标题可以直接改。</div>
          )}
        </div>
      </div>
    </div>
  );
}

const countKeep = (n: PlanNode): number => (n._keep === false ? 0 : 1 + (n.children || []).reduce((a, c) => a + countKeep(c), 0));

function PlanTree({ node, onChange, depth = 0 }: { node: PlanNode; onChange: () => void; depth?: number }) {
  const names = useStore((s) => s.settings.levelNames);
  const off = node._keep === false;
  return (
    <div className={cx('pnode', off && 'off')} style={{ ['--d' as any]: depth }}>
      <div className="pnode-row">
        <input
          type="checkbox"
          checked={!off}
          onChange={(e) => {
            node._keep = e.target.checked;
            onChange();
          }}
          aria-label="保留该节点"
        />
        <span className={`lvl lvl-${node.level || 4}`}>{names[(node.level || 4) - 1]}</span>
        <input
          className="pnode-title"
          value={node.title}
          onChange={(e) => {
            node.title = e.target.value;
            onChange();
          }}
        />
        <input
          type="date"
          className="pnode-due"
          value={(node.due || '').slice(0, 10)}
          onChange={(e) => {
            node.due = e.target.value || null;
            onChange();
          }}
          aria-label="DDL"
        />
        {node.agentSuitable && <span className="ai" title={node.agentReason}>AI 可做</span>}
      </div>
      {node.notes && !off && <div className="pnode-notes muted small">{node.notes}</div>}
      {!off && node.children?.map((c, i) => <PlanTree key={i} node={c} onChange={onChange} depth={depth + 1} />)}
    </div>
  );
}
