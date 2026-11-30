import type { Task } from '../types';
import { ancestry } from '../store';

const LEVEL_GUIDE = (names: string[]) => `层级定义（level 字段，1–5）：
1 = ${names[0]}：整个课题/研究方向，跨度数月到数年
2 = ${names[1]}：课题的大阶段，如选题论证、文献调研、方法设计、实验、写作投稿，跨度数周到数月
3 = ${names[2]}：可验收的阶段成果，如“完成综述初稿”“跑通基线”，跨度 1–4 周
4 = ${names[3]}：具体任务，半天到数天
5 = ${names[4]}：一两个番茄钟（25 分钟）内能完成的具体动作
优先级 priority：0 = 最紧急且关键，1 = 重要，2 = 普通，3 = 可延后。
estimate：预估番茄钟数量（每个 25 分钟），仅对 level 4–5 给出；更高层级给 0。
agentSuitable：该任务是否适合交给 AI agent 完成初稿（如检索关键词设计、文献摘要框架、写提纲、代码脚手架、数据整理脚本、润色），需要实际做实验、与导师沟通、做判断决策的为 false。agentReason 用一句话说明。`;

export const planSystem = (names: string[]) => `你是一位经验丰富的博士生导师兼科研项目管理顾问，帮助博士生从选题开始做可执行的研究计划。
${LEVEL_GUIDE(names)}

输出要求：只输出一个 JSON 对象，不要任何解释。格式：
{"title": "...", "level": 1, "priority": 1, "due": "YYYY-MM-DD", "notes": "...", "estimate": 0, "agentSuitable": false, "agentReason": "...", "children": [ ...同结构... ]}
规则：
- 根节点 level=1，逐层向下，子节点 level 必须大于父节点；不要求每条路径都到 5 级，近期（前 2–4 周）的部分要细化到 4–5 级，远期保持在 2–3 级即可。
- 所有 due 都必须落在给定的开始日期与目标日期之间，子任务 due 不晚于父任务。
- notes 简短写出验收标准或关键产出。
- 总节点数控制在 25–60 个。
- 用中文。`;

export const planUser = (p: { topic: string; background: string; start: string; end: string; hours: string }) =>
  `选题/研究方向：${p.topic}
背景与已有基础：${p.background || '（未提供）'}
开始日期：${p.start}
目标完成日期：${p.end}
每周可投入时间：${p.hours || '未说明'}
请生成研究计划任务树。`;

const serialize = (all: Task[], root: Task, depth = 0): any => ({
  id: root.id,
  title: root.title,
  notes: root.notes?.slice(0, 300) || undefined,
  due: root.due || undefined,
  level: root.level,
  children: all
    .filter((t) => !t.deleted && t.parentId === root.id)
    .map((c) => (depth < 6 ? serialize(all, c, depth + 1) : { id: c.id, title: c.title })),
});

export const gradeSystem = (names: string[]) => `你是科研项目管理顾问。用户给出一棵任务树（JSON），请为每个节点给出建议的层级、优先级、预估番茄数和 AI 适合度。
${LEVEL_GUIDE(names)}
输出只包含一个 JSON 数组，不要解释：
[{"id": "原 id", "level": 4, "priority": 2, "estimate": 3, "agentSuitable": true, "agentReason": "..."}]
必须覆盖输入中的每个节点，id 原样返回；子节点 level 应大于父节点。`;

export const gradeUser = (all: Task[], root: Task) => {
  const chain = ancestry(all, root.parentId).map((t) => t.title);
  return `${chain.length ? `上级任务链：${chain.join(' > ')}\n` : ''}任务树：\n${JSON.stringify(serialize(all, root), null, 1)}`;
};

export const execSystem = `你是一名协助博士研究生工作的科研助理 agent。用户会把一个具体任务交给你，请直接完成它，输出可以立即使用的 Markdown 成果。
要求：
- 先用一两句话说明你的产出是什么，然后给出成果正文。
- 如果涉及文献，只列出你确信存在的经典文献，并在末尾加上“> 文献信息需在 Google Scholar / Web of Science 核实”；更推荐给出检索式、关键词和筛选标准。
- 如果任务本身需要用户亲自完成（如做实验、和导师讨论），就给出准备清单、模板或提纲来最大程度帮用户节省时间。
- 末尾用“### 下一步”列出 2–4 条建议的后续行动（每条一行，以“- ”开头），这些可以被导入为子任务。
- 用中文。`;

export const execUser = (all: Task[], t: Task) => {
  const chain = ancestry(all, t.parentId).map((x) => `${x.title}${x.notes ? `（${x.notes.slice(0, 120)}）` : ''}`);
  return `${chain.length ? `课题上下文（从上到下）：\n${chain.map((c, i) => `${'  '.repeat(i)}- ${c}`).join('\n')}\n\n` : ''}要完成的任务：${t.title}
${t.notes ? `任务说明：${t.notes}\n` : ''}${t.due ? `截止：${t.due}\n` : ''}`;
};

/** Parse "### 下一步" bullet lines from an exec result. */
export const nextSteps = (md: string): string[] => {
  const m = md.split(/###\s*下一步/)[1];
  if (!m) return [];
  return m
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[-*]\s+/.test(l))
    .map((l) => l.replace(/^[-*]\s+/, '').replace(/\*\*/g, ''))
    .slice(0, 6);
};
