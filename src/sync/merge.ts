import type { DataFile, Entity } from '../types';

/** Merge two entity lists by id; newer updatedAt wins (tombstones included). */
export function mergeEntities<T extends Entity>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  for (const e of remote) map.set(e.id, e);
  for (const e of local) {
    const r = map.get(e.id);
    if (!r || e.updatedAt >= r.updatedAt) map.set(e.id, e);
  }
  return [...map.values()];
}

export function mergeData(local: DataFile, remote: DataFile | null): DataFile {
  if (!remote) return local;
  return {
    version: 1,
    tasks: mergeEntities(local.tasks, remote.tasks ?? []),
    blocks: mergeEntities(local.blocks, remote.blocks ?? []),
    logs: mergeEntities(local.logs, remote.logs ?? []),
    settings:
      remote.settings && remote.settings.updatedAt > local.settings.updatedAt
        ? { ...local.settings, ...remote.settings }
        : local.settings,
  };
}

/** Drop tombstones older than `days` to keep the file small. */
export function pruneTombstones<T extends Entity>(list: T[], days = 60): T[] {
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  return list.filter((e) => !(e.deleted && e.updatedAt < cutoff));
}

/** Stable content fingerprint used to skip no-op pushes. */
export function fingerprint(d: DataFile): string {
  const sort = <T extends Entity>(l: T[]) => [...l].sort((a, b) => (a.id < b.id ? -1 : 1));
  return JSON.stringify({ ...d, tasks: sort(d.tasks), blocks: sort(d.blocks), logs: sort(d.logs) });
}
