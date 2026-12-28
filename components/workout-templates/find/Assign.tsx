'use client';

/* One client, then what is copied and what is not, then the draft. */
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Lock,
  Search,
  X,
} from 'lucide-react';
import { Dialog } from 'radix-ui';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { fold } from '../../../lib/exercise-catalog/search';
import type { Api, Person, PersonNow } from './api';
import './assign.css';
import type { Words } from './words';
import type { Locale, Program } from './program';

type Step =
  | { at: 'who' }
  | { at: 'check'; who: Person; now: PersonNow | null | 'failed'; key: string }
  | { at: 'done'; who: Person; draft: string; title: string };

export function Assign({
  p,
  l,
  t,
  api,
  draftHref,
  onLeave,
  onClose,
}: {
  p: Program;
  l: Locale;
  t: Words;
  api: Api;
  draftHref: (client: string, draft: string) => string;
  onLeave: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>({ at: 'who' });
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<Person[] | null | 'failed'>(null);
  const [title, setTitle] = useState(p.title.slice(0, 120));
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [again, setAgain] = useState(0);
  const [more, setMore] = useState<{ page: number; busy: boolean } | null>(
    null,
  );
  const box = useRef<HTMLDivElement>(null);
  const asked = useRef(0);
  /** Where the focus was, and goes back to. */
  const before = useRef<HTMLElement | null>(null);
  useEffect(() => {
    before.current = document.querySelector<HTMLElement>('[data-assign]');
  }, []);

  useEffect(() => {
    const mine = ++asked.current;
    const at = setTimeout(
      () =>
        void api.people(q, 1).then((r) => {
          if (mine !== asked.current) return;
          setPeople(r?.list ?? 'failed');
          setMore(r?.more ? { page: 1, busy: false } : null);
        }),
      q ? 200 : 0,
    );
    return () => clearTimeout(at);
  }, [q, api, again]);
  useEffect(() => {
    if (step.at !== 'who')
      box.current
        ?.querySelector<HTMLElement>('[data-first]')
        ?.focus({ preventScroll: true });
  }, [step.at]);

  const next = async () => {
    if (!more || more.busy) return;
    const mine = asked.current;
    setMore({ ...more, busy: true });
    const r = await api.people(q, more.page + 1);
    if (mine !== asked.current) return;
    if (!r) return setMore({ ...more, busy: false });
    setPeople((was) => [
      ...(Array.isArray(was) ? was : []),
      ...r.list.filter(
        (x) => !Array.isArray(was) || !was.some((y) => y.id === x.id),
      ),
    ]);
    setMore(r.more ? { page: more.page + 1, busy: false } : null);
  };
  const read = async (who: Person, key: string) => {
    setStep({ at: 'check', who, now: null, key });
    const now = await api.person(who.id);
    setStep((s) =>
      s.at === 'check' && s.who.id === who.id
        ? { ...s, now: now ?? 'failed' }
        : s,
    );
  };
  const choose = (who: Person) => {
    setState('idle');
    setTitle(p.title.slice(0, 120));
    /* One key for this client: trying again goes on with the same draft. */
    void read(who, crypto.randomUUID());
  };
  const create = async () => {
    if (step.at !== 'check' || state === 'busy' || !title.trim()) return;
    setState('busy');
    const draft = await api.assign({
      template: p.id,
      client: step.who.id,
      title: title.trim(),
      key: step.key,
    });
    if (!draft) return setState('failed');
    setState('idle');
    setStep({ at: 'done', who: step.who, draft, title: title.trim() });
  };
  const now =
    step.at === 'check' && step.now && step.now !== 'failed' ? step.now : null;
  const same =
    !!now && [now.now, ...now.others].some((s) => s && fold(s) === fold(title));
  const gone = [
    ...new Set(
      p.days.flatMap((d) => d.exs.filter((x) => x.gone).map((x) => x.name)),
    ),
  ];
  const empty = p.empty.map((i) => p.days[i]!.title || t.day(i + 1));
  const Into = l === 'ar' ? ChevronLeft : ChevronRight;

  return (
    <Dialog.Root open onOpenChange={(o) => !o && state !== 'busy' && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="sp-veil" />
        <Dialog.Content
          className="sp-window sp-assign"
          lang={l}
          ref={box}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            box.current?.querySelector<HTMLElement>('.sp-find input')?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            before.current?.focus({ preventScroll: true });
          }}
          onKeyDown={(e) => {
            if (
              step.at !== 'who' ||
              !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)
            )
              return;
            const list = [
              ...(box.current?.querySelectorAll<HTMLElement>(
                '.sp-people li button',
              ) ?? []),
            ];
            const i = list.indexOf(e.target as HTMLElement);
            if (e.key === 'Enter') {
              if ((e.target as HTMLElement).tagName !== 'INPUT') return;
              e.preventDefault();
              if (q) list[0]?.click();
              return;
            }
            e.preventDefault();
            if (e.key === 'ArrowUp' && i <= 0)
              box.current
                ?.querySelector<HTMLElement>('.sp-find input')
                ?.focus();
            else list[i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
          }}
        >
          <header>
            <Dialog.Title>
              {step.at === 'who' ? (
                t.who
              ) : step.at === 'check' ? (
                <bdi>{step.who.name}</bdi>
              ) : (
                t.doneTitle
              )}
            </Dialog.Title>
            <Dialog.Close
              className="sp-icon"
              aria-label={t.close}
              disabled={state === 'busy'}
            >
              <X size={19} aria-hidden />
            </Dialog.Close>
          </header>

          {step.at === 'who' ? (
            <>
              <p className="sp-what">
                {t.theTemplate} <bdi>{p.title}</bdi>
              </p>
              <label className="sp-find">
                <Search size={18} aria-hidden />
                <input
                  value={q}
                  dir={q ? 'auto' : undefined}
                  maxLength={100}
                  placeholder={t.whoFind}
                  aria-label={t.whoFind}
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>
              <div className="sp-people" aria-live="polite" aria-busy={!people}>
                {people === 'failed' ? (
                  <p className="sp-warn">
                    <CircleAlert size={17} aria-hidden />
                    {t.whoFail}
                    <button
                      type="button"
                      className="sp-link"
                      onClick={() => {
                        setPeople(null);
                        setAgain((n) => n + 1);
                      }}
                    >
                      {t.again}
                    </button>
                  </p>
                ) : !people ? null : !people.length ? (
                  <p>{t.whoNone}</p>
                ) : (
                  <ul>
                    {people.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => choose(c)}>
                          <bdi>{c.name}</bdi>
                          <span dir="ltr">{c.code}</span>
                          <Into size={17} aria-hidden />
                        </button>
                      </li>
                    ))}
                    {more && (
                      <li>
                        <button
                          type="button"
                          disabled={more.busy}
                          onClick={() => void next()}
                        >
                          <bdi>{t.morePeople}</bdi>
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            </>
          ) : step.at === 'check' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <div className="sp-now">
                {step.now === 'failed' ? (
                  <p className="sp-warn">
                    <CircleAlert size={17} aria-hidden />
                    {t.whoFail}
                    <button
                      type="button"
                      className="sp-link"
                      onClick={() => void read(step.who, step.key)}
                    >
                      {t.again}
                    </button>
                  </p>
                ) : now ? (
                  <>
                    <p>
                      {now.now === null
                        ? t.nowNone
                        : t.nowOn(now.now || t.unnamed)}
                    </p>
                    {now.others.length ? (
                      <p>
                        {t.others(
                          now.others
                            .map((s) => s || t.unnamed)
                            .join(l === 'ar' ? '، ' : ', '),
                        )}
                      </p>
                    ) : null}
                    <p>{t.coach(now.coach)}</p>
                  </>
                ) : (
                  <i aria-hidden />
                )}
              </div>
              <div className="sp-border">
                <section>
                  <h3>{t.theTemplate}</h3>
                  <b>
                    <bdi>{p.title}</bdi>
                  </b>
                  <Strip p={p} />
                  <p>
                    <Lock size={15} aria-hidden />
                    {t.stays(p.version)}
                  </p>
                </section>
                <ArrowRight size={20} aria-hidden className="sp-flip" />
                <section data-new-plan>
                  <h3>{t.theDraft}</h3>
                  <label>
                    <span className="sr-only">{t.draftName}</span>
                    <input
                      value={title}
                      dir="auto"
                      maxLength={120}
                      data-first
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>
                  <Strip p={p} />
                  <p>{t.private}</p>
                </section>
              </div>
              <p className="sp-later">{t.later}</p>
              {same ? (
                <p className="sp-warn">
                  <CircleAlert size={17} aria-hidden />
                  {t.same}
                </p>
              ) : null}
              {gone.length ? (
                <p className="sp-warn">
                  <CircleAlert size={17} aria-hidden />
                  {t.goneSay(gone.join(l === 'ar' ? '، ' : ', '))}
                </p>
              ) : null}
              {empty.length ? (
                <p className="sp-warn">
                  <CircleAlert size={17} aria-hidden />
                  {t.willBlock(empty.join(l === 'ar' ? '، ' : ', '))}
                </p>
              ) : null}
              {state === 'failed' ? (
                <p className="sp-warn" data-bad role="alert">
                  <CircleAlert size={17} aria-hidden />
                  {t.createFail}
                </p>
              ) : null}
              <div className="sp-window-do">
                <button
                  type="button"
                  className="sp-soft"
                  disabled={state === 'busy'}
                  onClick={() => setStep({ at: 'who' })}
                >
                  {t.change}
                </button>
                <button
                  type="submit"
                  className="sp-go"
                  disabled={
                    state === 'busy' ||
                    !title.trim() ||
                    !step.now ||
                    gone.length > 0
                  }
                >
                  {state === 'busy'
                    ? t.creating
                    : state === 'failed'
                      ? t.again
                      : t.create}
                </button>
              </div>
            </form>
          ) : (
            <div className="sp-done">
              <span>
                <Check size={26} aria-hidden />
              </span>
              <p role="status">{t.doneSay(step.who.name, step.title)}</p>
              <p>{t.private}</p>
              <div className="sp-window-do">
                <button
                  type="button"
                  className="sp-soft"
                  onClick={() => {
                    setQ('');
                    setStep({ at: 'who' });
                  }}
                >
                  {t.another}
                </button>
                <Link
                  className="sp-go"
                  data-first
                  href={draftHref(step.who.id, step.draft)}
                  onClick={onLeave}
                >
                  {t.openDraft}
                </Link>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
const Strip = ({ p }: { p: Program }) => (
  <span className="sp-mini" aria-hidden>
    {p.days.slice(0, 7).map((d, i) => (
      <i key={i} data-rest={!d.exs.length || undefined}>
        {d.exs.map((x) => (
          <b key={x.key} style={{ flexGrow: Math.max(1, x.sets) }} />
        ))}
      </i>
    ))}
  </span>
);
