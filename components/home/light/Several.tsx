'use client';

/**
 * Several first payments at once. One day for everybody, or a day for each; whoever has none keeps waiting. What will be
 * recorded is added up where it is confirmed. Each answer comes back on its own row, and one without an answer is asked about
 * again without repeating the rest.
 */
import { Check, CircleAlert, RotateCw, UsersRound, X } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { Hold, HoldSays, type HoldNote } from '../../po/approvals/Hold';
import { DeckDialog } from '../../po/deck/shared';
import { money } from '../day/bits';
import { wish } from '../day/memory';
import type { Answer, Item } from '../day/model';
import { Newcomer, Roll, Sum, useDates } from './bits';
import { DayKey, Days } from './Days';
import { useLight, type Decide } from './decide';

type State = 'busy' | Answer;

export function Several({
  items,
  open,
  onClose,
  d,
}: {
  items: readonly Item[];
  open: boolean;
  onClose: () => void;
  d: Decide;
}) {
  const { t, locale } = useLight();
  const say = useDates();
  const { today } = d.day;
  /* The list this was opened with stays, so nobody moves while days are being chosen. */
  const [list, setList] = useState(items);
  const [was, setWas] = useState(open);
  const [days, setDays] = useState<Record<string, string>>({});
  const [state, setState] = useState<Record<string, State>>({});
  const [note, setNote] = useState<HoldNote>(null);
  if (was !== open) {
    setWas(open);
    if (open) {
      setList(items);
      /* What was sent and never answered comes back as it was sent. */
      const out = items.filter((i) => d.kept.unheard.has(i.id));
      setDays(
        Object.fromEntries(
          out.map((i) => [i.id, d.kept.unheard.get(i.id)!.on]),
        ),
      );
      setState(Object.fromEntries(out.map((i) => [i.id, 'lost' as const])));
      setNote(null);
    }
  }
  const ended = (i: Item) =>
    state[i.id] === 'done' || state[i.id] === 'already';
  const free = list.filter((i) => !state[i.id]);
  const ready = free.filter((i) => days[i.id]);
  const lost = list.filter((i) => state[i.id] === 'lost');
  const got = list.filter(ended);
  const busy = Object.values(state).includes('busy');
  const over = !busy && !lost.length && !free.length;
  /* The day stays marked while it is sent and after. */
  const chosen = new Set((free.length ? free : list).map((i) => days[i.id]));
  const one = chosen.size === 1 ? ([...chosen][0] ?? null) : null;
  const sums = (some: readonly Item[]) =>
    Object.entries(
      some.reduce<Record<string, bigint>>((a, i) => {
        a[i.currency!] = (a[i.currency!] ?? BigInt(0)) + BigInt(i.amountMinor!);
        return a;
      }, {}),
    );
  /* What the foot adds up: what will be sent, what is out, then what came in. Without an answer it stays, but is not
     called approved. */
  const going = list.filter((i) => state[i.id] === 'busy');
  const paid = list.filter((i) => state[i.id] === 'done');
  const total = sums(
    busy
      ? [...paid, ...going]
      : ready.length
        ? ready
        : got.length
          ? paid
          : lost,
  );
  const close = () => {
    /* The dialog reports its own closing as well, and then there is nothing left to hand over. */
    if (busy || !open) return;
    onClose();
    if (got.length)
      d.finishMany(
        got.map((item) => ({
          item,
          on: days[item.id]!,
          answer: state[item.id] as 'done' | 'already',
        })),
      );
    else if (list.some((i) => state[i.id])) void d.after(0);
  };
  const send = async (now: readonly Item[]) => {
    setState((s) => ({
      ...s,
      ...Object.fromEntries(now.map((i) => [i.id, 'busy' as const])),
    }));
    await Promise.all(
      now.map(async (i) => {
        const on = days[i.id]!;
        d.kept.unheard.set(i.id, { item: i, on });
        const a = await d.port
          .approve(i, on, d.kept.keyFor(i, on))
          .catch((): Answer => 'lost');
        if (a !== 'lost') d.kept.unheard.delete(i.id);
        setState((s) => ({ ...s, [i.id]: a }));
      }),
    );
  };
  return (
    <DeckDialog
      open={open}
      onClose={close}
      label={t.manyTitle}
      className="hm-dialog dk-sheet"
    >
      <div
        className="hm hm-many ap"
        lang={locale}
        data-ready={ready.length > 0 || busy || got.length > 0 || undefined}
      >
        <header>
          <i aria-hidden>
            <UsersRound size={20} strokeWidth={2.2} />
          </i>
          <div>
            <h2>{t.manyTitle}</h2>
            <p>{over ? t.ended(got.length, list.length) : t.manyBody}</p>
          </div>
          <button
            type="button"
            className="hm-icon"
            aria-label={t.close}
            aria-disabled={busy || undefined}
            onClick={close}
          >
            <X size={18} aria-hidden />
          </button>
        </header>
        {/* With nobody left to choose for, the question goes. */}
        <div className="hm-same" data-over={over || undefined}>
          <b>{t.sameDay}</b>
          <Days
            value={one}
            today={today}
            marked={today}
            mark={t.today}
            label={t.manyDay}
            about={t.sameDay}
            off={busy || !free.length}
            onPick={(on) =>
              setDays((all) => {
                const next = { ...all };
                /* The same day again takes everybody out. */
                for (const i of free)
                  if (one === on) delete next[i.id];
                  else next[i.id] = on;
                return next;
              })
            }
          />
        </div>
        <ul>
          {list.map((i, k) => {
            const s = state[i.id];
            const on = days[i.id];
            const bad =
              s && s !== 'busy' && s !== 'done' && s !== 'already' ? s : null;
            return (
              <li
                key={i.id}
                data-state={s}
                data-on={(!!on && !bad) || undefined}
                style={{ '--k': k } as CSSProperties}
              >
                {ended(i) ? (
                  <span className="hm-new" data-got>
                    <Check size={18} strokeWidth={3} aria-hidden />
                  </span>
                ) : (
                  <Newcomer name={i.name} />
                )}
                <span className="hm-who">
                  <b>
                    <bdi>{i.name}</bdi>
                  </b>
                  <small>
                    <bdi dir="ltr">{i.pack}</bdi>
                    {i.username ? <bdi dir="ltr">{i.username}</bdi> : null}
                  </small>
                </span>
                <Sum i={i} />
                {ended(i) ? (
                  <p role="status">
                    <b>{t.doneReg}</b>
                    <small>
                      {s === 'already' ? t.wasReg : t.arrivedOn(say.date(on!))}
                    </small>
                  </p>
                ) : (
                  <DayKey
                    value={on ?? null}
                    today={today}
                    marked={i.since}
                    mark={t.asked}
                    label={t.whenReg}
                    about={i.name}
                    off={busy || !!s}
                    onPick={(x) => setDays((all) => ({ ...all, [i.id]: x }))}
                    onClear={() =>
                      setDays((all) =>
                        Object.fromEntries(
                          Object.entries(all).filter(([id]) => id !== i.id),
                        ),
                      )
                    }
                  />
                )}
                {bad ? (
                  <p role="alert" data-bad>
                    <CircleAlert size={16} aria-hidden />
                    {bad === 'lost' ? t.lostOne : t.trouble[bad]}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        <footer>
          <p aria-live="polite">
            <small>
              {busy
                ? t.sending(going.length)
                : ready.length
                  ? t.picked(ready.length, free.length)
                  : over
                    ? t.sumIn
                    : got.length
                      ? t.ended(got.length, list.length)
                      : lost.length
                        ? t.unheard(lost.length)
                        : t.nonePicked}
            </small>
            <span dir="ltr">
              {total.length ? (
                total.map(([c, x]) => {
                  const minor = Number(x);
                  return minor % 100 ? (
                    <b key={c}>{money(String(x), c)}</b>
                  ) : (
                    <b key={c}>
                      <Roll n={minor / 100} /> <small>{c}</small>
                    </b>
                  );
                })
              ) : (
                <b data-none>
                  0 <small>EGP</small>
                </b>
              )}
            </span>
          </p>
          <div>
            {over ? (
              <button type="button" className="hm-do" onClick={close}>
                {t.finish}
              </button>
            ) : lost.length && !busy && !ready.length ? (
              <button
                type="button"
                className="hm-do"
                onClick={() => void send(lost)}
              >
                <RotateCw size={16} aria-hidden />
                {t.checkMany(lost.length)}
              </button>
            ) : (
              <Hold
                tone="go"
                subject={ready.map((i) => wish(i, days[i.id]!)).join()}
                ready={ready.length > 0 && !busy}
                busy={busy}
                done={false}
                words={{
                  blocked: ready.length || busy ? undefined : t.pickReg,
                  idle: t.holdMany(ready.length),
                  idleShort: t.holdMany(ready.length),
                  idleTwice: t.twiceMany(ready.length),
                  holding: t.holding,
                  armed: t.againReg,
                  busy: t.doingReg,
                  done: t.doneReg,
                }}
                onNote={setNote}
                onConfirm={() => send(ready)}
              />
            )}
            <HoldSays note={note} no={false} onSwitch={() => setNote(null)} />
          </div>
        </footer>
      </div>
    </DeckDialog>
  );
}
