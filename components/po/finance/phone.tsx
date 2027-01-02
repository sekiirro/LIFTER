'use client';

/** The phone. Money keeps its climb under the thumb, a salary is a full screen. */
import { AnimatePresence, motion } from 'motion/react';
import { Check, Minus, Pencil, Plus } from 'lucide-react';
import { owedIn, rateOf } from './model';
import { pts } from './parts';
import { travel } from './motion';
import { useFin } from './store';
import { useUnit } from './ui';
import { egp, useAmount } from './bits';
import { Door, Parts, Split, type MoneyState } from './Money';
import { roomy } from './own';
import { Base, DraftLine, Held, type TeamState } from './Team';
import { kindOf, put, whole } from './words';

const Open = ({ on, children }: { on: boolean; children: React.ReactNode }) => (
  <AnimatePresence initial={false}>
    {on ? (
      <motion.div
        className="sx-open"
        initial={{ height: 0, opacity: 0 }}
        animate={{ height: 'auto', opacity: 1 }}
        exit={{
          height: 0,
          opacity: 0,
          transition: {
            height: { ...travel, visualDuration: 0.3 },
            opacity: { duration: 0.1 },
          },
        }}
        transition={{
          height: travel,
          opacity: { duration: 0.24, delay: 0.05 },
        }}
      >
        <div>{children}</div>
      </motion.div>
    ) : null}
  </AnimatePresence>
);

/* ---------------------------------------------------------------- money */

/** Where it came from. Each workspace is as long as it is worth; pressing one marks its height on the stairs above. */
export function PhonePours({ m }: { m: MoneyState }) {
  const f = useFin(),
    { now, x } = f,
    a = useAmount(),
    list = now.byWs
      .filter((w) => w.share || w.waiting.length)
      .sort((p, q) => q.share - p.share),
    top = Math.max(1, ...list.map((w) => w.share));
  if (!list.length) return null;
  return (
    <section className="sx-list">
      <h2>{x.from}</h2>
      <ul>
        {list.map((w) => {
          const on = m.lone === w.ws.id,
            rate = on
              ? rateOf(
                  now.pays.filter((p) => p.ws === w.ws.id && p.rate !== null),
                )
              : null;
          return (
            <li key={w.ws.id} data-on={on || undefined}>
              <button
                type="button"
                aria-expanded={on}
                onClick={() => m.open(w.ws.id)}
              >
                <i
                  aria-hidden
                  style={{
                    inlineSize: `${Math.max(3, (w.share / top) * 100)}%`,
                  }}
                />
                <span>
                  <bdi>{w.ws.name}</bdi>
                  <b dir="ltr">{egp(w.share)}</b>
                </span>
                {w.waiting.length ? (
                  <small>
                    +{' '}
                    {owedIn(w.waiting)
                      .map((q) => a(q.share, q.cur))
                      .join(' + ')}
                    , {x.noRate}
                  </small>
                ) : null}
              </button>
              <Open on={on}>
                <p>
                  {put(rate === null ? x.wsSayMixed : x.wsSay, {
                    p: rate ?? 0,
                    a: a(w.net),
                  })}
                </p>
                <Parts id={w.ws.id} />
                <Split />
                <Door onClick={() => f.go('payments', { only: w.ws.id })}>
                  {x.seePays}
                </Door>
              </Open>
            </li>
          );
        })}
      </ul>
      {m.late.n && now.running ? (
        <button
          type="button"
          className="sx-late-row"
          onClick={() => f.go('payments', { at: 'late' })}
        >
          {m.late.text}
        </button>
      ) : null}
    </section>
  );
}

/* --------------------------------------------------------- one salary */

/** What the salary is made of, under the drawing. The same steps, in words large enough to press. */
export function PhonePerson({ s }: { s: TeamState }) {
  const f = useFin(),
    { locale, mName, wsOf, x, teamLink } = f,
    a = useAmount(),
    unit = useUnit(),
    row = s.row!,
    own = s.own!,
    { staff, pay } = row,
    hidden = s.theirs,
    /* A coach sees what points added only once the salary is paid. */ part =
      hidden && !pay.paid ? null : row.part,
    cur = staff.cur,
    edit = !pay.paid && !hidden,
    sign = (m: number) =>
      `${m > 0 ? '+' : m < 0 ? '−' : ''}${whole(Math.abs(Math.round(m / 100)))}`;
  const word = (g: { id: string; n: number }) =>
    g.id.startsWith('old:')
      ? put(x.kinds.old, { m: mName(g.id.slice(4)) })
      : `${['results', 'hand', 'given', 'coverRestore'].includes(g.id) ? '' : `${g.n} `}${kindOf(locale, g.id, g.n)}`;
  return (
    <section className="sx-list sx-made">
      <ul>
        <li>
          {pay.base === null || s.draft?.kind === 'base' ? (
            <Base s={s} />
          ) : roomy(own) ? null : (
            <button
              type="button"
              disabled={!edit}
              onClick={() => s.setDraft({ kind: 'base', minor: pay.base ?? 0 })}
            >
              <span>
                <bdi>
                  {x.base}
                  {edit ? <Pencil size={14} aria-hidden /> : null}
                </bdi>
                <b dir="ltr">{egp(pay.base)}</b>
              </span>
            </button>
          )}
        </li>
        {part ? (
          <li
            data-stuck={own.blocked || undefined}
            data-on={s.unfold || undefined}
          >
            {roomy(own) && !s.unfold ? null : (
              <button
                type="button"
                aria-expanded={s.unfold}
                disabled={!s.groups.length || hidden}
                onClick={() => s.setUnfold(!s.unfold)}
              >
                <span>
                  <bdi>
                    {put(x.points, { m: mName(part.month) })}
                    {hidden || !part.price ? null : (
                      <small dir="ltr">
                        {pts(part.net)} × {whole(part.price / 100)}
                      </small>
                    )}
                  </bdi>
                  <b dir="ltr">{sign(own.blocked ? part.later : part.minor)}</b>
                </span>
                {hidden ? null : part.price ? (
                  part.net < 0 ? (
                    <small>{x.belowZero}</small>
                  ) : null
                ) : part.minor ? null : (
                  <small>{x.noValue}</small>
                )}
              </button>
            )}
            <Open on={s.unfold}>
              <ul className="sx-why-list">
                {s.groups.map((g) => (
                  <li key={g.id}>
                    <span>{word(g)}</span>
                    <b dir="ltr">
                      {g.c > 0 ? '+' : '−'}
                      {pts(Math.abs(g.c))}
                    </b>
                  </li>
                ))}
              </ul>
              <a className="sx-quiet" href={teamLink(staff.id, part.month)}>
                {x.inTeam}
              </a>
            </Open>
          </li>
        ) : null}
        {pay.lines.map((l) => (
          <li key={l.id}>
            <div>
              <span>
                <bdi>{l.kind === 'extra' ? x.extra : x.cut}</bdi>
                <b dir="ltr">{sign(l.kind === 'extra' ? l.minor : -l.minor)}</b>
              </span>
              <small dir="auto">{l.why}</small>
            </div>
          </li>
        ))}
        {s.draft && s.draft.kind !== 'base' ? (
          <li>
            <DraftLine s={s} />
          </li>
        ) : null}
      </ul>
      {edit && pay.base !== null && !s.draft ? (
        <div className="sx-row sx-adds-row">
          <button
            type="button"
            onClick={() => s.setDraft({ kind: 'extra', minor: 0 })}
          >
            <Plus size={16} strokeWidth={2.4} aria-hidden />
            {x.extra}
          </button>
          <button
            type="button"
            onClick={() => s.setDraft({ kind: 'cut', minor: 0 })}
          >
            <Minus size={16} strokeWidth={2.4} aria-hidden />
            {x.cut}
          </button>
        </div>
      ) : null}
      {hidden || s.draft ? null : (
        <div className="sx-thumb">
          {pay.paid ? (
            s.nextToPay ? (
              <button
                type="button"
                className="sx-go"
                onClick={() => s.pick(s.nextToPay!.staff.id)}
              >
                {put(x.sPay, { n: f.first(s.nextToPay.staff.name) })}
              </button>
            ) : (
              <p>
                <Check size={17} strokeWidth={2.8} aria-hidden />
                {x.sumDone}
              </p>
            )
          ) : pay.clash ? (
            <>
              <em>{put(x.clash, { a: x.curs[pay.clash], b: x.curs[cur] })}</em>
              <button
                type="button"
                className="sx-do"
                onClick={() => {
                  f.setParam('person', null);
                  f.setParam('who', staff.id);
                  f.setParam('set', 'value');
                }}
              >
                {x.clashGo}
              </button>
            </>
          ) : own.blocked ? (
            <>
              <em>
                {put(x.blocked, {
                  w: part!.open
                    .map((w) => wsOf(w).name)
                    .join(locale === 'ar' ? ' و' : ' and '),
                  m: mName(part!.month),
                })}
              </em>
              <button
                type="button"
                className="sx-do"
                onClick={() => {
                  f.setParam('person', null);
                  f.setParam('close', part!.open[0]!);
                }}
              >
                {put(x.closeIt, { m: mName(part!.month) })}
              </button>
            </>
          ) : row.net === null ? null : (
            <>
              <Held
                text={put(x.holdOne, { a: a(row.net, cur) })}
                onFill={(p) => {
                  // eslint-disable-next-line react-hooks/immutability -- a place for the drawing, not something that is shown
                  s.climb.current = p;
                  s.redraw.current?.();
                }}
                onDone={() => s.pay([staff.id])}
              />
              <small className="sx-rule">{x.payRule}</small>
            </>
          )}
        </div>
      )}
      <span className="sr-only">{unit(cur)}</span>
    </section>
  );
}
