import { describe, expect, it } from 'vitest';
import {
  askOf,
  clockOf,
  dayFrom,
  owedFrom,
  pageFrom,
  readingFrom,
} from '../../../components/tp/today/read';
import { absorb, bandOf, seats, sum } from '../../../components/tp/today/model';
import { spotFrom } from '../../../components/tp/today/spot';
import { addressOf } from '../../../components/tp/today/live-port';
import { brief, gap, task, when } from '../../../components/tp/today/words';
import { screen, item } from '../../../components/tp/today/contract-sample';

describe('the first screen (R2)', () => {
  it('66 puts every mark at its own Cairo minute, with its own person', () => {
    const day = dayFrom(screen())!;
    expect(day.cal.today).toBe('2026-12-31');
    expect(Math.floor(day.now)).toBe(13 * 60 + 40);
    const due = day.items.find((i) => i.id === 'checkin:c2')!;
    expect(due.due).toBe(14 * 60 + 30);
    expect(day.people[due.who]!.name).toBe('سلمى الشريف');
    expect(day.finished).toEqual([
      { id: 'dn-checkin:c9', who: 'p3', kind: 'checkin', at: 13 * 60 + 15 },
    ]);
  });
  it('67 the four figures add up to the open work the server counted', () => {
    const { totals } = dayFrom(screen())!;
    expect(sum(totals.late) + sum(totals.today) + sum(totals.later)).toBe(4);
    expect(totals.later.food).toBe(1);
  });
  it('68 keeps the other tasks of a person beside the first one', () => {
    const day = dayFrom(screen())!;
    const seat = seats(day.items, day.now, null, []).find(
      (s) => s.who === 'p1',
    )!;
    expect(seat.lead.id).toBe('checkin:c1');
    expect(seat.more.map((i) => i.id)).toEqual(['food:f1']);
    expect(day.unseen!.p1).toBe(2);
  });
  it('a part that failed has no number and is named', () => {
    const s = screen();
    s.sources.food = 'failed';
    for (const b of Object.values(s.totals.cross))
      (b as Record<string, unknown>).food = null;
    s.heads.open = s.heads.ahead = null as unknown as number;
    const day = dayFrom(s)!;
    expect(day.failed).toEqual(['food']);
    expect(day.heads.all).toBe(3);
    const whole = screen();
    whole.heads.open = null as unknown as number;
    expect(dayFrom(whole)).toBeNull();
  });
  it('a missing number of a part that did not fail breaks the answer instead of becoming 0', () => {
    const s = screen();
    (s.totals.cross.late as Record<string, unknown>).checkin = null;
    expect(dayFrom(s)).toBeNull();
  });
  it('a person nobody describes breaks the answer', () => {
    const s = screen();
    delete (s.clients as Record<string, unknown>).p2;
    expect(dayFrom(s)).toBeNull();
  });
  it('too many marks: hours, with what was missed apart from what is ahead', () => {
    const s = { ...screen(), marks: null, marks_total: 41 };
    const day = dayFrom(s)!;
    expect(day.hours!.late[10]).toBe(1);
    expect(day.hours!.open[14]).toBe(1);
    expect(day.finished).toEqual([]);
  });
  it('coming days stand on their own date', () => {
    expect(dayFrom(screen())!.days.map((d) => d.n)).toEqual([
      0, 3, 0, 0, 0, 0, 0,
    ]);
  });
  it('seconds decide what is late', () => {
    const s = screen('2026-12-31T12:30:10Z');
    const day = dayFrom(s)!;
    expect(
      bandOf(
        day.items.find((i) => i.id === 'checkin:c2')!,
        day.now,
      ),
    ).toBe('late');
  });
  it.each([null, {}, { status: 'failed' }, { ...screen(), as_of: 'x' }])(
    'anything else is null',
    (x) => expect(dayFrom(x)).toBeNull(),
  );
});

describe('Cairo time', () => {
  it('66 the hour that is skipped in April is not counted as time that passed', () => {
    /* 24 April 2026, 00:00 becomes 01:00. */
    const c = clockOf('2026-04-24T09:00:00Z');
    const sent = c.minute('2026-04-23T20:00:00Z');
    const cal = { today: c.today, shifts: c.shifts(sent) };
    expect(sent).toBe(-120);
    expect(c.now).toBe(12 * 60);
    expect(gap(cal, sent, c.now)).toBe(13 * 60);
  });
  it('66 the hour that comes twice in October is counted twice', () => {
    /* 30 October 2026 begins again at 23:00 of the 29th. */
    const c = clockOf('2026-10-30T10:00:00Z');
    const sent = c.minute('2026-10-29T17:00:00Z');
    const cal = { today: c.today, shifts: c.shifts(sent) };
    expect(gap(cal, sent, c.now)).toBe(17 * 60);
  });
  it('66 the last second before midnight and midnight are two days', () => {
    const c = clockOf('2026-12-31T21:59:59Z');
    expect(c.today).toBe('2026-12-31');
    expect(Math.floor(c.minute('2026-12-31T22:00:00Z') / 1440)).toBe(1);
    expect(clockOf('2026-12-31T22:00:00Z').today).toBe('2027-01-01');
  });
  it('names a date in another month', () => {
    expect(when({ today: '2026-12-31' }, 10 * 1440 + 60, 'ar')).toBe(
      '10 يناير',
    );
    expect(when({ today: '2026-12-31' }, -30 * 1440, 'en')).toBe('Dec 1');
  });
});

describe('lists, forms, answers', () => {
  const stamp = '2026-12-31T11:40:00Z';
  it('by client: each once, with what else they wait for', () => {
    const p = pageFrom(
      {
        status: 'ok',
        total: 3,
        matched: 3,
        next: 'k2',
        clients: { p1: { name: 'A' } },
        rows: [
          {
            client: 'p1',
            lead: item('checkin', 'c1'),
            more: [item('food', 'f1')],
          },
        ],
      },
      stamp,
    )!;
    expect(p.items.map((i) => i.id)).toEqual(['checkin:c1', 'food:f1']);
    expect(p.next).toBe('k2');
  });
  it('72 a prepared food stays open and says what it becomes', () => {
    const p = pageFrom(
      {
        status: 'ok',
        total: 1,
        next: null,
        clients: { p1: { name: 'A' } },
        rows: [
          {
            client: 'p1',
            ...item('food', 'f1'),
            state: 'prepared',
            prepared_food: { ar: 'سمك بلطي', en: 'Tilapia' },
          },
        ],
        focus: { state: 'answered_by_other' },
      },
      stamp,
    )!;
    expect(p.items[0]!.prepared!.en).toBe('Tilapia');
    expect(p.focus).toBe('answered');
  });
  it('asks for one hour, one day and "later" in the words of the read', () => {
    const hour = askOf(
      { bands: ['late', 'today'], by: 'item', span: { from: 840, to: 900 } },
      stamp,
    );
    expect(hour.get('from')).toBe('2026-12-31T12:00:00.000Z');
    expect(hour.get('to')).toBe('2026-12-31T13:00:00.000Z');
    expect(hour.has('day')).toBe(false);
    const day = askOf({ bands: ['later'], by: 'client', day: 1 }, stamp);
    expect(day.get('day')).toBe('2027-01-01');
    expect(day.get('bands')).toBe('later,undated');
  });
  it('69 an overdue form keeps its stored deadline', () => {
    const p = owedFrom(
      {
        ws: 'w1',
        total: 1,
        next: null,
        rows: [
          {
            client: { id: 'p1', name: 'A', telegram: null },
            title: { ar: 'استمارة البداية', en: 'Intake form' },
            required: true,
            deadlineAt: '2026-12-29T21:59:59Z',
            assignment: 'a1',
          },
        ],
      },
      stamp,
    )!;
    expect(p.rows[0]!.due).toBeCloseTo(-1440 - 1 / 60);
  });
  it('63 only a whole "ok" carries answers', () => {
    expect(
      readingFrom({
        status: 'ok',
        answers: [
          {
            q: { ar: 'الوزن', en: 'Weight' },
            a: 84.2,
            unit: 'kg',
            delta: '-0.8',
          },
          { q: { ar: 'س', en: 'Q' }, a: 'طويلة', cut: true },
        ],
      }),
    ).toEqual({
      status: 'ok',
      answers: [
        {
          q: { ar: 'الوزن', en: 'Weight' },
          a: '84.2',
          unit: 'kg',
          delta: '-0.8',
        },
        { q: { ar: 'س', en: 'Q' }, a: 'طويلة…' },
      ],
    });
    expect(readingFrom({ status: 'not_permitted' }).status).toBe('denied');
    expect(readingFrom({ status: 'gone' }).status).toBe('gone');
    expect(readingFrom({ status: 'ok', answers: 'x' }).status).toBe('failed');
    expect(readingFrom(null).status).toBe('failed');
  });
});

describe('addresses', () => {
  it('lead to the exact task', () => {
    const day = dayFrom(screen())!;
    const by = (id: string) => day.items.find((i) => i.id === id)!;
    expect(addressOf('w1', 'p1', by('checkin:c1'))).toBe(
      '/trainer-check-ins?workspace=w1&assignment=c1&from=today',
    );
    expect(addressOf('w1', 'p1', by('food:f1'))).toBe(
      '/clients/p1?workspace=w1&from=today&tab=nutrition&plan=pl1&request=f1',
    );
    expect(addressOf('w1', 'p1')).toBe('/clients/p1?workspace=w1&from=today');
  });
  it('old links of Priorities keep their meaning, anything unknown is dropped', () => {
    expect(spotFrom({ item: 'followup:abc', at: 'back' })).toEqual({
      item: 'checkin:abc',
      back: true,
    });
    expect(spotFrom({ item: 'followup:dir:c-1' })).toEqual({ client: 'c-1' });
    expect(spotFrom({ item: 'awaiting:dir:c-1' })).toEqual({});
    expect(spotFrom({ item: 'awaiting:abc' })).toEqual({});
    expect(spotFrom({ kind: 'food', band: 'late' })).toEqual({
      kind: 'food',
      band: 'late',
    });
    expect(
      spotFrom({
        item: 'constructor:x',
        kind: '__proto__',
        band: 'x',
        at: '1',
      }),
    ).toEqual({});
  });
});

describe('T02-B as built (section 13)', () => {
  const stamp = '2026-12-31T11:40:20Z';
  const byClient = (more: unknown[], others: unknown) =>
    pageFrom(
      {
        status: 'ok',
        total: 1,
        matched: 1,
        next: null,
        clients: { p1: { name: 'A' }, p9: { name: 'B' } },
        rows: [{ client: 'p1', lead: item('checkin', 'c1'), more, others }],
      },
      stamp,
    )!;
  it('a check-in without a number says its date, and nothing when it has none', () => {
    const one = (week: number | null, on?: string) =>
      byClient([{ ...item('checkin', 'c5'), week, on }], {}).items[1]!;
    expect(task(one(null, '2026-12-24'), 'ar')).toBe('متابعة 24 ديسمبر');
    expect(task(one(null, '2026-12-24'), 'en')).toBe('Dec 24 check-in');
    expect(brief(one(null, '2026-12-24'), 'en')).toBe('Dec 24');
    expect(brief(one(null, '2026-12-24'), 'ar')).toBe('24/12');
    expect(task(one(3, '2026-12-24'), 'en')).toBe('Week 3 check-in');
    expect(task(one(null), 'en')).toBe('Check-in');
  });
  it('what is known only by number shrinks when it arrives, and is never counted twice', () => {
    const day = dayFrom(screen())!;
    expect(day.unseen).toEqual({ p1: 2 });
    const p = pageFrom(
      {
        status: 'ok',
        total: 1,
        next: null,
        clients: { p1: { name: 'A' } },
        rows: [{ ...item('food', 'f2'), client: 'p1' }],
      },
      stamp,
    )!;
    expect(absorb(day, p).unseen).toEqual({ p1: 1 });
    expect(absorb(absorb(day, p), p).unseen).toEqual({ p1: 1 });
  });
  it('by client: everything they are owed, whatever band was asked', () => {
    const p = byClient([item('food', 'f1')], { food: 4, plan: 1 });
    expect(p.owes).toEqual({ p1: 6 });
    expect(absorb(dayFrom(screen())!, p).unseen).toEqual({ p1: 4 });
  });
  it('a plan with one half delivered is finished work and still open', () => {
    const s = screen();
    s.marks!.push({
      client: 'p4',
      state: 'done',
      kind: 'plan',
      ref: 'k1',
      at: '2026-12-31T10:00:00Z',
    });
    const day = dayFrom(s)!;
    expect(day.items.some((i) => i.id === 'plan:k1')).toBe(true);
    expect(day.finished.some((f) => f.id === 'dn-plan:k1')).toBe(true);
  });
});
