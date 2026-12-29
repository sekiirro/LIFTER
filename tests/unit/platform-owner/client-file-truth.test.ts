import { describe, expect, it } from 'vitest';
import { sayIn } from '../../../components/po/clients/kit';
import { add, endingIn } from '../../../components/po/clients/model';
import {
  froze,
  renewed,
  reviewed,
  wrote,
} from '../../../components/po/clients/proof';
import {
  db,
  keptOf,
  ME,
  seen,
  type Kept,
} from '../../../components/po/clients/showcase/file';
import { peopleOf } from '../../../components/po/clients/showcase/people';
import { airOf } from '../../../components/po/clients/Sky';
import { stepsOf } from '../../../components/po/clients/steps';

const nile = peopleOf('nile', Date.now());
const file = (n: number, eye: 'po' | 'owner' = 'owner'): Kept =>
  keptOf(nile[n]!, eye, false, []);
const kinds = (k: Kept, coach = true) =>
  stepsOf(seen(k), sayIn('en'), { coach }).map((s) =>
    s.id.replace(/\w{8}-.*/, ''),
  );
/** The same client, with their last day so many days from today. */
const endsIn = (k: Kept, days: number): Kept => {
  const terms = k.raw.terms as Record<string, unknown>[],
    end = add(k.raw.today as string, days);
  k.raw.terms = terms.map((t, i) =>
    i === terms.length - 1 ? { ...t, end, contract: end } : t,
  );
  k.raw.life = days <= 3 ? 'expiring' : 'active';
  return k;
};

describe('what comes first in a client’s file', () => {
  it('puts a last day that can still be saved before a late review', () => {
    expect(kinds(file(5))).toEqual(['last', 'late']);
  });
  it('knows the last seven days, and the last three as urgent', () => {
    expect(kinds(endsIn(file(14), 7))[0]).toBe('ending');
    expect(kinds(endsIn(file(14), 3))[0]).toBe('last');
    expect(endingIn(seen(endsIn(file(14), 8)))).toBeNull();
    expect(airOf(seen(endsIn(file(14), 6)))).toBe('expiring');
  });
  it('says nothing about an end when a renewal already follows', () => {
    const k = file(5);
    db.renew(k, '40000000-0000-4000-8000-000000000003', 1);
    expect(kinds(k)).toEqual(['late']);
  });
  it('never says a frozen client is due, with or without a return day', () => {
    expect(kinds(file(31))[0]).toBe('ice');
    expect(kinds(file(13))[0]).toBe('ice');
  });
  it('tells a reader who cannot choose the coach who can, without a dead button', () => {
    const s = stepsOf(seen(file(11)), sayIn('en'), { coach: false }).find(
      (x) => x.id === 'coach',
    )!;
    expect(s.why).toContain('LIFTER');
    expect(s.act?.ask).toBeUndefined();
    expect(s.act?.tab).toBe('checkins');
  });
});

describe('what a lost answer turns out to be', () => {
  const both = (n: number, f: (k: Kept) => unknown) => {
    const k = file(n),
      was = seen(k);
    f(k);
    return [seen(k), was] as const;
  };
  it('finds a renewal only on the package that was asked for', () => {
    const [now, was] = both(5, (k) =>
      db.renew(k, '40000000-0000-4000-8000-000000000003', 1),
    );
    expect(renewed('40000000-0000-4000-8000-000000000003')(now, was)).toBe(
      true,
    );
    expect(renewed('40000000-0000-4000-8000-000000000001')(now, was)).toBe(
      false,
    );
    expect(renewed('40000000-0000-4000-8000-000000000003')(was, was)).toBe(
      false,
    );
  });
  it('finds a freeze of that length, and a review under this name', () => {
    const [cold, was] = both(5, (k) => db.freeze(k, 7, 1));
    expect(froze(7)(cold, was)).toBe(true);
    expect(froze(8)(cold, was)).toBe(false);
    const id = was.weeks.find((w) => w.sent && !w.seen)!.id,
      [read, before] = both(5, (k) => db.review(k, id));
    expect(reviewed(id)(read, before)).toBe(true);
    expect(reviewed(id)(before, before)).toBe(false);
  });
  it('does not take an old note with the same words for the new one', () => {
    const [now, was] = both(5, (k) =>
      db.addNote(k, 'Back on Sunday', false, 'a1'),
    );
    expect(wrote('Back on Sunday')(now, was)).toBe(true);
    expect(wrote('Back on Sunday')(now, now)).toBe(false);
  });
});

describe('the gym owner’s file', () => {
  it('is not allowed to rewrite or delete somebody else’s note', () => {
    const k = file(5),
      other = k.more.notes.find((n) => n.by !== ME.owner)!;
    expect(db.editNote(k, other.id, 'x')).toBe('denied');
    expect(db.dropNote(k, other.id)).toBe('denied');
  });
});
