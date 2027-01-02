import { describe, expect, it } from 'vitest';
import {
  joined,
  withReadings,
  withTerms,
  type Client,
} from '../../../components/po/clients/model';
import { fileHref, wayBack } from '../../../components/po/clients/Record';
import { keptOf, seen } from '../../../components/po/clients/showcase/file';
import { peopleOf } from '../../../components/po/clients/showcase/people';

const nile = peopleOf('nile', Date.now());
/** Somebody with several terms, and what the server sends of them: the newest term, and that the others exist. */
const whole = seen(
  nile
    .map((_, i) => keptOf(nile[i]!, 'owner', false, []))
    .find((k) => (k.raw.terms as unknown[]).length >= 2)!,
);
const cut = whole.terms.length - 1,
  first = whole.terms[cut]!.start!,
  day = whole.metrics[0]!.points.at(-3)!.on;
const newest: Client = {
  ...whole,
  terms: whole.terms.slice(cut),
  weeks: whole.weeks.filter((w) => w.on >= first),
  metrics: whole.metrics.map((m) => ({
    ...m,
    points: m.points.filter((p) => p.on >= day),
  })),
  past: { ...whole.past, terms: cut, readings: day },
};
const older = {
    terms: whole.terms.slice(0, cut),
    weeks: whole.weeks.filter((w) => w.on < first),
    more: 0,
    at: null,
  },
  before = {
    points: Object.fromEntries(
      whole.metrics.map((m) => [m.type, m.points.filter((p) => p.on < day)]),
    ),
    from: null,
  };

describe('a long history that comes in pieces', () => {
  it('joins the older terms, check-ins and readings without a gap or a double', () => {
    const c = withReadings(withTerms(newest, older), before);
    expect(c.terms.map((t) => t.id)).toEqual(whole.terms.map((t) => t.id));
    expect(c.weeks.map((w) => w.id)).toEqual(whole.weeks.map((w) => w.id));
    expect(c.metrics[0]!.points.map((p) => p.on)).toEqual(
      whole.metrics[0]!.points.map((p) => p.on),
    );
    expect(c.past.terms).toBe(0);
    expect(c.past.readings).toBeNull();
    /* What everything comes to is the server's, before and after. */
    expect(c.past.money).toEqual(newest.past.money);
    expect(c.past.count).toBe(newest.past.count);
  });
  it('keeps what was opened when the file is read again, and lets the new reading win', () => {
    const open = withReadings(withTerms(newest, older), before),
      fresh = {
        ...newest,
        terms: newest.terms.map((t) => ({ ...t, minor: t.minor! + 1 })),
      },
      c = joined(fresh, open);
    expect(c.terms).toHaveLength(whole.terms.length);
    expect(c.terms.at(-1)!.minor).toBe(whole.terms.at(-1)!.minor! + 1);
    expect(c.metrics[0]!.points).toHaveLength(whole.metrics[0]!.points.length);
    /* Another client never gets them. */
    expect(joined({ ...fresh, id: 'other' }, open).terms).toHaveLength(
      newest.terms.length,
    );
  });
  it('drops older terms that can no longer be right, so that they are asked for again', () => {
    const open = withTerms(newest, older);
    const c = joined(
      { ...newest, past: { ...newest.past, terms: cut - 1 } },
      open,
    );
    expect(c.terms).toHaveLength(newest.terms.length);
    expect(c.past.terms).toBe(cut - 1);
  });
});

describe('where a client was opened from', () => {
  const ws = 'w1';
  it('goes along to every section and leads back to Priorities at the same place', () => {
    expect(fileHref('c1', ws, 'checkins', '', 'priority')).toBe(
      '/clients/c1?tab=checkins&workspace=w1&from=priority',
    );
    expect(wayBack('', ws, 'c1', 'priority')).toBe(
      '/priority?workspace=w1&at=back',
    );
  });
  it('is the list for everybody else', () => {
    expect(fileHref('c1', ws, 'overview', 'workspace=w1&page=3')).not.toContain(
      'from=',
    );
    expect(wayBack('workspace=w1&page=3', ws, 'c1', null)).toMatch(
      /^\/clients\?/,
    );
  });
});
