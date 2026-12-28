'use client';

/*
 * Giving a template to a client. The day being given stays in sight at the top, in its own light; the person is chosen
 * under it. When the draft exists, the same day is seen standing with the person it now belongs to.
 */
import { ArrowRight, Check, LockKeyhole, RotateCw, Search } from 'lucide-react';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { readNutritionAssignmentContext } from '../../app/(app)/food-library/actions';
import { assignNutritionTemplate } from '../../app/(app)/nutrition-template-actions';
import type { People, Person } from '../../lib/plan-discovery/library.server';
import type { PlanEntry } from '../../lib/plan-discovery/types';
import { discoveryCopy, num, type Locale } from './copy';
import { css, Face, firstName, wayOf } from './kit';
import { calm, GLIDE } from './move';
import { Plates } from './Row';
import { say } from './say';
import { Mark } from './signs';
import { readPeople } from './use-library';
import { Window } from './Window';

type Found =
  { words: string; page: number; people: People } | 'denied' | 'failed' | null;
type Standing = Awaited<ReturnType<typeof readNutritionAssignmentContext>>;
const byName = (person: Person | null) => person && firstName(person.name);

export function AssignWindow({
  workspaceId,
  entry,
  from,
  locale,
  onUsed,
  onClose,
}: {
  workspaceId: string;
  entry: PlanEntry;
  from: DOMRect | null;
  locale: Locale;
  onUsed: (entry: PlanEntry) => void;
  onClose: () => void;
}) {
  const c = discoveryCopy(locale);
  const t = say(locale);
  const id = useId();
  const version = entry.versions[0]!;
  const kcal = version.days[0]?.all.kcal ?? 0;
  const [words, setWords] = useState('');
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<Found>(null);
  const [at, setAt] = useState(0);
  const [person, setPerson] = useState<Person | null>(null);
  const [standing, setStanding] = useState<{ of: string; is: Standing } | null>(
    null,
  );
  const [state, setState] = useState<'choosing' | 'making' | 'failed' | 'done'>(
    'choosing',
  );
  const [plan, setPlan] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const list = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const people = found && typeof found !== 'string' ? found.people.list : [];
  const late =
    found === null ||
    (typeof found !== 'string' &&
      (found.words !== words || found.page !== page));

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        readPeople(workspaceId, words, page, controller.signal).then(
          (next) =>
            setFound((old) => ({
              words,
              page,
              people:
                page > 1 &&
                old &&
                typeof old !== 'string' &&
                old.words === words
                  ? {
                      more: next.more,
                      list: [
                        ...old.people.list,
                        ...next.list.filter(
                          (p) => !old.people.list.some((x) => x.id === p.id),
                        ),
                      ],
                    }
                  : next,
            })),
          (error: Error) => {
            if (!controller.signal.aborted)
              setFound(error.message === 'not_permitted' ? 'denied' : 'failed');
          },
        );
      },
      words ? 160 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [workspaceId, words, page, attempt]);
  useEffect(() => {
    if (!person) return;
    let live = true;
    readNutritionAssignmentContext({ workspaceId, clientId: person.id }).then(
      (is) => {
        if (live) setStanding({ of: person.id, is });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [workspaceId, person]);

  const show = useCallback((index: number) => {
    setAt(index);
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, []);
  const make = async () => {
    if (!person || state === 'making') return;
    // One press, one draft: the same client keeps the same key however often it is sent.
    const key = keys.current.get(person.id) ?? crypto.randomUUID();
    keys.current.set(person.id, key);
    setState('making');
    const request = {
      workspaceId,
      templateId: entry.id,
      clientId: person.id,
      version: version.version,
      operationKey: key,
    };
    const reply = await assignNutritionTemplate(request).catch(() => ({
      status: 'failed' as const,
    }));
    if (reply.status !== 'ok') return setState('failed');
    setPlan(reply.plan);
    setState('done');
    onUsed(entry);
  };
  const another = () => {
    if (person) keys.current.delete(person.id);
    setPerson(null);
    setStanding(null);
    setPlan(null);
    setState('choosing');
    requestAnimationFrame(() => field.current?.focus());
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (people.length)
        show(
          Math.min(
            people.length - 1,
            Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)),
          ),
        );
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const next = people[at];
      if (next && !late) {
        if (person?.id === next.id) void make();
        else {
          setPerson(next);
          setState('choosing');
        }
      }
    }
  };
  const has = person && standing?.of === person.id ? standing.is : null;
  const live = has?.active[locale] || has?.active.ar || has?.active.en;
  const done = state === 'done' && person && plan;
  // The window closes around what is left of it, and opens again for the next client, from whatever height it has now.
  const box = useRef<HTMLDivElement>(null);
  const tall = useRef(0);
  useLayoutEffect(() => {
    const node = box.current?.closest<HTMLElement>('.d3-window');
    if (!node) return;
    const was = tall.current;
    tall.current = node.offsetHeight;
    if (!was || Math.abs(was - tall.current) < 2 || calm()) return;
    node.animate(
      [
        { height: `${was}px`, overflow: 'hidden' },
        { height: `${tall.current}px`, overflow: 'hidden' },
      ],
      GLIDE,
    );
  }, [done]);
  return (
    <Window
      from={from}
      label={`${c.assign}: ${entry.name}`}
      close={t.close}
      onClose={onClose}
      className="d3-assign"
    >
      {(close) => (
        <div ref={box} data-done={done ? '' : undefined}>
          <header>
            {done ? (
              <span className="d3-given">
                <Face name={person.name} size={52} />
                <i aria-hidden>
                  <Check size={15} strokeWidth={3} />
                </i>
              </span>
            ) : (
              <Mark
                source="templates"
                name={entry.name}
                goal={entry.goal}
                size={44}
              />
            )}
            <div>
              {done ? (
                <h2 role="status">{t.ready(firstName(person.name))}</h2>
              ) : (
                <h2 className="d3-own" dir={wayOf(entry.name)}>
                  <bdi>{entry.name}</bdi>
                </h2>
              )}
              <p>
                {done ? (
                  <bdi>{entry.name}</bdi>
                ) : version.unreadable ? (
                  c.unreadableShort
                ) : (
                  <>
                    <b>
                      <bdi>{num(kcal)}</bdi>
                    </b>{' '}
                    {c.kcal} · {c.meals(version.days[0]!.meals)}
                  </>
                )}
              </p>
            </div>
          </header>
          {!version.unreadable && (
            <Plates version={version} max={Math.max(1, kcal)} locale={locale} />
          )}
          {done ? (
            <footer>
              <Link
                className="nt-go"
                data-first
                href={`/clients/${person.id}?workspace=${workspaceId}&tab=nutrition&plan=${plan}`}
              >
                {t.openDraft}
                <ArrowRight size={17} aria-hidden />
              </Link>
              <button type="button" className="nt-soft" onClick={another}>
                {t.another}
              </button>
              <button type="button" className="nt-plain" onClick={close}>
                {c.done}
              </button>
            </footer>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void make();
              }}
            >
              <label className="d3-who">
                <Search size={19} aria-hidden />
                <input
                  ref={field}
                  data-first
                  type="text"
                  dir="auto"
                  role="combobox"
                  aria-expanded
                  aria-controls={`${id}-list`}
                  aria-activedescendant={
                    people[at] ? `${id}-${people[at].id}` : undefined
                  }
                  aria-autocomplete="list"
                  aria-label={t.whoFor}
                  placeholder={t.whoFor}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={100}
                  value={words}
                  onChange={(e) => {
                    setWords(e.target.value);
                    setPage(1);
                    setAt(0);
                  }}
                  onKeyDown={onKey}
                />
              </label>
              <div
                className="d3-people"
                data-late={(late && found !== null) || undefined}
              >
                {found === null ? (
                  <div
                    role="status"
                    aria-label={c.loading}
                    className="d3-people-wait"
                  >
                    {[62, 48, 70, 54, 60].map((w, i) => (
                      <p key={i} style={css({ '--i': i, '--w': `${w}%` })}>
                        <u />
                        <u />
                      </p>
                    ))}
                  </div>
                ) : typeof found === 'string' ? (
                  <p className="d3-people-none" role="alert">
                    {found === 'denied' ? (
                      <LockKeyhole size={20} aria-hidden />
                    ) : null}
                    {found === 'denied' ? t.refused.denied : t.peopleFailed}
                    {found === 'failed' && (
                      <button
                        type="button"
                        onClick={() => {
                          setFound(null);
                          setAttempt(attempt + 1);
                        }}
                      >
                        <RotateCw size={15} aria-hidden />
                        {c.retry}
                      </button>
                    )}
                  </p>
                ) : !people.length ? (
                  <p className="d3-people-none" role="status">
                    {words ? t.nobodyCalled : t.nobodyYet}
                  </p>
                ) : null}
                <ul
                  ref={list}
                  id={`${id}-list`}
                  role="listbox"
                  aria-label={c.assign}
                >
                  {people.map((p, i) => (
                    <li
                      key={p.id}
                      id={`${id}-${p.id}`}
                      role="option"
                      aria-selected={person?.id === p.id}
                      data-at={i === at || undefined}
                      onPointerMove={() => i !== at && setAt(i)}
                      onClick={() => {
                        setAt(i);
                        setPerson(p);
                        setState('choosing');
                        field.current?.focus({ preventScroll: true });
                      }}
                    >
                      <Face name={p.name} size={36} />
                      <span>
                        <b className="d3-own" dir={wayOf(p.name)}>
                          <bdi>{p.name}</bdi>
                        </b>
                        {p.code && (
                          <small>
                            <bdi>{p.code}</bdi>
                          </small>
                        )}
                      </span>
                      <i aria-hidden>
                        <Check size={15} strokeWidth={3} />
                      </i>
                    </li>
                  ))}
                </ul>
                {typeof found !== 'string' && found?.people.more && (
                  <button
                    type="button"
                    className="d3-more"
                    disabled={late}
                    onClick={() => setPage(page + 1)}
                  >
                    {t.moreClients}
                  </button>
                )}
              </div>
              <footer>
                <p role="status">
                  {state === 'failed' ? (
                    <strong>{t.draftFailed}</strong>
                  ) : !person ? (
                    c.copyOfTemplate
                  ) : has ? (
                    <>
                      {has.delivered ? t.live(live ?? null) : t.noneLive}
                      {has.drafts > 0 && ` ${t.hasDrafts(has.drafts)}`}
                    </>
                  ) : (
                    c.copyOfTemplate
                  )}
                </p>
                <button
                  type="submit"
                  className="nt-go"
                  disabled={!person || state === 'making'}
                  aria-busy={state === 'making' || undefined}
                >
                  {state === 'making'
                    ? t.making
                    : person
                      ? t.makeFor(byName(person)!)
                      : t.chooseWho}
                </button>
              </footer>
            </form>
          )}
        </div>
      )}
    </Window>
  );
}
