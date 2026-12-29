// The first screen of Forms: whom to start with, and for how long they have waited.
import { describe, expect, it } from 'vitest';
import { waiting } from '../../../lib/forms-studio/dates';
import type { Entry } from '../../../lib/forms-studio/review';
import { longestWaiting } from '../../../lib/forms-studio/waiting';
import { latestAnswers } from '../../../lib/forms-studio/yield';

const reply = (
  id: string,
  clientId: string,
  answeredOn: string | undefined,
  more: Partial<Entry> = {},
): Entry => ({
  id,
  formId: 'f',
  clientId,
  sentOn: '2026-12-01',
  dueOn: '2026-12-04',
  ...(answeredOn ? { answeredOn } : {}),
  state: 'new',
  answers: {},
  brief: true,
  ...more,
});

describe('whom to start with', () => {
  it('is who waited longest, one reply for each client, and nobody who was read or has not replied', () => {
    const list = [
      reply('a2', 'a', '2026-12-20'),
      reply('b1', 'b', '2026-12-12'),
      reply('a1', 'a', '2026-12-10'),
      reply('c1', 'c', '2026-12-02', { state: 'seen' }),
      reply('d1', 'd', undefined, { state: 'waiting' }),
      reply('e1', 'e', '2026-12-28'),
    ];
    expect(longestWaiting(list, 4).map((e) => e.id)).toEqual([
      'a1',
      'b1',
      'e1',
    ]);
    expect(longestWaiting(list, 2)).toHaveLength(2);
  });

  it('does not change with what was written', () => {
    const list = ['3', '1', '2'].map((id) => reply(id, id, '2026-12-20'));
    const told = list.map((e, i) => ({
      ...e,
      brief: undefined,
      answers: { pain: i * 4, askCoach: 'It got worse' },
    }));
    expect(longestWaiting(told, 4).map((e) => e.id)).toEqual(
      longestWaiting(list, 4).map((e) => e.id),
    );
  });

  it.each([
    ['2026-12-29', 'Came today', 'وصل النهارده'],
    ['2026-12-28', 'Waiting 1 day', 'مستني من يوم'],
    ['2026-12-27', 'Waiting 2 days', 'مستني من يومين'],
    ['2026-12-24', 'Waiting 5 days', 'مستني من 5 أيام'],
    ['2026-12-10', 'Waiting 19 days', 'مستني من 19 يوم'],
  ])('says how long: %s', (since, en, ar) => {
    expect(waiting(since, '2026-12-29', 'en')).toBe(en);
    expect(waiting(since, '2026-12-29', 'ar')).toBe(ar);
  });

  it('counts nothing of a reply that is only named', () => {
    expect(latestAnswers([reply('a', 'a', '2026-12-20')], 'f')).toEqual([]);
  });
});
