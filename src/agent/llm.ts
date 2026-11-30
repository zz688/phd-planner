import type { LocalSettings } from '../types';

type Llm = LocalSettings['llm'];

export async function chat(llm: Llm, system: string, user: string, maxTokens = 8000): Promise<string> {
  if (!llm.apiKey && !llm.baseUrl.includes('localhost')) throw new Error('还没有填写 LLM API Key，请到「设置」中配置');
  const base = llm.baseUrl.replace(/\/+$/, '');
  let res: Response;
  try {
    if (llm.provider === 'anthropic') {
      res = await fetch(`${base}/v1/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': llm.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: llm.model,
          max_tokens: maxTokens,
          system,
          messages: [{ role: 'user', content: user }],
        }),
      });
    } else {
      const url = /\/v\d+$/.test(base) ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${llm.apiKey}` },
        body: JSON.stringify({
          model: llm.model,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
      });
    }
  } catch (e: any) {
    throw new Error(`无法连接 ${base}（${e.message}）。如果该服务不允许浏览器直接跨域调用，请在设置中把 Base URL 改成你的代理地址`);
  }
  if (!res.ok) {
    let msg = await res.text();
    try {
      const j = JSON.parse(msg);
      msg = j.error?.message || j.message || msg;
    } catch {}
    throw new Error(`LLM 返回 ${res.status}：${msg.slice(0, 300)}`);
  }
  const j = await res.json();
  if (llm.provider === 'anthropic') return (j.content || []).map((c: any) => c.text || '').join('');
  return j.choices?.[0]?.message?.content ?? '';
}

/** Extract the first JSON value from a model reply (tolerates ```json fences and prose). */
export function extractJson<T = any>(text: string): T {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fence ? fence[1] : text;
  const start = body.search(/[\[{]/);
  if (start < 0) throw new Error('模型没有返回 JSON，请重试');
  const open = body[start];
  const close = open === '[' ? ']' : '}';
  let depth = 0;
  let inStr = false;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(body.slice(start, i + 1));
  }
  throw new Error('模型返回的 JSON 不完整（可能被截断），请缩小范围后重试');
}
