import type { DataFile, LocalSettings } from '../types';
import { fingerprint, mergeData, pruneTombstones } from './merge';

type Gh = LocalSettings['github'];

const b64encode = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64decode = (s: string) => {
  const bin = atob(s.replace(/\n/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

const api = (g: Gh) => `https://api.github.com/repos/${g.owner}/${g.repo}/contents/${encodeURI(g.path)}`;
const headers = (g: Gh) => ({
  Authorization: `Bearer ${g.token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
});

export async function pull(g: Gh): Promise<{ data: DataFile | null; sha: string | null }> {
  const res = await fetch(`${api(g)}?ref=${encodeURIComponent(g.branch)}&t=${Date.now()}`, {
    headers: headers(g),
    cache: 'no-store',
  });
  if (res.status === 404) return { data: null, sha: null };
  if (!res.ok) throw new Error(await describe(res));
  const j = await res.json();
  let text: string;
  if (j.content) text = b64decode(j.content);
  else {
    // files > 1MB: content omitted, fetch raw
    const raw = await fetch(`${api(g)}?ref=${encodeURIComponent(g.branch)}`, {
      headers: { ...headers(g), Accept: 'application/vnd.github.raw' },
      cache: 'no-store',
    });
    text = await raw.text();
  }
  return { data: JSON.parse(text), sha: j.sha };
}

async function push(g: Gh, data: DataFile, sha: string | null, device: string) {
  const body: any = {
    message: `sync from ${device} @ ${new Date().toLocaleString('zh-CN')}`,
    content: b64encode(JSON.stringify(data, null, 1)),
    branch: g.branch,
  };
  if (sha) body.sha = sha;
  const res = await fetch(api(g), { method: 'PUT', headers: headers(g), body: JSON.stringify(body) });
  if (res.status === 409 || res.status === 422) return { conflict: true as const };
  if (!res.ok) throw new Error(await describe(res));
  return { conflict: false as const };
}

async function describe(res: Response) {
  let msg = '';
  try {
    msg = (await res.json()).message;
  } catch {}
  if (res.status === 401) return 'GitHub Token 无效或已过期，请在设置中更新';
  if (res.status === 403) return `GitHub 拒绝访问（${msg}），请检查 Token 是否有该仓库的 Contents 读写权限`;
  if (res.status === 404) return '找不到仓库或分支，请检查 owner / repo / branch';
  return `GitHub 返回 ${res.status}：${msg}`;
}

/** Pull → merge → push, retrying on concurrent-write conflicts. Returns merged data. */
export async function syncWithGithub(g: Gh, local: DataFile, device: string): Promise<{ merged: DataFile; pushed: boolean }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: remote, sha } = await pull(g);
    const merged = mergeData(local, remote);
    merged.tasks = pruneTombstones(merged.tasks);
    merged.blocks = pruneTombstones(merged.blocks);
    merged.logs = pruneTombstones(merged.logs);
    if (remote && fingerprint(merged) === fingerprint(remote)) return { merged, pushed: false };
    const r = await push(g, merged, sha, device);
    if (!r.conflict) return { merged, pushed: true };
    local = merged;
  }
  throw new Error('同步冲突重试 3 次仍失败，请稍后再试');
}
