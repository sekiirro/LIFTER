'use client';

/** One person being written down: what is typed, what was heard back, and what may be asked for. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { InUse } from '../../lib/client-accounts/add';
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
export type Taken = InUse;
/** What was asked to be saved, exactly: the same again gives the same client. */
export type Sent = {
  person: Person;
  /** The username was typed, not proposed. */
  chosen: boolean;
  offer: LinkOffer;
  parts: Installment[] | null;
};
export type Answer =
  | { status: 'ok'; id: string; username: string }
  | { status: 'taken'; taken: Taken }
  | { status: 'gone' }
  /** An earlier try with this key was saved, with other details. */
  | { status: 'earlier' }
  | { status: 'denied' }
  | { status: 'refused' }
  | { status: 'lost' };
/** Everything that leaves the page. The product answers here, or a sample. */
export type Port = {
  /** What of this person is in use, asked before anything is saved. */
  look: (p: Person) => Promise<Taken>;
  /** The key makes it one client however often it is asked. */
  save: (key: string, what: Sent) => Promise<Answer>;
  /** Somebody is in: the list behind may ask again. */
  came: () => void;
  approval: (id: string) => string;
  links: () => void;
  packages: () => void;
  leave: () => void;
};
export type State =
  | { name: 'open' }
  | { name: 'saving' }
  | { name: 'unsure' }
  | {
      name: 'failed';
      why: 'none' | 'gone' | 'earlier' | 'denied' | 'refused';
    }
  /** `as`: what was saved, which after a lost answer can be an earlier version of what stands in the fields. */
  | { name: 'saved'; id: string; late: boolean; username: string; as: Sent };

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
      for (const k of Object.keys(patch))
        if (k in next) delete next[k as keyof Taken];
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
      if (got) setTaken((t) => ({ ...got, username: t.username }));
    }, 250);
    return () => clearTimeout(t);
  }, [ask, mail, look]);

  const faults = useMemo(
    () =>
      Object.fromEntries(
        FACTS.map((f) => [
          f,
          own[f] ?? (f === 'phone' || f === 'email' ? taken[f] : null) ?? null,
        ]),
      ) as Record<Fact, Fault | null>,
    [own, taken],
  );
  const missing = [
    ...FACTS.filter((f) => faults[f]),
    ...(draft.offer ? [] : (['package'] as const)),
  ];

  /* A password is ready from the start and shown as soon as there is somebody to give it to. */
  const [made, setMade] = useState(newPassword);
  const [times, setTimes] = useState(0);
  const again = useCallback(() => {
    setMade(newPassword());
    setTimes((n) => n + 1);
  }, []);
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
  /** One key for this person until somebody is saved with it, whatever is corrected in between. */
  const [key, setKey] = useState(() => crypto.randomUUID());
  /** Tries nobody answered: one of them may have been saved. */
  const unheard = useRef<Sent[]>([]);
  const save = async () => {
    if (busy.current || missing.length || !draft.offer) return null;
    const parts = draft.terms();
    if (parts === undefined) return null;
    busy.current = true;
    const send = (x: Sent) =>
      port.save(key, x).catch((): Answer => ({ status: 'lost' }));
    let sent: Sent = {
      person: whole,
      chosen: !!person.username,
      offer: draft.offer,
      parts,
    };
    let late = false;
    setState({ name: 'saving' });
    let a = await send(sent);
    /* No answer: the same is asked again. If the first one was saved, this finds it. */
    for (const pause of [900, 2200]) {
      if (a.status !== 'lost') break;
      late = true;
      setState({ name: 'unsure' });
      await new Promise((r) => setTimeout(r, pause));
      a = await send(sent);
    }
    if (a.status === 'earlier')
      for (const x of unheard.current) {
        const b = await send(x);
        if (b.status !== 'ok') continue;
        a = b;
        sent = x;
        late = true;
        break;
      }
    if (a.status === 'lost') {
      unheard.current = [...unheard.current, sent];
      setState({ name: 'failed', why: 'none' });
    } else if (a.status === 'ok') {
      unheard.current = [];
      setMade(sent.person.password);
      setPerson({ ...sent.person, username: a.username });
      setState({
        name: 'saved',
        id: a.id,
        late,
        username: a.username,
        as: sent,
      });
      port.came();
    } else if (a.status === 'taken') {
      setTaken(a.taken);
      setLeft(new Set(FACTS));
      setState({ name: 'open' });
    } else {
      if (a.status === 'gone') draft.fresh();
      setState({ name: 'failed', why: a.status });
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
    unheard.current = [];
    setKey(crypto.randomUUID());
    setState({ name: 'open' });
  };

  return {
    person,
    whole,
    set,
    code,
    countries,
    faults,
    taken,
    /** The fault to say out loud now, if any. */
    said: (f: Fact) =>
      (faults[f] && !own[f]) || left.has(f) ? faults[f] : null,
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
    /** How many were made. */
    made: times,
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
