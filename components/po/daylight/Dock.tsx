'use client';

/** One place for everything that is not saved yet. It is born from the control that was touched and says exactly what will change. */
import { ArrowRight, Check, Undo2, X } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { Edit } from './edit';
import { QUICK, RISE } from './Sky';
import { useDay } from './store';
import { still } from './ui';

/** The last thing a hand was on, so that what comes out of it knows where to start. */
let hand: DOMRect | null = null;
if (typeof window !== 'undefined')
  for (const k of ['pointerup', 'keyup'] as const)
    window.addEventListener(
      k,
      (e) => {
        const el = (e.target as HTMLElement | null)?.closest?.(
          '.dl-in button, .dl-in input, .dl-in [role=slider]',
        );
        if (el && !el.closest('.dl-dock')) hand = el.getBoundingClientRect();
      },
      true,
    );
/** Tells the page how high it is, so that nothing ever has to stay under it. */
export function useRoom(el: RefObject<HTMLElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const me = el.current;
    const page = me?.closest<HTMLElement>('.dl-in');
    if (!on || !me || !page) return;
    const see = () =>
      page.style.setProperty('--dock', `${Math.ceil(me.offsetHeight)}px`);
    see();
    const ro = new ResizeObserver(see);
    ro.observe(me);
    return () => {
      ro.disconnect();
      page.style.removeProperty('--dock');
    };
  }, [el, on]);
}

export function Dock({ edit, phone }: { edit: Edit; phone: boolean }) {
  const { n } = useDay();
  const { changes, state, why, wrong, save, undo } = edit;
  const on = changes.length > 0;
  /* It stays a moment to say that it was saved. */
  const [done, setDone] = useState(false);
  const [there, setThere] = useState(on);
  const [last, setLast] = useState(changes);
  const [open, setOpen] = useState(false);
  if (on && !there) setThere(true);
  if (on && JSON.stringify(last) !== JSON.stringify(changes)) setLast(changes);
  if (on && done) setDone(false);
  if (!there && open) setOpen(false);
  const el = useRef<HTMLDivElement>(null);
  useRoom(el, there);
  useLayoutEffect(() => {
    if (!there || !el.current || still()) return;
    const me = el.current;
    const b = me.getBoundingClientRect();
    const a = hand;
    const dx = a ? a.left + a.width / 2 - (b.left + b.width / 2) : 0;
    const dy = a
      ? Math.min(a.top + a.height / 2 - (b.top + b.height / 2), 40)
      : 60;
    const run = me.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(0.24, 0.5)`,
          opacity: 0,
        },
        { opacity: 1, offset: 0.16 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: RISE.duration * 0.86, easing: RISE.easing },
    );
    me.firstElementChild?.animate(
      [
        { opacity: 0, filter: 'blur(6px)' },
        { opacity: 0, filter: 'blur(6px)', offset: 0.28 },
        { opacity: 1, filter: 'none' },
      ],
      { duration: 420, easing: 'ease-out' },
    );
    return () => run.cancel();
  }, [there]);
  /* It takes the size of what it says, and never jumps to it. What it says keeps its own shape while the edge moves around it. */
  const size = useRef<{ w: number; h: number } | null>(null);
  const run = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const me = el.current;
    if (!me) return void (size.current = null);
    /* What it says has its own size whatever the edge around it is doing, so a movement is only sent somewhere else when that changes. */
    const kid = me.children[
      me.dataset.done === undefined ? 0 : 1
    ] as HTMLElement;
    const now = { w: kid.offsetWidth, h: kid.offsetHeight };
    const was = size.current;
    if (was && Math.abs(was.w - now.w) < 8 && Math.abs(was.h - now.h) < 3)
      return;
    const seen =
      run.current?.playState === 'running'
        ? { w: me.offsetWidth, h: me.offsetHeight }
        : was;
    run.current?.cancel();
    size.current = now;
    if (!seen || still()) return;
    run.current = me.animate(
      [
        { width: `${seen.w}px`, height: `${seen.h}px` },
        { width: `${now.w}px`, height: `${now.h}px` },
      ],
      { duration: QUICK.duration, easing: QUICK.easing },
    );
  });
  useEffect(() => {
    if (on || !there) return;
    const id = window.setTimeout(
      () => {
        setThere(false);
        setDone(false);
      },
      done ? 1150 : 240,
    );
    return () => window.clearTimeout(id);
  }, [on, there, done]);
  if (!there) return null;
  const show = on ? changes : last;
  /* On a phone it is one line, whatever changed. The rest is one press away. */
  const few = open ? show : show.slice(0, phone ? 1 : 3);
  const saved = done && !on;
  const failed = state === 'failed';
  const fix = wrong && n.fix[wrong];
  const say = failed
    ? ((why && n.why[why]) ?? n.bad)
    : fix ||
      (show.some((c) => c.key === 'share')
        ? n.shareNew
        : show.some((c) => c.key === 'prices')
          ? n.forNew
          : null);
  return (
    <div className="dl-dock-at">
      <div
        ref={el}
        className="dl-dock"
        role="region"
        aria-label={n.held}
        data-out={(!on && !done) || undefined}
        data-done={saved || undefined}
      >
        <div className="dl-dock-in" inert={saved} hidden={saved}>
          <ul>
            {few.map((c) => (
              <li key={c.key}>
                <span>{n.part[c.key]}</span>
                {c.to ? (
                  <b>
                    <bdi>{c.from}</bdi>
                    <ArrowRight
                      className="wx-flip"
                      size={14}
                      strokeWidth={2.4}
                      aria-hidden
                    />
                    <bdi>{c.to}</bdi>
                  </b>
                ) : null}
                <button
                  type="button"
                  aria-label={n.undoOne(n.part[c.key])}
                  title={n.undoOne(n.part[c.key])}
                  onClick={() => undo(c.key)}
                >
                  <X size={13} strokeWidth={2.6} aria-hidden />
                </button>
              </li>
            ))}
            {show.length > few.length ? (
              <li data-more>
                <button
                  type="button"
                  className="dl-quiet"
                  onClick={() => setOpen(true)}
                >
                  {n.others(show.length - few.length)}
                </button>
              </li>
            ) : null}
          </ul>
          <span className="dl-dock-do">
            <button
              type="button"
              className="dl-quiet"
              disabled={state === 'busy'}
              onClick={() => undo()}
            >
              <Undo2 size={16} strokeWidth={2.1} aria-hidden />
              {n.undoAll}
            </button>
            <button
              type="button"
              className="wx-btn"
              data-main
              disabled={state === 'busy' || !!wrong || !edit.ready}
              onClick={async () => {
                if (await save()) setDone(true);
              }}
            >
              {state === 'busy' ? <i className="wx-spin" /> : null}
              {state === 'busy'
                ? n.saving
                : failed && why !== 'changed_elsewhere'
                  ? n.again
                  : n.save(changes.length)}
            </button>
          </span>
          {say ? (
            <p
              role={failed ? 'alert' : undefined}
              data-bad={failed || !!fix || undefined}
            >
              {say}
            </p>
          ) : null}
        </div>
        <span className="dl-dock-yes" role="status">
          {saved ? (
            <>
              <Check size={18} strokeWidth={2.8} aria-hidden />
              {n.saved}
            </>
          ) : null}
        </span>
      </div>
    </div>
  );
}
