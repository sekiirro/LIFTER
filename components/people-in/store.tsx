'use client';

/** One person being written down: what is typed, what was heard back, and what may be asked for. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LinkOffer } from '../../lib/registration-links/list-model';
import type { Installment } from '../../lib/registration-links/validation';
import { useDraftOf } from '../po/links/logic';
import { copyText } from './copy';
import {
  FACTS,
  faultOf,
  latin,
  newPassword,
  NOBODY,
  usernameFor,
  whole as wholeDay,
  type Fact,
  type Fault,
  type Person,
} from './model';
import { dayFrom, orderOf, pieces, type Piece } from './read';

export type Country = { code: string; name: string; callingCode: string };
export type Taken = Partial<Record<Fact, 'taken' | 'here'>>;
export type Answer =
  | { status: 'ok'; id: string }
  | { status: 'taken'; taken: Taken }
  | { status: 'gone' }
  | { status: 'lost' };
/** Everything that leaves the page. The product answers here, or a sample. */
export type Port = {
  /** What of this person is in use, asked before anything is saved. */
  look: (p: Person) => Promise<Taken>;
  save: (
    p: Person,
    offer: LinkOffer,
    parts: Installment[] | null,
  ) => Promise<Answer>;
  /** After an answer that never came: is exactly this person in the gym? */
  find: (p: Person) => Promise<{ id: string } | null>;
  approval: (id: string) => string;
  links: () => void;
  packages: () => void;
  leave: () => void;
};
export type State =
  | { name: 'open' }
  | { name: 'saving' }
  | { name: 'unsure' }
  | { name: 'failed'; why: 'none' | 'gone' }
  | { name: 'saved'; id: string; late: boolean };

export function useNewcomer({
  offers,
  countries,
  port,
}: {
  offers: LinkOffer[];
  countries: Country[];
  port: Port;
}) {
  const [person, setPerson] = useState<Person>(NOBODY);
  const [taken, setTaken] = useState<Taken>({});
  const [asking, setAsking] = useState<Fact | null>(null);
  /** Only what somebody has left is judged. */
  const [left, setLeft] = useState<ReadonlySet<Fact>>(new Set());
  const [state, setState] = useState<State>({ name: 'open' });
  const [landed, setLanded] = useState<{
    facts: Fact[];
    was: Person;
    /** A birthday that can be read two ways, as it was written. */
    doubt: string | null;
  } | null>(null);
  const draft = useDraftOf({ offers, canSplit: true });
  const code =
    countries.find((c) => c.code === person.country)?.callingCode ?? '20';

  const set = useCallback((patch: Partial<Person>) => {
    setPerson((p) => ({ ...p, ...patch }));
    setLanded(null);
    setState((s) => (s.name === 'failed' ? { name: 'open' } : s));
    setTaken((t) => {
      const next = { ...t };
      for (const k of Object.keys(patch)) if (k in next) delete next[k as Fact];
      return next;
    });
  }, []);

  const own = useMemo(
    () =>
      Object.fromEntries(
        FACTS.map((f) => [f, faultOf(person, f, code)]),
      ) as Record<Fact, Fault | null>,
    [person, code],
  );

  /* A complete number or address is asked about at once, while the person is still standing there. */
  const seq = useRef(0);
  const { look } = port;
  const ask = own.phone ? '' : `${person.country}${person.phone}`;
  const mail = own.email ? '' : person.email.trim().toLowerCase();
  const asked = useRef({ ask: '', mail: '' });
  const latest = useRef(person);
  useEffect(() => {
    latest.current = person;
  });
  useEffect(() => {
    const was = asked.current;
    const which: Fact | null =
      ask && ask !== was.ask
        ? 'phone'
        : mail && mail !== was.mail
          ? 'email'
          : null;
    if (!which) return;
    const id = ++seq.current;
    const t = setTimeout(async () => {
      asked.current = { ask, mail };
      setAsking(which);
      const got = await look(latest.current).catch(() => null);
      if (id !== seq.current) return;
      setAsking(null);
      if (got) setTaken(got);
    }, 250);
    return () => clearTimeout(t);
  }, [ask, mail, look]);

  const faults = useMemo(
    () =>
      Object.fromEntries(
        FACTS.map((f) => [f, own[f] ?? taken[f] ?? null]),
      ) as Record<Fact, Fault | null>,
    [own, taken],
  );
  const missing = [
    ...FACTS.filter((f) => faults[f]),
    ...(draft.offer ? [] : (['package'] as const)),
  ];

  /* A password is ready from the start and shown as soon as there is somebody to give it to. */
  const [made, setMade] = useState(newPassword);
  const again = useCallback(() => setMade(newPassword()), []);
  const password = made;
  /** The very sign-in that was taken along, and how: the clipboard has it, or somebody says they have written it down. */
  const [took, setTook] = useState<{
    what: string;
    how: 'copied' | 'noted';
  } | null>(null);
  const [blocked, setBlocked] = useState(false);
  const whole = useMemo<Person>(
    () => ({
      ...person,
      email: person.email.trim(),
      birth: wholeDay(person.birth),
      password,
      username: usernameFor(person),
    }),
    [person, password],
  );

  const signIn = `${whole.email}\n${password}`;
  const taking = took?.what === signIn ? took.how : null;

  /** Puts what was found in some words where it belongs. */
  const land = useCallback((found: Piece[]) => {
    const patch: Partial<Person> = {};
    let doubt: string | null = null;
    for (const x of found) {
      if (x.kind === 'birth') {
        const two = /^(\d{1,2})\D+(\d{1,2})\D/.exec(latin(x.value));
        if (two && two[1] !== two[2] && !orderOf([x.value])) doubt = x.value;
        patch.birth = dayFrom(x.value, orderOf([x.value]) ?? 'dmy') ?? '';
      } else if (x.kind === 'phone') {
        patch.phone = latin(x.value);
      } else patch[x.kind] = x.value;
    }
    setPerson((p) => {
      setLanded({ facts: found.map((x) => x.kind), was: p, doubt });
      return { ...p, ...patch };
    });
    setLeft((s) => new Set([...s, ...found.map((x) => x.kind)]));
  }, []);
  /** A message pasted into any field: true when it held more than one fact. */
  const pasted = useCallback(
    (text: string) => {
      const found = pieces(text);
      if (found.length < 2) return false;
      land(found);
      return true;
    },
    [land],
  );

  const busy = useRef(false);
  const save = async () => {
    if (busy.current || missing.length || !draft.offer) return null;
    const parts = draft.terms();
    if (parts === undefined) return null;
    busy.current = true;
    setState({ name: 'saving' });
    let a = await port
      .save(whole, draft.offer, parts)
      .catch((): Answer => ({ status: 'lost' }));
    if (a.status === 'lost') {
      setState({ name: 'unsure' });
      const it = await port.find(whole).catch(() => null);
      if (it) {
        setState({ name: 'saved', id: it.id, late: true });
        busy.current = false;
        return 'ok';
      }
      a = { status: 'lost' };
      setState({ name: 'failed', why: 'none' });
    } else if (a.status === 'ok')
      setState({ name: 'saved', id: a.id, late: false });
    else if (a.status === 'gone') {
      draft.fresh();
      setState({ name: 'failed', why: 'gone' });
    } else {
      setTaken(a.taken);
      setLeft(new Set(FACTS));
      setState({ name: 'open' });
    }
    busy.current = false;
    return a.status;
  };
  const fresh = () => {
    setPerson(NOBODY);
    setTaken({});
    setLeft(new Set());
    again();
    setTook(null);
    setBlocked(false);
    setLanded(null);
    asked.current = { ask: '', mail: '' };
    draft.fresh();
    setState({ name: 'open' });
  };

  return {
    person,
    whole,
    set,
    code,
    countries,
    faults,
    /** The fault to say out loud now, if any. */
    said: (f: Fact) =>
      faults[f] === 'taken' || faults[f] === 'here' || left.has(f)
        ? faults[f]
        : null,
    asking,
    leave: (f: Fact) =>
      setLeft((s) => (s.has(f) || !person[f] ? s : new Set(s).add(f))),
    showAll: () => setLeft(new Set(FACTS)),
    missing,
    draft,
    state,
    password,
    setPassword: setMade,
    again,
    /** null while the sign-in has not been taken along. */
    taking,
    signIn,
    copy: async (near?: HTMLElement | null) => {
      const there = await copyText(signIn, near);
      setBlocked(!there);
      if (there) setTook({ what: signIn, how: 'copied' });
      return there;
    },
    took: (how: 'copied' | 'noted') => {
      setBlocked(false);
      setTook({ what: signIn, how });
    },
    /** The browser refused: the words are on the screen to be copied by hand. */
    blocked,
    land,
    pasted,
    landed,
    /** One reading of a birthday, chosen. */
    settle: (birth: string) => setPerson((p) => ({ ...p, birth })),
    unland: () => {
      if (landed) setPerson(landed.was);
      setLanded(null);
    },
    save,
    fresh,
    port,
    offers,
  };
}
export type Newcomer = ReturnType<typeof useNewcomer>;
