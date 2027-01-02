'use client';

import { pageKeyAllowed } from '../po/deck/pageKeys';

/** What came back. Everyone together first, each standing at their own answer; then one person, read like a page about them. */
import { ArrowDown, ArrowRight, ArrowUp, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { kindOf } from '../../lib/forms/engine/kinds';
import { placeForm } from '../../lib/forms/engine/tree';
import type { StaffFormQuestion } from '../../lib/forms/staff-contracts';
import {
  ago,
  clientsCount,
  count,
  dayMonth,
  friendly,
  midway,
  type Lang,
} from '../../lib/forms-studio/dates';
import type { StudioForm } from '../../lib/forms-studio/model';
import {
  answerText,
  applicable,
  duration,
  plainAnswer,
  type Entry,
  type Standout,
} from '../../lib/forms-studio/review';
import { latestAnswers } from '../../lib/forms-studio/yield';
import { SILENT, unreadOf, useAnswers, type Person } from './shared/answers';
import { layerOpen, typingIn, useKeydown, usePhone } from './shared/kit';
import { useStudio, useWords } from './shared/studio';
import { FAMILY, Glyph } from './glyphs';
import { LitText } from './Lit';
import { settle, travel } from './move';
import { loudest, said, valueOf, why } from './read';
import { unitOf } from './saying';
import { wordsOf } from './Strand';
import { Btn, Face, Icon, Tip } from './ui';

function NotOpened({ onRetry }: { onRetry: () => void }) {
  const { ar } = useWords();
  return (
    <section className="fr-card fr-an-none" role="alert">
      <h2>{ar ? 'الردود ما فتحتش' : 'The replies did not open'}</h2>
      <p>
        {ar
          ? 'ردود عملائك في أمان. غالبًا النت فصل لحظة.'
          : 'Your replies are safe. The connection probably dropped for a moment.'}
      </p>
      <Btn look="main" onClick={onRetry}>
        {ar ? 'جرّب تاني' : 'Try again'}
      </Btn>
    </section>
  );
}
function Opening() {
  const { ar } = useWords();
  return (
    <section
      className="fr-card fr-lb-list fr-lb-wait"
      role="status"
      aria-label={ar ? 'بيفتح الردود' : 'Opening the replies'}
    >
      {[7, 10, 8].map((n, r) => (
        <div key={r} className="fr-lb-row">
          <div className="fr-lb-name">
            <i style={{ inlineSize: 150 - r * 14 }} />
            <i style={{ inlineSize: 230 - r * 20 }} />
          </div>
          <div className="fr-st" aria-hidden>
            {Array.from({ length: n }, (_, i) => (
              <u key={i} style={{ animationDelay: `${(i + r * 3) * 60}ms` }} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

export function Answers({
  form,
  onPublish,
}: {
  form: StudioForm;
  onPublish: () => void;
}) {
  const { ar, replies, retryReplies } = useStudio();
  const phone = usePhone();
  const a = useAnswers(form);
  /** Replies read one after another, so one undo gives all of them back. */
  const run = useRef<Run | null>(null);
  const read = (ids: string[], who: string): Run | null => {
    const at = performance.now(),
      before = run.current;
    // A second press before this reply has been on screen is a slip, not a read.
    if (before && at - before.at < 420) return null;
    return (run.current =
      before && at - before.at < 5200
        ? { ...before, ids: [...before.ids, ...ids], n: before.n + 1, at }
        : { ids, n: 1, who, at });
  };
  if (replies === 'error') return <NotOpened onRetry={retryReplies} />;
  if (replies === 'loading') return <Opening />;
  if (!a.queue.length)
    return (
      <section className="fr-card fr-an-none">
        <span aria-hidden>
          <Glyph kind="long" size={40} />
          <Glyph kind="scale" size={54} value={{ part: 0.7 }} />
          <Glyph kind="yesNo" size={40} />
        </span>
        <h2>
          {form.live
            ? ar
              ? 'لسه محدش جاوب'
              : 'Nobody has answered yet'
            : ar
              ? 'الردود هتيجي هنا'
              : 'Replies will arrive here'}
        </h2>
        <p>
          {form.live
            ? ar
              ? 'أول ما عميل يجاوب، هتلاقي رده هنا.'
              : 'As soon as a client answers, you will read it here.'
            : ar
              ? 'انشرها الأول عشان توصل لعملائك.'
              : 'Publish it first so it can reach your clients.'}
        </p>
        {!form.live ? (
          <Btn look="main" onClick={onPublish}>
            {ar ? 'انشر' : 'Publish'}
          </Btn>
        ) : null}
      </section>
    );
  return (
    <div className="fr-an" data-one={a.now ? '' : undefined}>
      {phone && a.now ? null : <People a={a} />}
      <div className="fr-an-main">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={a.now?.client.id ?? 'all'}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.08 } }}
            transition={{ ...travel, opacity: { duration: 0.16 } }}
          >
            {a.now ? (
              <Reader a={a} now={a.now} onRead={read} />
            ) : (
              <Everyone form={form} a={a} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
type A = ReturnType<typeof useAnswers>;
/** `n` is how many people were read. */
type Run = { ids: string[]; n: number; who: string; at: number };

const many = (n: number) => n.toLocaleString('en-US');
function People({ a }: { a: A }) {
  const { ar, lang, today, tally, more } = useStudio();
  const list = useRef<HTMLElement>(null);
  const id = a.now?.client.id ?? null;
  // Going through replies with the keyboard brings the focus along.
  useEffect(() => {
    const el = list.current;
    if (!el?.contains(document.activeElement)) return;
    el.querySelector<HTMLElement>('[aria-current]')?.focus({
      preventScroll: true,
    });
    el.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [id]);
  const names = {
    new: ar ? 'لسه ما قريتهمش' : 'To read',
    missed: ar ? 'فاتهم' : 'Missed it',
    waiting: ar ? 'لسه بيجاوبوا' : 'Still answering',
    seen: ar ? 'قريتهم' : 'Read',
  };
  return (
    <nav
      ref={list}
      className="fr-an-people fr-card"
      aria-label={ar ? 'العملاء' : 'Clients'}
    >
      <button
        type="button"
        className="fr-an-all"
        aria-current={!a.now || undefined}
        onClick={() => a.show(null)}
      >
        {!a.now ? (
          <motion.i
            layoutId="an-on"
            className="fr-an-on"
            transition={travel}
            aria-hidden
          />
        ) : null}
        <span className="fr-faces" aria-hidden>
          {a.queue.slice(0, 3).map((p) => (
            <Face
              key={p.client.id}
              name={p.client.name[lang]}
              seed={p.client.id}
              size={26}
            />
          ))}
        </span>
        <b>{ar ? 'كلهم مع بعض' : 'Everyone together'}</b>
      </button>
      {(['new', 'missed', 'waiting', 'seen'] as const).map((s) => {
        const rows = a.queue.filter((p) => p.state === s);
        return rows.length ? (
          <section key={s}>
            <h3 aria-level={2}>
              {names[s]} <em>{many(tally?.[s] ?? rows.length)}</em>
            </h3>
            {rows.map((p) => (
              <button
                key={p.client.id}
                type="button"
                className="fr-an-one"
                aria-current={p === a.now || undefined}
                onClick={() => a.show(p.client.id)}
              >
                {p === a.now ? (
                  <motion.i
                    layoutId="an-on"
                    className="fr-an-on"
                    transition={travel}
                    aria-hidden
                  />
                ) : null}
                <Face name={p.client.name[lang]} seed={p.client.id} size={34} />
                <span>
                  <bdi>{p.client.name[lang]}</bdi>
                  <small>
                    {p.last.answeredOn
                      ? ago(p.last.answeredOn, today, lang)
                      : `${ar ? 'آخر يوم' : 'Due'} ${friendly(p.last.dueOn, today, lang)}`}
                  </small>
                </span>
                {s === 'new' ? <i className="fr-an-dot" aria-hidden /> : null}
              </button>
            ))}
          </section>
        ) : null;
      })}
      {more ? (
        <div className="fr-an-more">
          <Btn
            onClick={more.load}
            disabled={more.state === 'loading'}
            aria-busy={more.state === 'loading' || undefined}
          >
            {more.state === 'loading'
              ? ar
                ? 'بيجيب الباقي'
                : 'Getting more'
              : more.state === 'error'
                ? ar
                  ? 'ما وصلش، جرّب تاني'
                  : 'That did not arrive, try again'
                : ar
                  ? 'هات عملاء كمان'
                  : 'More clients'}
          </Btn>
          <small>
            {ar
              ? `${a.queue.length} من ${many(tally?.total ?? a.queue.length)}`
              : `${a.queue.length} of ${many(tally?.total ?? a.queue.length)}`}
          </small>
        </div>
      ) : null}
    </nav>
  );
}

/* ── everyone ── */
function Everyone({ form, a }: { form: StudioForm; a: A }) {
  const { ar, lang, entries, personOf, askedIn, tally, more } = useStudio();
  const latest = useMemo(
    () => latestAnswers(entries, form.draft.id),
    [entries, form.draft.id],
  );
  // Each reply is judged by its own version: an old one was never asked a question added since.
  const met = useMemo(
    () =>
      new Map(
        latest.map((e) => [
          e.id,
          applicable(
            askedIn(e)?.questions ?? (form.live ?? form.draft).questions,
            e.answers,
          ),
        ]),
      ),
    [latest, askedIn, form],
  );
  const asked = useMemo(
    () =>
      placeForm({ ...(form.live ?? form.draft) })
        .map((s) => ({
          ...s,
          items: s.items.filter((i) => !SILENT.has(i.question.type)),
        }))
        .filter((s) => s.items.length),
    [form],
  );
  const [on, setOn] = useState<string | null>(null);
  // While only some of them are here, the heading says so: an average of some is not the average of all.
  const part =
    more && tally
      ? ar
        ? `${latest.length} عميل من ${many(tally.total)}`
        : `${latest.length} of ${many(tally.total)} clients`
      : null;
  return (
    <section className="fr-ev fr-card" onPointerLeave={() => setOn(null)}>
      <header>
        <h2>
          {part
            ? ar
              ? `آخر رد من ${part}`
              : `The latest reply from ${part}`
            : ar
              ? 'آخر رد من كل واحد'
              : 'The latest reply from each'}
        </h2>
        <p>
          {on
            ? personOf(on)?.name[lang]
            : ar
              ? `${part ? '' : `${clientsCount(latest.length, lang)}، `}اختار أي حد تشوف إجاباته كلها`
              : `${part ? '' : `${clientsCount(latest.length, lang)}. `}Point at someone to follow all their answers`}
        </p>
      </header>
      {asked.map((s) => (
        <div key={s.id} className="fr-ev-part">
          {s.items.map(({ question: q, depth }) => {
            const reached = latest.filter((e) => met.get(e.id)!.has(q.id));
            return (
              <div
                key={q.id}
                className="fr-ev-q"
                data-f={FAMILY[kindOf(q).id]}
                data-sub={depth > 0 || undefined}
              >
                <Glyph kind={kindOf(q).id} size={28} />
                <p>
                  <LitText text={wordsOf(q, lang)} kind={kindOf(q).id} />
                </p>
                <Spread
                  q={q}
                  list={reached.flatMap((e) => {
                    const client = personOf(e.clientId);
                    return client ? [{ e, client }] : [];
                  })}
                  on={on}
                  onOver={setOn}
                  onPick={(id) => a.show(id, false)}
                />
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
/** Past this many, faces on one line would cover each other. */
const MANY = 24;
/** A number on the line with its unit. At its ends a time is read like a clock. */
function read(q: StaffFormQuestion, n: number, lang: Lang, end = false) {
  if (kindOf(q).id === 'duration')
    return end
      ? `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, '0')}`
      : duration(Math.round(n / 5) * 5, lang);
  const unit = unitOf(q.unit, lang);
  return `${Math.round(n * 10) / 10}${unit ? ` ${unit}` : ''}`;
}
type Seat = { e: Entry; client: Person['client'] };
/** People standing where their answer is. */
function Spread({
  q,
  list,
  on,
  onOver,
  onPick,
}: {
  q: StaffFormQuestion;
  list: Seat[];
  on: string | null;
  onOver: (id: string | null) => void;
  onPick: (id: string) => void;
}) {
  const { ar, lang } = useWords();
  const kind = kindOf(q).id;
  const got = list.filter(({ e }) => {
    const v = e.answers[q.id];
    return v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
  });
  const face = ({ e, client }: Seat, style?: React.CSSProperties) => (
    <Tip
      key={client.id}
      label={
        <>
          <bdi>{client.name[lang]}</bdi>{' '}
          {said(q, e.answers[q.id], lang)?.slice(0, 90)}
        </>
      }
    >
      <button
        type="button"
        className="fr-ev-face"
        style={style}
        data-on={on === client.id || undefined}
        data-dim={(on && on !== client.id) || undefined}
        aria-label={`${client.name[lang]}: ${said(q, e.answers[q.id], lang)}`}
        onPointerEnter={() => onOver(client.id)}
        onFocus={() => onOver(client.id)}
        onClick={() => onPick(client.id)}
      >
        <Face name={client.name[lang]} seed={client.id} size={26} />
      </button>
    </Tip>
  );
  if (!got.length)
    return (
      <span className="fr-ev-none">
        {list.length
          ? ar
            ? 'محدش جاوب'
            : 'No answers'
          : ar
            ? 'ما اتسألش لحد'
            : 'Nobody was asked'}
      </span>
    );
  const nums = got.map(({ e }) => Number(e.answers[q.id]));
  if (
    [
      'scale',
      'days',
      'duration',
      'weight',
      'measure',
      'number',
      'height',
      'meals',
    ].includes(kind) &&
    nums.every(Number.isFinite)
  ) {
    const seen = [Math.min(...nums), Math.max(...nums)] as const;
    const lo =
        kind === 'scale'
          ? (q.validation?.min ?? 0)
          : kind === 'days'
            ? Number(q.choices?.[0] ?? 0)
            : seen[0],
      hi =
        kind === 'scale'
          ? (q.validation?.max ?? 10)
          : kind === 'days'
            ? Number(q.choices?.at(-1) ?? 7)
            : Math.max(seen[1], seen[0] + 1);
    // Too many to stand side by side: neighbours are counted together, and only somebody alone keeps their face.
    // Where only a few answers are possible each keeps its own place, with its name under it.
    const few =
      kind !== 'number' &&
      kind !== 'weight' &&
      nums.every(Number.isInteger) &&
      hi - lo <= 12;
    const slots = few ? hi - lo : 12;
    const step = got.length > MANY ? (hi - lo) / slots : 0;
    if (step) {
      const near = new Map<number, Seat[]>();
      for (const s of got) {
        const k = Math.round((Number(s.e.answers[q.id]) - lo) / step);
        const list = near.get(k);
        if (list) list.push(s);
        else near.set(k, [s]);
      }
      const mean = nums.reduce((x, y) => x + y, 0) / nums.length;
      const most = Math.max(...[...near.values()].map((l) => l.length));
      return (
        <div className="fr-ev-run">
          <small dir={ar ? 'rtl' : 'ltr'}>{read(q, lo, lang, true)}</small>
          <div dir="ltr" className="fr-ev-line" data-few={few || undefined}>
            <i
              style={{
                insetInlineStart: `calc(13px + (100% - 26px) * ${(mean - lo) / (hi - lo)})`,
              }}
            >
              <b dir={ar ? 'rtl' : 'ltr'}>
                {ar ? 'المتوسط' : 'average'} {read(q, mean, lang)}
              </b>
            </i>
            {[...near].map(([k, seats]) => {
              const at = {
                insetInlineStart: `calc((100% - 26px) * ${Math.max(0, Math.min(1, k / slots))})`,
              };
              if (seats.length === 1) return face(seats[0]!, at);
              const all = seats.map((s) => Number(s.e.answers[q.id]));
              const from = read(q, Math.min(...all), lang);
              const to = read(q, Math.max(...all), lang);
              return (
                <Tip
                  key={k}
                  label={`${clientsCount(seats.length, lang)}، ${from === to ? from : ar ? `من ${from} لـ ${to}` : `${from} to ${to}`}`.replace(
                    '،',
                    ar ? '،' : ',',
                  )}
                >
                  <em
                    className="fr-ev-near"
                    data-on={
                      (on && seats.some((s) => s.client.id === on)) || undefined
                    }
                    style={
                      {
                        ...at,
                        '--full': seats.length / most,
                      } as React.CSSProperties
                    }
                  >
                    {seats.length}
                    {few ? <small aria-hidden>{to}</small> : null}
                  </em>
                </Tip>
              );
            })}
          </div>
          <small dir={ar ? 'rtl' : 'ltr'}>{read(q, hi, lang, true)}</small>
        </div>
      );
    }
    // Same answer, same place: they stand close together around it, never beside it.
    const piles = new Map<number, number>();
    for (const n of nums) piles.set(n, (piles.get(n) ?? 0) + 1);
    const met = new Map<number, number>();
    const mean = nums.reduce((x, y) => x + y, 0) / nums.length;
    return (
      <div className="fr-ev-run">
        <small dir={ar ? 'rtl' : 'ltr'}>{read(q, lo, lang, true)}</small>
        <div dir="ltr" className="fr-ev-line">
          <i
            style={{
              insetInlineStart: `calc(13px + (100% - 26px) * ${(mean - lo) / (hi - lo)})`,
            }}
          >
            <b dir={ar ? 'rtl' : 'ltr'}>
              {ar ? 'المتوسط' : 'average'} {read(q, mean, lang)}
            </b>
          </i>
          {[...got]
            .sort(
              (x, y) => Number(x.e.answers[q.id]) - Number(y.e.answers[q.id]),
            )
            .map((s) => {
              const v = Number(s.e.answers[q.id]),
                part = Math.max(0, Math.min(1, (v - lo) / (hi - lo))),
                n = piles.get(v)!,
                up = met.get(v) ?? 0;
              met.set(v, up + 1);
              // Up to four stand there themselves. A crowd is three of them and a number.
              const crowd = n > 4,
                seats = crowd ? 4 : n,
                spot = (k: number) =>
                  `calc((100% - 26px) * ${part} + ${((k - (seats - 1) / 2) * 11).toFixed(1)}px)`;
              if (crowd && up > 3) return null;
              if (crowd && up === 3)
                return (
                  <em
                    key={`n${v}`}
                    className="fr-ev-more"
                    style={{ insetInlineStart: spot(3) }}
                  >
                    +{n - 3}
                  </em>
                );
              return face(s, { insetInlineStart: spot(up), zIndex: 20 - up });
            })}
        </div>
        <small dir={ar ? 'rtl' : 'ltr'}>{read(q, hi, lang, true)}</small>
      </div>
    );
  }
  if (q.type === 'longText' || kind === 'short') {
    return (
      <div className="fr-ev-said">
        {got.slice(0, 2).map((s) => (
          <button
            key={s.client.id}
            type="button"
            onPointerEnter={() => onOver(s.client.id)}
            onClick={() => onPick(s.client.id)}
          >
            <Face name={s.client.name[lang]} seed={s.client.id} size={26} />
            <q>{answerText(q, s.e.answers[q.id], lang)}</q>
          </button>
        ))}
        {got.length > 2 ? (
          <small>
            {ar ? 'و' : ''}
            {count(
              got.length - 2,
              lang,
              ['more wrote', 'more wrote'],
              ['واحد كمان كتب', 'اتنين كمان كتبوا', 'كمان كتبوا', 'كمان كتبوا'],
            )}
          </small>
        ) : null}
      </div>
    );
  }
  const by = new Map<string, Seat[]>();
  for (const s of got)
    // People who gave the same answer stand together, whatever note they added.
    for (const v of [plainAnswer(s.e.answers[q.id])].flat()) {
      const t =
        answerText(q, v as string, lang) ??
        answerText(q, s.e.answers[q.id], lang) ??
        '';
      by.set(t, [...(by.get(t) ?? []), s]);
    }
  return (
    <div className="fr-ev-groups">
      {[...by]
        .sort((x, y) => y[1].length - x[1].length)
        .slice(0, 4)
        .map(([t, seats]) => (
          <span key={t}>
            <b>{t}</b>
            <span className="fr-faces">
              {seats.slice(0, 9).map((s) => face(s))}
            </span>
            {seats.length > 9 ? <small>+{seats.length - 9}</small> : null}
          </span>
        ))}
    </div>
  );
}

/* ── one person ── */
function Reader({
  a,
  now,
  onRead,
}: {
  a: A;
  now: Person;
  onRead: (ids: string[], who: string) => Run | null;
}) {
  const { ar, lang, today, say, markSeen, story, retryStory } = useStudio();
  const phone = usePhone();
  const { last } = now;
  const before = now.entries.slice(0, -1).findLast((e) => e.answeredOn);
  const base = last.answeredOn ? last : before;
  /** Named so far, and not here yet: nobody has read what is not on the page. */
  const closed = base?.brief === true;
  const shown = useMemo(
    () => (base ? applicable(a.asked, base.answers) : new Set<string>()),
    [a.asked, base],
  );
  const past =
    base === before
      ? now.entries
          .slice(0, now.entries.indexOf(base!))
          .findLast((e) => e.answeredOn)
      : before;
  const loud = useMemo(
    () => (base ? loudest(a.asked, base, past) : []),
    [a.asked, base, past],
  );
  const top = loud.filter((s) => past || s.why !== 'opened').slice(0, 4);
  const rest = placeForm({
    questions: [...a.asked],
    sections: [...new Set(a.asked.map((q) => q.sectionId))].map((id) => ({
      id,
      title: { ar: '', en: '' },
    })),
  } as never)
    .map((s) => ({
      id: s.id,
      items: s.items
        .map((i) => i.question)
        .filter(
          (q) =>
            shown.has(q.id) &&
            !SILENT.has(q.type) &&
            !top.some((t) => t.questionId === q.id) &&
            !q.when?.conditions.some((c) =>
              top.some((t) => t.questionId === c.questionId),
            ),
        ),
    }))
    .filter((s) => s.items.length);
  const read = () => {
    const all =
      now.state === 'new' && !closed
        ? onRead(unreadOf(now), now.client.id)
        : null;
    if (!all) return;
    const next = a.done(),
      { n } = all;
    say(
      !next && a.left <= 1
        ? ar
          ? 'خلصت كل الردود'
          : 'That was the last one'
        : n > 1
          ? ar
            ? `قريت ${count(n, lang, ['', ''], ['رد', 'ردّين', 'ردود', 'رد'])}`
            : `Read ${n} replies`
          : ar
            ? `قريت رد ${now.client.name.ar}`
            : `Read ${now.client.name.en}`,
      {
        undo: () => {
          markSeen(all.ids, false);
          a.show(all.who);
          window.setTimeout(
            () =>
              document
                .querySelector<HTMLElement>('.fr-rd-do .fr-main')
                ?.focus({ preventScroll: true }),
            80,
          );
        },
      },
    );
  };
  useKeydown((e) => {
    if (
      e.defaultPrevented ||
      typingIn(e.target) ||
      layerOpen() ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    if (e.repeat || e.isComposing || e.keyCode === 229 || e.shiftKey) return;
    if ((e.code === 'KeyJ' || e.code === 'KeyK') && !pageKeyAllowed(e)) return;
    if (e.key === 'ArrowDown' || e.code === 'KeyJ') {
      e.preventDefault();
      a.step(1);
    } else if (e.key === 'ArrowUp' || e.code === 'KeyK') {
      e.preventDefault();
      a.step(-1);
    } else if (
      e.key === 'Enter' &&
      now.state === 'new' &&
      !(e.target as HTMLElement).closest('button')
    ) {
      e.preventDefault();
      read();
    }
  });
  return (
    <article className="fr-rd">
      <header>
        {phone ? (
          <Icon
            label={ar ? 'كل الردود' : 'All replies'}
            onClick={() => a.show(null)}
          >
            <ArrowRight size={19} className="fr-flip" />
          </Icon>
        ) : null}
        <Face name={now.client.name[lang]} seed={now.client.id} size={52} />
        <div>
          <h2>
            <bdi>{now.client.name[lang]}</bdi>
          </h2>
          <p>
            {last.answeredOn
              ? `${ar ? 'ردّ' : 'Replied'} ${midway(friendly(last.answeredOn, today, lang))}`
              : last.state === 'missed'
                ? ar
                  ? 'ما ردّش المرة دي. ده آخر رد قبلها'
                  : 'No reply this time. This is the one before'
                : ar
                  ? 'لسه بيجاوب. ده آخر رد قبلها'
                  : 'Still answering. This is the one before'}
            {base?.age !== undefined
              ? ` · ${ar ? count(base.age, lang, ['', ''], ['سنة', 'سنتين', 'سنين', 'سنة']) : `${base.age} years old`}`
              : ''}
            {past && !closed
              ? ` · ${ar ? 'مقارنة بالرد اللي قبله' : 'compared with the one before'}`
              : ''}
          </p>
        </div>
        <div className="fr-rd-do">
          <Icon
            label={ar ? 'اللي قبله' : 'Previous'}
            keys="up"
            disabled={a.at <= 0}
            onClick={() => a.step(-1)}
          >
            <ArrowUp size={18} />
          </Icon>
          <Icon
            label={ar ? 'اللي بعده' : 'Next'}
            keys="down"
            disabled={a.at >= a.queue.length - 1}
            onClick={() => a.step(1)}
          >
            <ArrowDown size={18} />
          </Icon>
          {now.state === 'new' ? (
            <Btn
              look="main"
              icon={<Check size={17} strokeWidth={2.4} />}
              disabled={closed}
              onClick={read}
            >
              {a.left > 1
                ? ar
                  ? 'قريتها، اللي بعده'
                  : 'Read, next'
                : ar
                  ? 'قريتها'
                  : 'Mark as read'}
            </Btn>
          ) : null}
        </div>
      </header>
      {closed ? (
        story === 'error' ? (
          <NotOpened onRetry={retryStory} />
        ) : (
          <Opening />
        )
      ) : base ? (
        <>
          {top.length ? (
            <section
              className="fr-rd-top"
              data-f={
                FAMILY[
                  kindOf(a.asked.find((q) => q.id === top[0]!.questionId)!).id
                ]
              }
            >
              {top.map((s) => {
                const q = a.asked.find((x) => x.id === s.questionId)!;
                return (
                  <Big
                    key={s.questionId}
                    q={q}
                    s={s}
                    now={base}
                    before={past}
                    entries={now.entries}
                    kids={a.asked.filter(
                      (x) =>
                        x.when?.conditions.some((c) => c.questionId === q.id) &&
                        shown.has(x.id),
                    )}
                  />
                );
              })}
            </section>
          ) : null}
          <section className="fr-rd-rest fr-card">
            {rest.map((s) => (
              <div key={s.id}>
                {s.items.map((q) => (
                  <Small
                    key={q.id}
                    q={q}
                    now={base}
                    before={past}
                    entries={now.entries}
                  />
                ))}
              </div>
            ))}
          </section>
        </>
      ) : (
        <p className="fr-an-empty">{ar ? 'مفيش ردود لسه' : 'No replies yet'}</p>
      )}
    </article>
  );
}

function Was({
  q,
  now,
  before,
}: {
  q: StaffFormQuestion;
  now: Entry;
  before?: Entry;
}) {
  const { ar, lang } = useWords();
  const v = now.answers[q.id],
    was = before?.answers[q.id];
  if (typeof v !== 'number' || typeof was !== 'number') return null;
  if (v === was) return <em>{ar ? 'زي ما هو' : 'no change'}</em>;
  return (
    <em>
      {ar ? 'كان' : 'was'} {said(q, was, lang)}
    </em>
  );
}
function Big({
  q,
  s,
  now,
  before,
  entries,
  kids,
}: {
  q: StaffFormQuestion;
  s: Standout;
  now: Entry;
  before?: Entry;
  entries: Entry[];
  kids: StaffFormQuestion[];
}) {
  const { lang } = useWords();
  const kind = kindOf(q).id;
  const wrote = s.why === 'wrote';
  return (
    <div className="fr-bg" data-f={FAMILY[kind]}>
      <Glyph
        kind={kind}
        size={wrote ? 34 : 46}
        value={valueOf(q, now.answers[q.id])}
      />
      <small>{wordsOf(q, lang)}</small>
      {wrote ? (
        <blockquote dir="auto">
          {answerText(q, now.answers[q.id], lang)}
        </blockquote>
      ) : (
        <>
          <b data-long={typeof now.answers[q.id] !== 'number' || undefined}>
            {said(q, now.answers[q.id], lang) ?? why(q, s, now, before, lang)}
          </b>
          <Was q={q} now={now} before={before} />
          <Spark q={q} entries={entries} upTo={now} />
        </>
      )}
      {kids.length ? (
        <ul className="fr-bg-kids">
          {kids.map((k) => (
            <li key={k.id} data-f={FAMILY[kindOf(k).id]}>
              <Glyph
                kind={kindOf(k).id}
                size={28}
                value={valueOf(k, now.answers[k.id])}
              />
              <span>
                <small>{wordsOf(k, lang)}</small>
                <b
                  data-text={typeof now.answers[k.id] === 'string' || undefined}
                >
                  {said(k, now.answers[k.id], lang) ?? '–'}
                </b>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
function Small({
  q,
  now,
  before,
  entries,
}: {
  q: StaffFormQuestion;
  now: Entry;
  before?: Entry;
  entries: Entry[];
}) {
  const { ar, lang } = useWords();
  const v = now.answers[q.id];
  const kind = kindOf(q).id;
  const prose = q.type === 'longText';
  return (
    <div
      className="fr-sm"
      data-f={FAMILY[kind]}
      data-prose={prose || undefined}
    >
      <Glyph kind={kind} size={32} value={valueOf(q, v)} />
      <small>{wordsOf(q, lang)}</small>
      <b
        data-text={prose || undefined}
        data-long={typeof v !== 'number' || undefined}
        dir={prose ? 'auto' : undefined}
      >
        {said(q, v, lang) ?? (ar ? 'ما جاوبش' : 'No answer')}
      </b>
      {typeof v === 'number' ? (
        <>
          <Was q={q} now={now} before={before} />
          <Spark q={q} entries={entries} upTo={now} />
        </>
      ) : null}
    </div>
  );
}

/** Weeks go left to right in both languages. Point at one to read it. */
function Spark({
  q,
  entries,
  upTo,
}: {
  q: StaffFormQuestion;
  entries: Entry[];
  upTo: Entry;
}) {
  const { lang } = useWords();
  const list = entries.filter(
    (e) => e.sentOn <= upTo.sentOn && typeof e.answers[q.id] === 'number',
  );
  const [at, setAt] = useState<number | null>(null);
  if (list.length < 3) return null;
  const v = list.map((e) => e.answers[q.id] as number);
  const scale = kindOf(q).id === 'scale';
  const lo = scale ? (q.validation?.min ?? 0) : Math.min(...v),
    hi = scale ? (q.validation?.max ?? 10) : Math.max(...v, lo + 1);
  const W = 104,
    H = 36,
    x = (i: number) => 5 + (i / (list.length - 1)) * (W - 10),
    y = (n: number) => H - 6 - ((n - lo) / (hi - lo)) * (H - 12);
  const pts = v.map((n, i) => [x(i), y(n)] as const);
  const path = pts
    .map(([a, b], i) => {
      if (!i) return `M${a} ${b}`;
      const [p, r] = pts[i - 1]!;
      const m = (p + a) / 2;
      return `C${m} ${r} ${m} ${b} ${a} ${b}`;
    })
    .join('');
  const on = at ?? list.length - 1;
  return (
    <span
      className="fr-sk"
      dir="ltr"
      onPointerLeave={() => setAt(null)}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setAt(
          Math.max(
            0,
            Math.min(
              list.length - 1,
              Math.round(((e.clientX - r.left) / r.width) * (list.length - 1)),
            ),
          ),
        );
      }}
    >
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
        <path
          d={path}
          fill="none"
          stroke="var(--f)"
          strokeWidth="2.200"
          strokeLinecap="round"
          opacity=".45"
        />
        <motion.circle
          r="4.200"
          fill="var(--f)"
          stroke="var(--card)"
          strokeWidth="2"
          initial={false}
          animate={{ cx: pts[on]![0], cy: pts[on]![1] }}
          transition={settle}
        />
      </svg>
      {at !== null ? (
        <span className="fr-sk-say" style={{ insetInlineStart: x(on) }}>
          <b>{answerText(q, v[on]!, lang)}</b>{' '}
          {dayMonth(list[on]!.answeredOn ?? list[on]!.sentOn, lang)}
        </span>
      ) : null}
    </span>
  );
}
