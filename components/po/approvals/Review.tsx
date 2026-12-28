'use client';

/** The rest of a person's card: the days, the payment you place on one of them, the plan it opens, and the decision. */
import { AlertTriangle, CalendarDays, Check } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { queryFrom } from '../../../lib/platform-owner/registration-approvals';
import type {
  Detail,
  Item,
} from '../../../lib/platform-owner/registration-approvals';
import { shiftDay } from '../../approvals/inbox/format';
import { Panel } from '../deck/shared';
import { reviewCopy } from '../approval-detail/copy';
import { remember } from '../approval-detail/place';
import { Mover, part } from '../priorities/glide';
import { PACE, useMedia } from './flow';
import {
  Amount,
  amountText,
  dayBits,
  daysText,
  fullDay,
  Month,
  Say,
  say,
  shortDay,
  signupIso,
  todayIso,
  TroubleNote,
  useDoubt,
  useKeys,
  usePlaces,
  useWords,
  waitText,
  whenText,
  About,
} from './parts';
import { Hold, HoldSays, type HoldHandle, type HoldNote } from './Hold';
import { Journey } from './Journey';
import { Recheck, Unheard } from './Recheck';
import {
  useApprovals,
  useReview,
  type Queue,
  type Review as State,
} from './store';

type Fold = { b: number; o: number };
/** The rounded lower edge travels on its own piece, so the shadow and the corners are right all the way. */
const CAP = 28;
const CORNER = 20;
/** Long enough to see what was recorded, short enough to do forty in a row. */
const LINGER = 680;

export function Review({
  item,
  twin,
  phone,
  folding,
  draft,
  onDraft,
  settle,
  onBusy,
  onClose,
  onLeft,
  onGrow,
}: {
  item: Item;
  twin: boolean;
  phone: boolean;
  folding: boolean;
  draft: string | null;
  onDraft: (id: string, day: string | null) => void;
  settle: Queue['settle'];
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onLeft: () => void;
  onGrow: () => void;
}) {
  const { t, locale } = useWords();
  const still = !!useReducedMotion();
  /* Below this width the shell's bars lie over the page, also on a tablet or in a small window. */
  const bars = useMedia('(max-width: 1023px)');
  const review = useReview(item, settle, draft, onDraft, still ? 200 : LINGER);
  const { detail, day, busy, asking, trouble, approve, won } = review;
  const { unsure, checking } = review;
  const { ways } = useApprovals().port;
  const go = usePlaces(item.id);
  const box = useRef<HTMLDivElement>(null);
  const cap = useRef<HTMLSpanElement>(null);
  const glow = useRef<HTMLSpanElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const rail = useRef<RailHandle | null>(null);
  const hold = useRef<HoldHandle>(null);
  const holdNo = useRef<HoldHandle>(null);
  const [note, setNote] = useState<HoldNote>(null);
  const [calendar, setCalendar] = useState(false);
  const doubt = useDoubt(item, day, twin);
  useEffect(() => {
    onBusy(!!busy && !folding);
    return () => onBusy(false);
  }, [busy, folding, onBusy]);

  /* Opens under its own line, folds back up to it, grows when it has more to say, and can change its mind halfway. */
  const mover = useRef<Mover<Fold> | null>(null);
  const tall = useRef(0);
  const trip = useRef(0);
  const calls = useRef({ onLeft, onGrow });
  useEffect(() => {
    calls.current = { onLeft, onGrow };
  });
  const shape = `${folding}${review.open}${day}${asking}${trouble}${unsure}${review.lost}${!!detail}${note}`;
  useLayoutEffect(() => {
    const el = box.current!;
    const li = el.parentElement!;
    const plate = li.querySelector<HTMLElement>(':scope > .ar-plate');
    const line =
      li.querySelector<HTMLElement>(':scope > .ar-line')!.offsetHeight;
    const now = el.offsetHeight;
    /* The record that takes the line's place may be taller. What was decided leaves from where it stood, not from there. */
    const shift =
      folding && won
        ? (parseFloat(li.style.getPropertyValue('--line')) || line) - line
        : 0;
    const was = tall.current;
    tall.current = now;
    if (mover.current && was === now && !folding && mover.current.target.b)
      return;
    if (was && was !== now && !folding) calls.current.onGrow();
    mover.current ??= new Mover<Fold>({ b: folding ? now : 0, o: 0 }, ['b']);
    const m = mover.current;
    if (shift && !still) m.jump({ b: now + shift, o: 1 }, []);
    const to = folding ? { b: 0, o: 0 } : { b: now, o: 1 };
    const from = m.now();
    const whole = line + Math.max(now, from.b);
    if (!shift) li.style.setProperty('--line', `${line}px`);
    li.style.setProperty(
      '--more',
      `${Math.max(0, whole - (folding ? line : line + now))}px`,
    );
    /* A payment already on its day is one piece with it, so they fade as one. Loose, it comes down on its own. */
    const asOne = folding || !!el.querySelector('.ar-token[data-down]');
    for (const x of el.querySelectorAll<HTMLElement>(
      asOne ? '[data-late]' : '[data-fold]',
    ))
      if (!(asOne && x.hasAttribute('data-fold'))) x.style.opacity = '';
    const parts = [
      {
        el,
        look: (s: Fold) => ({
          clipPath: `inset(-80px 0px ${now + shift * s.o - s.b}px 0px round 0px 0px ${CORNER}px ${CORNER}px)`,
          transform: `translateY(${shift * s.o}px)`,
        }),
      },
      {
        el: plate,
        look: (s: Fold) => ({
          clipPath: `inset(-60px -60px ${whole - line - s.b + CORNER}px -60px)`,
        }),
      },
      {
        el: cap.current,
        look: (s: Fold) => ({
          transform: `translateY(${line + s.b - CAP}px)`,
        }),
      },
      ...[
        ...el.querySelectorAll<HTMLElement>(
          asOne ? '[data-fold]:not([data-off])' : '[data-late]',
        ),
      ].map((x) => ({
        el: x,
        look: (s: Fold) => ({
          opacity: !folding
            ? part(s.o, 0.2, 0.8)
            : won
              ? part(s.o, 0.55, 0.96)
              : part(s.o, 0.08, 0.5),
        }),
      })),
    ];
    const rest = () => {
      if (plate) plate.style.clipPath = '';
      if (folding) {
        li.style.removeProperty('--more');
        return calls.current.onLeft();
      }
      el.style.clipPath = '';
      el.style.transform = '';
      /* Nothing left behind: from here the stylesheet decides who steps back. */
      for (const x of el.querySelectorAll<HTMLElement>(
        '[data-late], [data-fold]',
      ))
        x.style.opacity = '';
      if (cap.current) cap.current.style.visibility = 'hidden';
      li.style.removeProperty('--more');
    };
    if (cap.current) cap.current.style.visibility = 'visible';
    if (still) {
      m.jump(to, parts);
      rest();
      return;
    }
    const mine = ++trip.current;
    void m.go(to, folding ? PACE * 0.86 : PACE, parts).then((there) => {
      if (there && mine === trip.current) rest();
    });
  }, [shape, folding, still, won]);
  useLayoutEffect(() => {
    const li = box.current!.parentElement!;
    return () => {
      li.style.removeProperty('--more');
      li.querySelector<HTMLElement>(':scope > .ar-plate')?.style.removeProperty(
        'clip-path',
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the latest trip is the one to forget
      trip.current++;
      mover.current?.end();
      mover.current = null;
      tall.current = 0;
    };
  }, []);

  /* The whole card comes on screen if it doesn't fit, clear of the bars above and below. */
  useEffect(() => {
    if (folding) return;
    const el = box.current!;
    const top = el.parentElement!.getBoundingClientRect().top;
    const over =
      top +
      el.offsetTop +
      el.offsetHeight +
      (bars ? 132 : 24) -
      window.innerHeight;
    const room = top - (bars ? 116 : 76);
    const by = over > 0 ? Math.min(over, room) : room < 0 ? room : 0;
    if (Math.abs(by) > 1)
      window.scrollBy({ top: by, behavior: still ? 'instant' : 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);
  /* Once there is a day, the next thing to press is on screen too, and so is what a short press has to say. */
  useEffect(() => {
    if (!(day || note) || folding) return;
    const show = () => {
      const el = box.current?.querySelector(note ? '.hd-says' : '.ar-acts');
      if (!el) return;
      const over =
        el.getBoundingClientRect().bottom + (bars ? 134 : 20) - innerHeight;
      if (over > 1)
        window.scrollBy({ top: over, behavior: still ? 'instant' : 'smooth' });
    };
    if (!note) return show();
    /* Never under a finger that is still lifting: its own tap would land on whatever moved there. */
    const id = setTimeout(show, 360);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when something is said, not when the window changes
  }, [day, note]);
  useEffect(() => {
    if (asking) keep.current?.focus({ preventScroll: true });
  }, [asking]);
  const back = () =>
    box.current?.parentElement
      ?.querySelector<HTMLElement>('.ar-row')
      ?.focus({ preventScroll: true });

  const ready =
    !!detail && !!day && !busy && !trouble && !asking && review.open;
  /* What was said about one answer is not about the next. */
  const topic = `${day}${asking}`;
  const [about, setAbout] = useState(topic);
  if (about !== topic) {
    setAbout(topic);
    setNote(null);
  }
  useKeys(
    (code, e) => {
      if (folding || e.shiftKey || !review.open || review.locked) return false;
      if (code === 'KeyT' || code === 'KeyY')
        return (
          review.setDay(shiftDay(todayIso(), code === 'KeyT' ? 0 : -1)),
          rail.current?.home(),
          true
        );
      if (code === 'KeyD') return (setCalendar(true), true);
      if (code === 'KeyX' && item.tab === 'pending')
        return (review.setAsking(!asking), true);
      return false;
    },
    (e) => {
      if (folding) return false;
      /* A Mac never says that Enter came up while Command is down, so there it only leads to the button. */
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        if (unsure) {
          if (!checking) void review.check();
        } else if (ready)
          if (e.metaKey) hold.current?.focus();
          else hold.current?.hold('Enter');
        return true;
      }
      if (e.key === 'Escape' && asking)
        return (review.setAsking(false), back(), true);
      if (
        /^Arrow(Left|Right)$/.test(e.key) &&
        review.open &&
        !asking &&
        !(e.ctrlKey || e.metaKey || e.altKey)
      )
        return (rail.current?.focus(), true);
      if (e.key === 'Escape' && !asking) return (onClose(), true);
      return false;
    },
  );

  const pay = detail?.parts[0];
  const later = (detail?.parts.length ?? 1) > 1;
  const rest =
    detail && pay ? String(BigInt(detail.total) - BigInt(pay.minor)) : '0';
  return (
    <>
      <span ref={cap} className="ar-cap" aria-hidden />
      <div
        ref={box}
        id={`r-${item.id}`}
        className="ar-body"
        role="group"
        aria-labelledby={`t-${item.id}`}
        data-folding={folding || undefined}
        data-review={review.open || undefined}
        data-won={won || undefined}
        data-asking={asking || undefined}
        inert={folding}
      >
        {review.open && !review.lost ? (
          <span className="ar-amb" aria-hidden>
            <span ref={glow} className="ar-glow" />
          </span>
        ) : null}
        {review.lost ? (
          <div className="ap-trouble" role="alert" data-late data-fold>
            <AlertTriangle size={18} aria-hidden />
            <p>
              <b>{t.loadFail}</b>
              <span>{t.loadFailSub}</span>
            </p>
            <button type="button" className="ap-go" onClick={review.reload}>
              {t.retry}
            </button>
          </div>
        ) : review.open ? (
          <>
            <Money
              item={item}
              review={review}
              phone={phone}
              still={still}
              folding={folding}
              handleRef={rail}
              glow={glow}
              calendar={calendar}
              setCalendar={setCalendar}
            />
            {asking ? (
              <div className="ar-refuse" data-fold>
                <h2>
                  <Say text={t.rejectAsk} with={{ name: item.name }} />
                </h2>
                <p>
                  <Say text={t.rejectBody} with={{ name: item.name }} />{' '}
                  {t.rejectBack}
                </p>
              </div>
            ) : null}
            {asking ? (
              <div className="ar-slot ar-void" data-fold>
                <span className="ar-num">
                  <Amount minor={item.minor} currency={item.currency} />
                </span>
                <span className="ar-node">{t.notRecorded}</span>
              </div>
            ) : null}
          </>
        ) : detail ? (
          <Journey
            detail={detail}
            name={item.name}
            paymentsHref={go.payments}
            more={(n) => (
              <More detail={detail} text={say(t.more, { n: String(n) })} />
            )}
            end={
              item.tab === 'rejected' ? (
                <button
                  type="button"
                  className="ap-go"
                  onClick={review.reconsider}
                >
                  {t.reconsider}
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="jr-wait" data-late data-fold>
            <span className="ap-bone" style={{ inlineSize: 220 }} />
          </div>
        )}

        {review.lost ? null : trouble && !unsure ? (
          <footer className="ar-foot" data-late data-fold data-whole>
            <TroubleNote review={review} item={item} />
          </footer>
        ) : !review.open ? null : (
          <footer className="ar-foot" data-late data-fold>
            <div className="ar-says" role="status">
              {(unsure && !won) || asking ? null : day && pay && detail ? (
                <p key={day} className="ar-said">
                  <Say
                    text={t.paidYou}
                    with={{
                      amount: (
                        <b>
                          <Amount
                            minor={pay.minor}
                            currency={detail.currency}
                          />
                        </b>
                      ),
                      name: (
                        <b>
                          <bdi>{item.name}</bdi>
                        </b>
                      ),
                      when: <b>{whenText(day, locale, true)}</b>,
                    }}
                  />
                </p>
              ) : doubt ? null : (
                <>
                  <p className="ar-hint" data-wide>
                    {t.plansTip}
                  </p>
                  <p className="ar-hint" data-slim>
                    {!detail ? (
                      <span className="ap-bone" style={{ inlineSize: 200 }} />
                    ) : later ? (
                      <Say
                        text={t.firstOf}
                        with={{
                          n: String(detail.parts.length),
                          rest: (
                            <Amount minor={rest} currency={detail.currency} />
                          ),
                          total: (
                            <Amount
                              minor={detail.total}
                              currency={detail.currency}
                            />
                          ),
                        }}
                      />
                    ) : (
                      t.single
                    )}
                  </p>
                </>
              )}
              {unsure || asking ? null : doubt ? (
                <p className="ar-doubt">
                  <AlertTriangle size={14} aria-hidden />
                  <span>{doubt}</span>
                </p>
              ) : day && !ways.correct ? (
                <p className="ar-final">{t.final}</p>
              ) : null}
              {unsure && !won ? <Unheard review={review} /> : null}
            </div>
            {unsure ? (
              <div key="checking" className="ar-acts">
                <Recheck review={review} className="ar-go" />
                {unsure === 'approve' && item.tab === 'pending' ? (
                  <button type="button" className="ap-quiet ar-no" disabled>
                    {t.reject}
                  </button>
                ) : null}
              </div>
            ) : asking ? (
              /* The safe answer lands where the hand already is, so pressing twice changes nothing. */
              <div key="turning" className="ar-acts">
                <Hold
                  ref={holdNo}
                  tone="stop"
                  subject={item.id}
                  ready={!busy}
                  busy={busy === 'reject'}
                  done={won}
                  words={{
                    idle: t.holdNo,
                    idleShort: t.holdNoShort,
                    idleTwice: t.rejectGo,
                    holding: t.holding,
                    armed: t.againNo,
                    busy: t.rejecting,
                    done: t.turned,
                  }}
                  onNote={setNote}
                  onConfirm={review.reject}
                />
                <button
                  ref={keep}
                  type="button"
                  className="ap-quiet"
                  disabled={!!busy}
                  onClick={() => {
                    review.setAsking(false);
                    back();
                  }}
                >
                  {t.keep}
                </button>
              </div>
            ) : (
              <div key="placing" className="ar-acts">
                <Hold
                  ref={hold}
                  tone="go"
                  subject={`${item.id} ${day}`}
                  className="ar-go"
                  ready={ready}
                  busy={busy === 'approve'}
                  done={won}
                  light={glow}
                  tip={
                    ready && !note
                      ? say(t.approveAmount, {
                          amount: amountText(pay!.minor, detail!.currency),
                        })
                      : undefined
                  }
                  words={{
                    blocked: day ? undefined : t.needDay,
                    idle: t.holdYes,
                    idleShort: t.holdYesShort,
                    idleTwice: t.approve,
                    holding: t.holding,
                    armed: t.againYes,
                    busy: t.approving,
                    done: t.pastDone,
                  }}
                  onBlocked={() => {
                    if (!busy) rail.current?.focus(true);
                  }}
                  onNote={setNote}
                  onConfirm={approve}
                />
                {item.tab === 'pending' ? (
                  <button
                    type="button"
                    className="ap-quiet ar-no"
                    disabled={!!busy}
                    data-tip={t.k.reject}
                    data-tip-key="X"
                    onClick={() => review.setAsking(true)}
                  >
                    {t.reject}
                  </button>
                ) : null}
              </div>
            )}
            <HoldSays
              note={note}
              no={asking}
              onSwitch={() => (asking ? holdNo : hold).current?.rest()}
            />
          </footer>
        )}
      </div>
    </>
  );
}

/* -------------------------------------------------------------- money */

type RailHandle = { focus: (nudge?: boolean) => void; home: () => void };
type Spot = { x: number; y: number };
/** The payment hangs right on the edge of the days. */
const PILL = 32;

/**
 * One line for the money and one for the days. The payment waits as the first line of the plan, under the amount it came
 * from, and slides along to the day it came on.
 */
function Money({
  item,
  review,
  phone,
  still,
  folding,
  handleRef,
  glow,
  calendar,
  setCalendar,
}: {
  item: Item;
  review: State;
  phone: boolean;
  still: boolean;
  folding: boolean;
  handleRef: RefObject<RailHandle | null>;
  /** The card has one light, and the money carries it. */
  glow: RefObject<HTMLSpanElement | null>;
  calendar: boolean;
  setCalendar: (open: boolean) => void;
}) {
  const { t, locale, rtl } = useWords();
  const params = useSearchParams();
  const { day, setDay, locked, detail, asking, won } = review;
  const go = usePlaces(item.id);
  const today = todayIso();
  const signup = signupIso(item.signup);
  const root = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLSpanElement>(null);
  const token = useRef<HTMLDivElement>(null);
  const ask = useRef<HTMLHeadingElement>(null);
  const [wide, setWide] = useState(0);
  const [end, setEnd] = useState(today);
  const [aim, setAim] = useState<string | null>(null);
  const [spot, setSpot] = useState(day ?? today);
  const drag = useRef<{ x: number; at: number; moved: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = tray.current!;
    const read = () => setWide(el.clientWidth);
    read();
    const seen = new ResizeObserver(read);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  /* Letters that arrive late change how wide the amount is, and the payment stands exactly on it. */
  const [letters, setLetters] = useState(0);
  const lettered = useRef(0);
  useEffect(() => {
    if (document.fonts?.status !== 'loading') return;
    let on = true;
    void document.fonts.ready.then(() => on && setLetters((n) => n + 1));
    return () => {
      on = false;
    };
  }, []);
  /* As many days as there is room for, two weeks at most. */
  const PAD = locale === 'ar' ? 58 : 48;
  const GAP = phone ? 5 : 6;
  const n = Math.max(
    3,
    Math.min(
      14,
      Math.floor((wide - PAD) / (!phone ? 68 : locale === 'ar' ? 62 : 66)),
    ),
  );
  const cell = (wide - PAD) / n - GAP;
  const days = useMemo(
    () => Array.from({ length: n }, (_, i) => shiftDay(end, i - n + 1)),
    [end, n],
  );

  /* Something far away brings its own week with it. */
  const reveal = useCallback(
    (iso: string) => {
      if (iso >= shiftDay(end, 1 - n) && iso <= end) return;
      const to = shiftDay(iso, Math.floor(n / 2));
      setEnd(to > today ? today : to);
    },
    [end, n, today],
  );
  const [seen, setSeen] = useState<string | null>(null);
  /* The first time it comes all the way from the plan; after that it only moves along. */
  const [fresh, setFresh] = useState(true);
  if (seen !== day && wide) {
    setSeen(day);
    setFresh(!seen);
    if (day) {
      setSpot(day);
      reveal(day);
    }
  }
  const roving = days.includes(spot) ? spot : days.at(-1)!;
  const placed = !!day && days.includes(day) ? day : null;

  /* Straight down from the amount in the line above, then along to its day. It never flies back: closing just lets go. */
  const mover = useRef<Mover<Spot> | null>(null);
  const width = useRef(0);
  const level = useRef(0);
  const minor = detail?.parts[0]!.minor ?? item.minor;
  const lay = (el: HTMLElement) => [
    {
      el,
      look: (s: Spot) => ({
        transform: `translate(${s.x}px, ${s.y}px) translateX(-50%)`,
      }),
    },
    {
      el: glow.current,
      look: (s: Spot) => ({
        transform: `translate(${s.x}px, ${s.y + 24}px)`,
      }),
    },
  ];
  const reach = () => {
    const r = root.current!.getBoundingClientRect();
    const d = tray.current!.getBoundingClientRect();
    const half = token.current!.getBoundingClientRect().width / 2;
    const lip = d.right < r.right - 40 || d.left > r.left + 40 ? 12 : 0;
    return {
      r,
      min: d.left - r.left + half - (rtl ? lip : 0),
      max: d.right - r.left - half + (rtl ? 0 : lip),
    };
  };
  useLayoutEffect(() => {
    const el = token.current;
    if (!el || !wide || folding || drag.current?.moved) return;
    const { r, min, max } = reach();
    const at = slot.current!.getBoundingClientRect();
    const y = tray.current!.getBoundingClientRect().top - r.top - PILL;
    level.current = y;
    let to: Spot = { x: at.left + at.width / 2 - r.left, y };
    if (placed) {
      const c = tray
        .current!.querySelector<HTMLElement>(`[data-day="${placed}"]`)!
        .getBoundingClientRect();
      const mid = c.left + c.width / 2 - r.left;
      to = { x: Math.max(min, Math.min(max, mid)), y };
      el.style.setProperty('--off', `${mid - to.x}px`);
      const half = el.getBoundingClientRect().width / 2;
      /* The inside corners only belong where the payment reaches past the day. */
      const past = half - c.width / 2;
      el.toggleAttribute('data-flush-left', past + mid - to.x < 18);
      el.toggleAttribute('data-flush-right', past - mid + to.x < 18);
      const words = ask.current!.firstElementChild!.getBoundingClientRect();
      ask.current!.toggleAttribute(
        'data-under',
        to.x - half < words.right - r.left + 8 &&
          to.x + half > words.left - r.left - 8,
      );
    } else ask.current!.removeAttribute('data-under');
    const parts = lay(el);
    const same = width.current === wide && lettered.current === letters;
    width.current = wide;
    lettered.current = letters;
    if (!mover.current) {
      const pay = root.current
        ?.closest('li')
        ?.querySelector('.ar-line [data-pay] .ap-amount')
        ?.getBoundingClientRect();
      const from =
        placed || !pay
          ? to
          : {
              x: pay.left + pay.width / 2 - r.left,
              y: pay.top + pay.height / 2 - r.top - PILL / 2,
            };
      mover.current = new Mover<Spot>(from, ['x', 'y']);
      if (still || placed) mover.current.jump(to, parts);
      else void mover.current.go(to, 0.34, parts);
    } else if (still || !same) mover.current.jump(to, parts);
    else {
      void mover.current.go(to, fresh ? 0.24 : 0.22, parts);
      if (placed) ripple(tray.current!, el, placed, fresh ? 190 : 90);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measured from what is on screen
  }, [placed, wide, days, still, rtl, folding, minor, letters]);
  useEffect(
    () => () => {
      mover.current?.end();
      mover.current = null;
    },
    [],
  );

  useEffect(() => {
    handleRef.current = {
      focus: (nudge) => {
        tray.current
          ?.querySelector<HTMLElement>('[tabindex="0"][data-day]')
          ?.focus({ preventScroll: true });
        if (nudge && !still)
          tray.current?.animate(
            { transform: ['none', 'translateY(-3px)', 'none'] },
            { duration: 240, easing: 'ease-out' },
          );
      },
      home: () => setEnd(todayIso()),
    };
    return () => {
      handleRef.current = null;
    };
  }, [handleRef, still]);

  const moveTo = (iso: string) => {
    if (iso > today) return;
    if (iso < days[0]!) setEnd(shiftDay(iso, n - 1));
    else if (iso > end) setEnd(iso);
    setSpot(iso);
    requestAnimationFrame(() =>
      tray.current
        ?.querySelector<HTMLElement>(`[data-day="${iso}"]`)
        ?.focus({ preventScroll: true }),
    );
  };
  const under = (x: number) => {
    for (const c of tray.current!.querySelectorAll<HTMLElement>('[data-day]')) {
      const q = c.getBoundingClientRect();
      if (x >= q.left && x <= q.right) return c.dataset.day!;
    }
    return null;
  };

  /* The payment brings its own copy of the day, in its own colour, so no frame of the landing mixes the two. */
  const [ink, setInk] = useState(placed);
  if (placed && placed !== ink) setInk(placed);
  const nearOf = (iso: string) =>
    iso === today
      ? t.today
      : iso === shiftDay(today, -1)
        ? t.yesterday
        : dayBits(iso, locale).short;
  const face = (iso: string) => {
    const d = dayBits(iso, locale);
    return (
      <>
        <span>{nearOf(iso)}</span>
        <b>
          {d.n}
          {/* The month is said once, and again where it changes. */}
          {iso !== days[0] && d.n === '1' ? <small> {d.mon}</small> : null}
        </b>
      </>
    );
  };

  /* The day they signed up says so, under itself. */
  const from = days.indexOf(signup);
  const wait = waitText(item.signup, locale);
  return (
    <div
      ref={root}
      className="ar-money"
      data-fold
      style={{ '--land': fresh ? '165ms' : '40ms' } as never}
      inert={asking}
      data-off={asking || undefined}
      data-placed={!!placed || undefined}
      data-frozen={!!review.unsure || undefined}
    >
      <h2 ref={ask} className="ar-ask" data-late>
        <span>{t.ask}</span>
        {end < today ? (
          <button
            type="button"
            className="ap-link"
            onClick={() => setEnd(today)}
          >
            {t.toToday}
          </button>
        ) : null}
      </h2>

      <div className="ar-tray" ref={tray} data-late>
        <Panel
          open={calendar}
          onOpenChange={setCalendar}
          label={t.calendar}
          side="bottom"
          align="start"
          className="ap-pop ap-cal"
          trigger={
            <button
              type="button"
              className="ar-before"
              disabled={locked}
              style={{ inlineSize: PAD }}
              aria-label={t.another}
              data-tip={calendar ? undefined : t.k.another}
              data-tip-key="D"
            >
              <CalendarDays size={18} aria-hidden />
              <span aria-hidden>{dayBits(days[0]!, locale).mon}</span>
            </button>
          }
        >
          <About item={item} />
          <Month
            value={day}
            signup={signup}
            onPick={(iso) => {
              setDay(iso);
              setCalendar(false);
            }}
          />
        </Panel>
        {days.map((iso) => {
          const d = dayBits(iso, locale);
          return (
            <button
              key={iso}
              type="button"
              className="ar-day"
              data-day={iso}
              data-aim={(aim === iso && iso !== day) || undefined}
              data-today={iso === today || undefined}
              data-signup={iso === signup || undefined}
              data-early={iso < signup || undefined}
              aria-pressed={iso === day}
              aria-disabled={locked || undefined}
              aria-label={`${nearOf(iso)} ${d.n} ${d.mon}. ${say(t.dayLabel, { day: fullDay(iso, locale) })}${iso === signup ? `. ${t.signupMark}` : ''}`}
              tabIndex={iso === roving ? 0 : -1}
              onClick={() => {
                setSpot(iso);
                setDay(iso);
              }}
              onKeyDown={(e) => {
                const by = {
                  ArrowLeft: rtl ? 1 : -1,
                  ArrowRight: rtl ? -1 : 1,
                  PageUp: -7,
                  PageDown: 7,
                }[e.key];
                if (!by || e.ctrlKey || e.metaKey || e.altKey) return;
                e.preventDefault();
                const to = shiftDay(iso, by);
                moveTo(to > today ? today : to);
              }}
            >
              {face(iso)}
            </button>
          );
        })}
      </div>

      <div className="ar-band" data-late>
        {signup <= end ? (
          <span
            className="ar-signed"
            data-out={from < 0 || undefined}
            style={
              {
                '--at': `${from < 0 ? 0 : PAD + GAP + from * (cell + GAP) + cell / 2}px`,
              } as never
            }
          >
            {say(t.signedAgo, { n: wait })}
          </span>
        ) : null}
        <span className="ar-slim-says">{say(t.signedAgo, { n: wait })}</span>
        <span className="ar-slim-go">
          {detail && detail.parts.length > 1 ? (
            <More detail={detail} text={t.scheduleShort} />
          ) : null}
          <Link
            href={go.review(queryFrom((k) => params.get(k)))}
            className="ar-client"
            onClick={(e) => remember(item.id, e.currentTarget)}
          >
            {reviewCopy(locale).full}
          </Link>
        </span>
      </div>

      <div className="ar-slot">
        <span className="ar-num">
          <span ref={slot}>
            <Amount minor={minor} currency={item.currency} />
          </span>
        </span>
        <span
          className="ar-date ar-node"
          data-late
          data-set={!!day || undefined}
          data-tone={day ? 'set' : 'now'}
        >
          {day ? <span key={day}>{shortDay(day, locale, t)}</span> : t.firstPay}
        </span>
      </div>
      <Ledger detail={detail} />

      <div
        ref={token}
        className="ar-token"
        aria-hidden
        data-down={!!placed || undefined}
        data-locked={locked || undefined}
        style={{ '--cell': `${cell}px` } as never}
        onPointerDown={(e) => {
          if (locked || e.button || !mover.current) return;
          drag.current = {
            x: e.clientX,
            at: mover.current.now().x,
            moved: false,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const by = e.clientX - d.x;
          if (!d.moved && Math.abs(by) < 6) return;
          d.moved = true;
          e.currentTarget.dataset.held = '';
          mover.current!.jump(
            { x: d.at + by, y: level.current - 4 },
            lay(e.currentTarget),
          );
          setAim(under(e.clientX));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          delete e.currentTarget.dataset.held;
          if (!d?.moved) return;
          const to = under(e.clientX);
          setAim(null);
          if (to && to !== day) return setDay(to);
          /* Let go somewhere else: back to where it was. */
          void mover.current!.go(
            { x: d.at, y: level.current },
            0.3,
            lay(e.currentTarget),
          );
        }}
        onPointerCancel={(e) => {
          drag.current = null;
          delete e.currentTarget.dataset.held;
          setAim(null);
        }}
      >
        <i>
          {ink ? (
            <span className="ar-ink" data-today={ink === today || undefined}>
              {won ? (
                <svg viewBox="0 0 24 24" width="26" height="26">
                  <path d="M6 12.6l4 4 8-9" pathLength={1} />
                </svg>
              ) : (
                face(ink)
              )}
            </span>
          ) : null}
        </i>
        <span>
          <Amount minor={minor} currency={item.currency} />
        </span>
      </div>
    </div>
  );
}

/** Money has weight: the day it lands on gives a little, and the days beside it feel it. */
function ripple(
  tray: HTMLElement,
  token: HTMLElement,
  day: string,
  after: number,
) {
  const all = [...tray.querySelectorAll<HTMLElement>('[data-day]')];
  const at = all.findIndex((x) => x.dataset.day === day);
  const rtl = getComputedStyle(tray).direction === 'rtl' ? -1 : 1;
  all.forEach((x, i) => {
    const d = i - at;
    const far = Math.abs(d);
    if (far > 4) return;
    const dip = far ? 4.4 / far : 3;
    x.animate(
      {
        translate: ['0 0', `0 ${dip}px`, `0 ${-dip * 0.28}px`, '0 0'],
        rotate: [
          '0deg',
          `${d ? (Math.sign(d) * rtl * 2.6) / far : 0}deg`,
          '0deg',
          '0deg',
        ],
        offset: [0, 0.32, 0.7, 1],
      },
      { duration: 420, delay: after + far * 26, easing: 'ease-out' },
    );
  });
  token.animate(
    {
      translate: ['0 0', '0 3px', '0 -0.8px', '0 0'],
      offset: [0, 0.32, 0.7, 1],
    },
    { duration: 420, delay: after, easing: 'ease-out' },
  );
}

/* ------------------------------------------------------------- ledger */

function afterText(
  p: { offset: number | null },
  t: ReturnType<typeof useWords>['t'],
  l: 'en' | 'ar',
) {
  return p.offset === null
    ? t.noDay
    : p.offset
      ? say(t.afterPlans, { n: daysText(p.offset, l) })
      : t.sameDay;
}
/** What a payment's line says: what really happened to it, or when it falls due. */
function useCaption(detail: Detail | null) {
  const { t, locale } = useWords();
  const today = todayIso();
  return (p: Detail['parts'][number]) => {
    const day = (iso: string) => fullDay(iso, locale, false);
    if (detail?.tab === 'approved') {
      if (p.seq === 1 && detail.receipt)
        return {
          tone: 'in',
          text: say(t.recordedOn, { day: day(detail.receipt) }),
        };
      const due = detail.dues?.find((d) => d.seq === p.seq);
      if (due?.paid && (due.collected ?? due.due))
        return {
          tone: 'in',
          text: say(t.recordedOn, { day: day((due.collected ?? due.due)!) }),
        };
      if (due?.due)
        return due.due < today
          ? { tone: 'late', text: say(t.wasDue, { day: day(due.due) }) }
          : { tone: 'out', text: say(t.dueOn, { day: day(due.due) }) };
    }
    return {
      tone: 'out',
      text: p.seq === 1 ? t.payNow : afterText(p, t, locale),
    };
  };
}

/** The rest of the plan under the payment being placed: same column, same digits, plainly not money yet. */
function Ledger({ detail }: { detail: Detail | null }) {
  const { t } = useWords();
  const caption = useCaption(detail);
  if (!detail)
    return (
      <div className="ar-rest" data-late>
        <span className="ap-bone" style={{ inlineSize: 180 }} />
      </div>
    );
  const rest = detail.parts.slice(1);
  if (!rest.length)
    return (
      <p className="ar-rest ar-only" data-late>
        {t.onlyPay}
      </p>
    );
  const shown = rest.length > 2 ? rest.slice(0, 1) : rest;
  return (
    <ol className="ar-rest" data-late>
      {shown.map((p) => (
        <li key={p.seq}>
          <span className="ar-num">
            <Amount minor={p.minor} currency={detail.currency} />
          </span>
          <span className="ar-node">{caption(p).text}</span>
        </li>
      ))}
      {rest.length > shown.length ? (
        <li>
          <More
            detail={detail}
            text={say(t.more, { n: String(rest.length - shown.length) })}
          />
        </li>
      ) : null}
      <Total detail={detail} />
    </ol>
  );
}
const Total = ({ detail }: { detail: Detail }) => {
  const { t } = useWords();
  return (
    <li className="ar-total">
      <span className="ar-num">
        <Amount minor={detail.total} currency={detail.currency} />
      </span>
      <span>{t.inAll(detail.parts.length)}</span>
    </li>
  );
};
function More({ detail, text }: { detail: Detail; text: string }) {
  const { t } = useWords();
  const [all, setAll] = useState(false);
  return (
    <Panel
      open={all}
      onOpenChange={setAll}
      label={t.schedule}
      side="top"
      align="end"
      className="ap-pop"
      trigger={
        <button type="button" className="ap-link ar-more">
          {text}
        </button>
      }
    >
      <Schedule detail={detail} />
    </Panel>
  );
}
function Schedule({ detail }: { detail: Detail }) {
  const { t } = useWords();
  const caption = useCaption(detail);
  return (
    <div className="ap-plan ln-scroll">
      <h2>{t.schedule}</h2>
      <ol>
        {detail.parts.map((p) => {
          const c = caption(p);
          return (
            <li key={p.seq} data-tone={c.tone}>
              <i aria-hidden>
                {c.tone === 'in' ? <Check size={12} strokeWidth={3} /> : p.seq}
              </i>
              <span>{c.text}</span>
              <Amount minor={p.minor} currency={detail.currency} />
            </li>
          );
        })}
        <li data-total>
          <span>{t.inAll(detail.parts.length)}</span>
          <Amount minor={detail.total} currency={detail.currency} />
        </li>
      </ol>
      <p>{t.plansTip}</p>
    </div>
  );
}
