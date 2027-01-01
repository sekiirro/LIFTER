/** Answers in the shape of T02-B's contract ("Today as approved"), for a coach at 13:40 on 31 December 2026 in Cairo. */
export const item = (kind: 'checkin' | 'plan' | 'food', ref: string) => ({
  kind,
  ref,
  band: 'late',
  due_at: kind === 'food' ? null : '2026-12-31T08:40:00Z',
  sent_at: '2026-12-30T08:40:00Z',
  from: '2026-12-30T08:40:00Z',
  began_because: 'sent',
  fresh: false,
  ...(kind === 'checkin' ? { week: 6, on: '2026-12-29' } : {}),
  ...(kind === 'plan' ? { halves: { workout: true, nutrition: false } } : {}),
  ...(kind === 'food'
    ? {
        food: { ar: 'الشوفان', en: 'Oats' },
        request_text: 'بيعملي انتفاخ',
        asked_at: '2026-12-30T09:00:00Z',
        state: 'open',
        plan_id: 'pl1',
        item_id: 'it1',
      }
    : {}),
});
const kinds = (checkin: number, plan = 0, food = 0) => ({
  checkin,
  plan,
  food,
});

export const screen = (as_of = '2026-12-31T11:40:20Z') => {
  const soon = {
    ...item('checkin', 'c2'),
    band: 'today',
    due_at: '2026-12-31T12:30:00Z',
  };
  const planned = {
    ...item('plan', 'k1'),
    band: 'later',
    due_at: '2027-01-02T16:00:00Z',
  };
  return {
    status: 'ok',
    ws: 'w1',
    as_of,
    at_least: false,
    sources: {
      checkin: 'ok',
      plan: 'ok',
      food: 'ok',
      done: 'ok',
      owed: 'ok',
    } as Record<string, string>,
    totals: {
      open: 4,
      done: 1,
      cross: {
        late: kinds(1),
        today: kinds(1),
        later: kinds(0, 1),
        undated: kinds(0, 0, 1),
        done: kinds(1),
      } as Record<string, unknown>,
    },
    heads: {
      late: 1,
      today: 1,
      later: 1,
      undated: 1,
      ahead: 2,
      done: 1,
      open: 3,
      all: 4,
    },
    ring: { before: 0, after: 1 },
    clients: {
      p1: { name: 'محمود سعيد', drawing: 'sol', telegram: 'mahmoud_s' },
      p2: { name: 'سلمى الشريف', drawing: 'nope', telegram: null },
      p3: { name: 'مروان عاطف', drawing: null, telegram: null },
      p4: { name: 'ياسمين علي', drawing: 'tala', telegram: 'yasmin' },
    },
    people: [
      {
        client: 'p1',
        lead: item('checkin', 'c1'),
        more: [item('food', 'f1')],
        others: { food: 3 },
      },
      { client: 'p2', lead: soon, more: [], others: {} },
      { client: 'p4', lead: planned, more: [], others: {} },
    ],
    next_due: { client: 'p2', item: soon },
    marks_total: 3,
    marks: [
      { client: 'p1', state: 'open', ...item('checkin', 'c1') },
      { client: 'p2', state: 'open', ...soon },
      {
        client: 'p3',
        state: 'done',
        kind: 'checkin',
        ref: 'c9',
        at: '2026-12-31T11:15:00Z',
      },
    ] as unknown[] | null,
    hours: Array.from({ length: 24 }, (_, h) => ({
      open: h === 14 ? 1 : 0,
      missed: h === 10 ? 1 : 0,
      done: h === 13 ? 1 : 0,
    })),
    days: Array.from({ length: 7 }, (_, k) => ({
      day: `2027-01-0${k + 1}`,
      count: k === 1 ? 3 : 0,
    })),
    owed: 2,
  };
};
