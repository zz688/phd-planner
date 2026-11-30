import { describe, expect, it } from 'vitest';
import { parseQuick } from '../src/components/common';

describe('quick add', () => {
  it('parses date, time, priority, level, tags', () => {
    const p = parseQuick('提交中期报告 @2027-01-15 18:00 !0 L3 #学院');
    expect(p).toMatchObject({ title: '提交中期报告', due: '2027-01-15T18:00', priority: 0, level: 3, tags: ['学院'] });
  });
  it('uses fallback due', () => {
    expect(parseQuick('读文献', '2026-12-03').due).toBe('2026-12-03');
  });
});
