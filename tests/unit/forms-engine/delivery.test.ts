import { describe, expect, it } from 'vitest';
import {
  changesBetween,
  issuesOf,
  untranslated,
} from '../../../lib/forms-studio/check';
import {
  sentence,
  upcoming,
  type DeliveryClient,
  type Rule,
} from '../../../lib/forms-studio/delivery';
import { ruleOf, storedRule } from '../../../lib/forms-studio/wire';
import { fromReady, READY_BY_ID } from '../../../lib/forms/engine/ready';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';

const today = '2026-12-24'; // Thursday
const people: DeliveryClient[] = [
  {
    id: '1',
    name: { en: 'Omar', ar: 'عمر' },
    activeSince: '2026-12-20',
    status: 'active',
  },
  {
    id: '2',
    name: { en: 'Salma', ar: 'سلمى' },
    activeSince: '2026-12-03',
    status: 'active',
  },
  {
    id: '3',
    name: { en: 'Ali', ar: 'علي' },
    activeSince: '2026-11-01',
    status: 'frozen',
  },
];
const rule = (r: Partial<Rule>): Rule => ({
  moment: 'repeat',
  who: 'everyone',
  clientIds: [],
  every: 7,
  startsOn: '2026-12-27',
  answerIn: 3,
  ...r,
});

describe('delivery', () => {
  it('says every Sunday and stores what the server already understands', () => {
    expect(sentence(rule({}), people, today, 'ar')).toBe(
      'بتتبعت لكل العملاء النشطين كل يوم الأحد',
    );
    expect(sentence(rule({ every: 14 }), people, today, 'en')).toBe(
      'Sent to all active clients every 2 weeks on Sunday',
    );
    const stored = storedRule(rule({}));
    expect(stored).toEqual({
      trigger: 'recurring',
      audience: 'all_active_clients',
      clientIds: [],
      timing: {
        client_deadline_days: 3,
        recurrence_interval_days: 7,
        recurrence_starts_on: '2026-12-27',
      },
    });
  });
  it('projects the same days as the server rule', () => {
    const days = upcoming(
      rule({ every: 10, startsOn: '2026-12-01' }),
      people,
      today,
      40,
    ).map((x) => x.day);
    // Every tenth day counted from the start, the next ones from today on.
    expect(days.slice(0, 3)).toEqual([
      '2026-12-31',
      '2027-01-10',
      '2027-01-20',
    ]);
  });
  it('spreads the weekly check-in by the day each client started, without frozen clients', () => {
    const next = upcoming(rule({ moment: 'checkin' }), people, today, 6);
    expect(next.map((x) => [x.day, x.clients.map((c) => c.id)])).toEqual([
      ['2026-12-24', ['2']],
      ['2026-12-27', ['1']],
    ]);
  });
  it.each([
    rule({}),
    rule({ moment: 'once', startsOn: '2027-01-04', answerIn: 5 }),
    rule({ moment: 'hand', who: 'some', clientIds: ['1', '2'] }),
    rule({ moment: 'renew' }),
    rule({ moment: 'repeat', who: 'new', every: 28 }),
  ])('comes back from the database as it went in: %o', (r) => {
    const back = ruleOf(storedRule(r), today);
    expect({
      ...back,
      every: r.moment === 'repeat' ? back.every : 7,
      startsOn: /repeat|once/.test(r.moment) ? back.startsOn : r.startsOn,
    }).toEqual(r);
  });
  it('counts the week from the start moved on by every frozen day, and stops when the subscription ends', () => {
    const cold: DeliveryClient[] = [
      { ...people[0]!, countsFrom: '2026-12-22' },
      { ...people[1]!, endsOn: '2026-12-28' },
    ];
    expect(
      upcoming(rule({ moment: 'checkin' }), cold, today, 9).map((x) => [
        x.day,
        x.clients.map((c) => c.id),
      ]),
    ).toEqual([
      ['2026-12-24', ['2']],
      ['2026-12-29', ['1']],
    ]);
  });
  it('"new clients" are the ones approved since the rule was set', () => {
    const mixed: DeliveryClient[] = [
      { ...people[0]!, approvedOn: '2026-12-20' },
      { ...people[1]!, approvedOn: '2026-12-01' },
    ];
    expect(
      upcoming(
        rule({ who: 'new', since: '2026-12-10' }),
        mixed,
        today,
        4,
      )[0]!.clients.map((c) => c.id),
    ).toEqual(['1']);
  });
  it('paused sends nothing', () =>
    expect(upcoming(rule({ paused: true }), people, today)).toEqual([]));
});

const form = (ids: string[]): StaffFormDraft => ({
  id: 'f',
  title: { en: 'F', ar: 'ف' },
  sections: [{ id: 's', title: { en: 'S', ar: 'س' } }],
  questions: ids.map((id) => fromReady(READY_BY_ID.get(id)!, 's')),
  deadlineDays: 3,
  status: 'draft',
  revision: 1,
});
describe('checks and changes', () => {
  it('finds nothing wrong with ready questions, and names a missing score', () => {
    expect(issuesOf(form(['bodyWeight', 'energy']))).toEqual([]);
    expect(
      issuesOf(form(['bodyWeight']), { checkin: true }).map((i) => i.code),
    ).toEqual(['adherence', 'adherence']);
  });
  it('lists one-language texts', () => {
    const f = form(['energy']);
    f.questions[0]!.label.en = '';
    expect(untranslated(f)).toEqual([{ questionId: 'energy', missing: 'en' }]);
  });
  it('describes what clients will notice, with the fewest moves', () => {
    const a = form(['bodyWeight', 'energy', 'mood', 'stress']);
    const b = form(['stress', 'bodyWeight', 'energy', 'steps']);
    expect(
      changesBetween(a, b).map((c) => `${c.type}:${c.question.id}`),
    ).toEqual(['added:steps', 'removed:mood', 'moved:stress']);
  });
});
