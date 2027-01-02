/** Small shapes the coach's pages share. Client-safe. */
export type MyLoad = {
  active: number;
  frozen: number;
  expiring: number;
  waiting: number;
  expired: number;
  total: number;
};

export type RecentClient = { id: string; name: string };

export type Remaining = {
  late: boolean;
  unit: 'minutes' | 'hours' | 'days';
  n: number;
};

export function remaining(dueAt: string, now: number): Remaining {
  const diff = Date.parse(dueAt) - now;
  const late = diff < 0;
  const abs = Math.abs(diff);
  const minutes = Math.floor(abs / 60_000);
  if (minutes < 60) return { late, unit: 'minutes', n: Math.max(1, minutes) };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { late, unit: 'hours', n: hours };
  return { late, unit: 'days', n: Math.floor(hours / 24) };
}
