export const uid = () =>
  (crypto as any).randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);

export const nowIso = () => new Date().toISOString();

const pad = (n: number) => String(n).padStart(2, '0');

/** local date string YYYY-MM-DD */
export const ymd = (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseYmd = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (s: string, n: number) => {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};

export const diffDays = (a: string, b: string) =>
  Math.round((parseYmd(a).getTime() - parseYmd(b).getTime()) / 86400000);

export const dueDate = (due: string | null) => (due ? due.slice(0, 10) : null);
export const dueTime = (due: string | null) => (due && due.length > 10 ? due.slice(11, 16) : '');

export const fmtMin = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

export const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

export const fmtDateCn = (s: string) => {
  const d = parseYmd(s);
  return `${d.getMonth() + 1}月${d.getDate()}日 周${WEEK[d.getDay()]}`;
};

/** human readable relative ddl */
export const relDue = (due: string | null, today = ymd()) => {
  const d = dueDate(due);
  if (!d) return '';
  const n = diffDays(d, today);
  if (n === 0) return '今天';
  if (n === 1) return '明天';
  if (n === -1) return '昨天';
  if (n < 0) return `逾期 ${-n} 天`;
  if (n < 7) return `${n} 天后`;
  return d.slice(5).replace('-', '/');
};

export const PRIORITY_LABEL = ['P0', 'P1', 'P2', 'P3'];

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
