import { describe, expect, it } from 'vitest';
import { mergeData, mergeEntities, fingerprint } from '../src/sync/merge';
import { extractJson } from '../src/agent/llm';
import { nextSteps } from '../src/agent/prompts';
import type { DataFile } from '../src/types';

const s = { levelNames: ['a', 'b', 'c', 'd', 'e'] as any, focusMin: 25, shortBreakMin: 5, longBreakMin: 15, longEvery: 4, dayStartHour: 7, dayEndHour: 24, updatedAt: '2026-01-01' };
const df = (tasks: any[], settings = s): DataFile => ({ version: 1, tasks, blocks: [], logs: [], settings });

describe('merge', () => {
  it('keeps newer version per id and unions the rest', () => {
    const local = [{ id: 'a', updatedAt: '2026-11-02', title: 'L' }, { id: 'b', updatedAt: '2026-11-01' }];
    const remote = [{ id: 'a', updatedAt: '2026-11-03', title: 'R' }, { id: 'c', updatedAt: '2026-11-01' }];
    const m = mergeEntities(local as any, remote as any);
    expect(m.find((x: any) => x.id === 'a').title).toBe('R');
    expect(m.map((x) => x.id).sort()).toEqual(['a', 'b', 'c']);
  });
  it('propagates tombstones when newer', () => {
    const m = mergeEntities([{ id: 'a', updatedAt: '2026-11-05', deleted: true }], [{ id: 'a', updatedAt: '2026-11-04' }]);
    expect(m[0].deleted).toBe(true);
  });
  it('null remote returns local; settings newer wins', () => {
    const l = df([]);
    expect(mergeData(l, null)).toBe(l);
    const r = df([], { ...s, focusMin: 50, updatedAt: '2026-12-01' });
    expect(mergeData(l, r).settings.focusMin).toBe(50);
  });
  it('fingerprint ignores order', () => {
    const a = df([{ id: '1', updatedAt: 'x' }, { id: '2', updatedAt: 'y' }]);
    const b = df([{ id: '2', updatedAt: 'y' }, { id: '1', updatedAt: 'x' }]);
    expect(fingerprint(a)).toBe(fingerprint(b));
  });
});

describe('agent parsing', () => {
  it('extracts fenced json with braces in strings', () => {
    const j = extractJson('好的：\n```json\n{"title":"a {b}","children":[{"title":"c"}]}\n```');
    expect(j.children[0].title).toBe('c');
  });
  it('extracts bare array', () => {
    expect(extractJson('结果 [{"id":"x"}] 完')[0].id).toBe('x');
  });
  it('parses next steps', () => {
    expect(nextSteps('正文\n### 下一步\n- 做 A\n- **做 B**\n')).toEqual(['做 A', '做 B']);
  });
});
