'use client';

/** Everything that waits for the platform owner in this workspace: follow-ups to agree with, points being checked, full refunds. */
import { Check } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { firstName, put } from '../copy';
import { Peep } from '../Peep';
import { useTeam } from '../store';
import { monthName } from '../words';
import { One, Options } from './Checks';
import {
  monthAt,
  phaseOf,
  placeOf,
  waitingOf,
  type CheckIn,
  type Refund,
} from '../../../../lib/platform-owner/performance';
import { useFigure } from './Performance';
import { Sheet } from './Sheet';
import { Sure } from './Sure';
import { useBook, useWork } from './store';
import { dayText, follows, own, say } from './words';

export function You() {
  const { locale, wsOf, personOf } = useTeam(),
    work = useWork(),
    b = useBook(),
    w = say(locale),
    figure = useFigure();
  const [only, setOnly] = useState(
      phaseOf(b) === 'ended' && waitingOf(b, b.month).follow.length > 0,
    ),
    [open, setOpen] = useState<string | null>(null),
    [sure, setSure] = useState<string | null>(null),
    [busy, setBusy] = useState<string | null>(null);
  const all = waitingOf(b),
    /* Whatever was on the list stays in its place with its answer, so nothing slides under a finger. */
    [kept] = useState(
      () => new Set([...all.follow, ...all.disputes].map((c) => c.id)),
    ),
    here = b.checkins.filter(
      (c) => kept.has(c.id) && (!only || monthAt(placeOf(c)) === b.month),
    ),
    x = {
      follow: here.filter((c) => !c.dispute),
      disputes: here.filter((c) => c.dispute),
    },
    left = (l: CheckIn[]) => l.filter((c) => c.answer === 'waiting'),
    refunds = all.refunds,
    M = monthName(b.month, locale);
  const by = new Map<string, CheckIn[]>();
  for (const c of [...x.follow].sort((p, q) => p.sent! - q.sent!))
    by.set(c.coach ?? '', [...(by.get(c.coach ?? '') ?? []), c]);
  const other = kept.size > here.length || only;
  const yes = async (id: string, l: CheckIn[]) => {
    if (busy || !l.length) return;
    setSure(null);
    setBusy(id);
    await work.yes(l);
    setBusy(null);
  };
  return (
    <Sheet
      title={w.yTitle}
      sub={<bdi>{wsOf(b.ws).name}</bdi>}
      onClose={work.back}
    >
      {other ? (
        <div className="wk-two" role="group">
          <button
            type="button"
            aria-pressed={only}
            onClick={() => setOnly(true)}
          >
            {put(w.yMonth, { m: M })}
          </button>
          <button
            type="button"
            aria-pressed={!only}
            onClick={() => setOnly(false)}
          >
            {w.yAllM}
          </button>
        </div>
      ) : null}
      {!x.follow.length && !x.disputes.length && !refunds.length ? (
        <div className="ptr-tm-state">
          <h2>{w.yNone}</h2>
          <p>{w.yNoneHelp}</p>
        </div>
      ) : null}
      {by.size ? (
        <section className="wk-you">
          <h3>{w.yFollow}</h3>
          <p className="ptr-tm-help">
            {w.yFollowHint} {w.yesFinal}
          </p>
          {[...by].map(([id, l]) => {
            const p = personOf(id),
              wait = left(l),
              many = wait.length > 1;
            return (
              <div
                key={id}
                className="wk-pile"
                data-busy={busy === id || undefined}
              >
                <header>
                  <span className="wk-face">
                    {p ? <Peep f={figure(id)} /> : null}
                  </span>
                  <b>
                    <bdi>{p?.name ?? w.nobody}</bdi>
                  </b>
                  <button
                    type="button"
                    className="ptr-tm-btn"
                    aria-expanded={many ? sure === id : undefined}
                    aria-disabled={!!busy || !wait.length || undefined}
                    onClick={() =>
                      wait.length &&
                      (many ? !busy && setSure(id) : void yes(id, wait))
                    }
                  >
                    <Check size={16} aria-hidden />
                    {!wait.length
                      ? w.sDoneAll
                      : many
                        ? put(w.yAll, { n: wait.length })
                        : w.yes}
                  </button>
                </header>
                {many && sure === id ? (
                  <Sure
                    says={put(w.allSure, {
                      n: follows(wait.length, locale),
                      name: own(p?.name ?? w.nobody),
                    })}
                    go={put(w.yAll, { n: wait.length })}
                    onGo={() => void yes(id, wait)}
                    onCancel={() => setSure(null)}
                  />
                ) : null}
                <ul>
                  {l.map((c) => (
                    <One
                      key={c.id}
                      c={c}
                      answered={c.answer === 'confirmed'}
                      open={open === c.id}
                      onOpen={() => setOpen(open === c.id ? null : c.id)}
                    />
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      ) : null}
      {x.disputes.length ? (
        <section className="wk-you">
          <h3>{w.yDoubt}</h3>
          <ul>
            {x.disputes.map((c) => (
              <One
                key={c.id}
                c={c}
                coach={personOf(c.coach ?? '')?.name}
                open={open === c.id}
                onOpen={() => setOpen(open === c.id ? null : c.id)}
              />
            ))}
          </ul>
        </section>
      ) : null}
      {refunds.length ? (
        <section className="wk-you">
          <h3>{w.yRefund}</h3>
          {refunds.map((r) => (
            <RefundOne key={r.id} r={r} />
          ))}
        </section>
      ) : null}
    </Sheet>
  );
}

function RefundOne({ r }: { r: Refund }) {
  const { locale, people } = useTeam(),
    { refund } = useWork(),
    b = useBook(),
    w = say(locale),
    [fault, setFault] = useState<string | null>(null),
    [off, setOff] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false);
  const here = people.filter(
      (p) =>
        p.role !== 'owner' &&
        [...p.places, ...p.left].some((x) => x.ws === b.ws),
    ),
    good = (s: string) =>
      /^(?!0+(\.0{1,2})?$)\d{1,8}(\.\d{1,2})?$/.test(s.trim()),
    chosen = Object.entries(off),
    ok =
      fault === 'no' ||
      (fault === 'yes' &&
        chosen.length > 0 &&
        chosen.every(([, s]) => good(s)));
  return (
    <div className="wk-refund" data-busy={busy || undefined}>
      <p>
        <b>
          <bdi>{r.client}</bdi>
        </b>
        <small>
          {put(w.yRefundAt, { d: dayText(r.at, locale) })} ·{' '}
          <Link href={`/clients/${r.clientId}?workspace=${b.ws}`}>
            {w.yRefundFile}
          </Link>
        </small>
      </p>
      <Options
        title={w.yRefund}
        value={fault}
        items={[
          { id: 'no', label: w.yRefundNo },
          { id: 'yes', label: w.yRefundYes },
        ]}
        onChange={setFault}
      />
      {fault === 'yes' ? (
        <fieldset className="wk-off">
          <legend>{w.yRefundWho}</legend>
          {here.map((p) => (
            <div key={p.id}>
              <label>
                <input
                  type="checkbox"
                  checked={p.id in off}
                  onChange={(e) => {
                    const next = { ...off };
                    if (e.target.checked) next[p.id] = '';
                    else delete next[p.id];
                    setOff(next);
                  }}
                />
                <bdi>{p.name}</bdi>
              </label>
              {p.id in off ? (
                <input
                  inputMode="decimal"
                  dir="ltr"
                  placeholder="1.00"
                  value={off[p.id]}
                  aria-label={put(w.yRefundPts, {
                    name: own(firstName(p.name)),
                  })}
                  aria-invalid={(!!off[p.id] && !good(off[p.id]!)) || undefined}
                  onChange={(e) => setOff({ ...off, [p.id]: e.target.value })}
                />
              ) : null}
            </div>
          ))}
        </fieldset>
      ) : null}
      {fault ? (
        <div className="wk-row">
          <button
            type="button"
            className="ptr-tm-btn"
            data-main
            aria-disabled={!ok || busy || undefined}
            onClick={() => {
              if (!ok || busy) return;
              setBusy(true);
              void refund(
                r,
                fault === 'yes'
                  ? chosen.map(([person, s]) => ({
                      person,
                      c: Math.round(Number(s) * 100),
                    }))
                  : [],
              ).then(() => setBusy(false));
            }}
          >
            {w.yRefundGo}
          </button>
          <span className="ptr-tm-help">{w.sFinal}</span>
        </div>
      ) : null}
    </div>
  );
}
