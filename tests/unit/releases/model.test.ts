import { describe, expect, it } from 'vitest';
import {
  nextVersion,
  opensNow,
  pagesForAll,
  toursUsed,
  troubles,
  wordsOf,
} from '../../../lib/releases/model';
import { rowsFor, TOURS } from '../../../components/po/releases-desk/samples';

const row = (n: number) =>
  rowsFor('day').find((r) => r.id.endsWith(String(n)))!;

describe('what stops an update', () => {
  it('finds missing words in the set of screens they belong to', () => {
    const t = troubles(row(1), TOURS);
    expect(
      t.map((x) => [
        x.kind,
        'at' in x ? x.at.portal : null,
        'lang' in x ? x.lang : null,
      ]),
    ).toEqual([
      ['words', 'trainer', 'ar'],
      ['words', 'client', 'ar'],
    ]);
  });
  it('names the audience that lacks a page or cannot take a tour', () => {
    const r = {
      ...row(8),
      status: 'draft' as const,
      portals: ['trainer' as const, 'client' as const],
    };
    expect(troubles(r, TOURS)).toMatchObject([
      { kind: 'page', portal: 'client' },
    ]);
    const t = { ...row(4), portals: ['trainer' as const, 'sales' as const] };
    expect(troubles(t, TOURS)).toMatchObject([
      { kind: 'tour', portal: 'sales', reason: 'wrong_portal' },
    ]);
  });
  it('refuses a time that has passed', () => {
    const ready = row(2);
    expect(
      troubles(ready, TOURS, { sendAt: new Date(1), now: new Date(2) }),
    ).toEqual([{ kind: 'past' }]);
  });
  it('offers only pages everyone chosen has, and lists the tours the buttons start', () => {
    expect(
      pagesForAll(['trainer', 'client']).some((p) => p.path === '/requests'),
    ).toBe(false);
    expect(toursUsed(row(6))).toEqual([TOURS[1]!.id]);
    expect(nextVersion(rowsFor('day'))).toBe('2.7');
  });
});

describe('what opens by itself', () => {
  const seen = {
    seenAt: 'x',
    dismissedAt: 'x',
    finishedAt: null,
    tourCompletedAt: null,
    lastStep: null,
  };
  it('puts what must be finished first, again after it was closed, and never after it was finished', () => {
    expect(opensNow([row(6), row(5)])?.id).toBe(row(5).id);
    expect(opensNow([{ ...row(5), viewerState: seen }])?.id).toBe(row(5).id);
    expect(
      opensNow([{ ...row(5), viewerState: { ...seen, finishedAt: 'x' } }]),
    ).toBeNull();
  });
  it('opens an ordinary one once and one that waits in the list never', () => {
    expect(opensNow([{ ...row(6), viewerState: seen }])).toBeNull();
    expect(opensNow([row(7)])).toBeNull();
  });
});

describe('what counts as written', () => {
  const row = { ...rowsFor('day')[0]!, revision: 3 };
  it('is the words and choices alone, in whatever order they are read', () => {
    const read = Object.fromEntries(
      Object.entries(structuredClone(row)).reverse(),
    ) as typeof row;
    expect(
      wordsOf({
        ...read,
        revision: 9,
        updatedAt: '2027-01-01T00:00:00Z',
        attempt: null,
        plannedAt: null,
        reach: null,
      }),
    ).toBe(wordsOf(row));
  });
  it('changes with every word, choice and place', () => {
    const was = wordsOf(row);
    expect(
      wordsOf({ ...row, title: { ...row.title, en: row.title.en + '.' } }),
    ).not.toBe(was);
    expect(wordsOf({ ...row, version: '99' })).not.toBe(was);
    expect(
      wordsOf({
        ...row,
        screens: [...row.screens].map((x) => ({
          ...x,
          blocks: [...x.blocks].reverse(),
        })),
      }),
    ).not.toBe(was);
  });
});
