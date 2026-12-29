'use client';

/* eslint react-hooks/immutability: off, react-hooks/preserve-manual-memoization: off, react-hooks/set-state-in-effect: off --
   Measured layout, drags and movement read and write the page itself, before it is painted. The rules are about code
   the React compiler may rewrite, and it leaves these components as they are. */

/*
 * The lab in one hand. The same plan and the same marks, but its own way of working: a strip of days joined to the sheet,
 * two-line exercises, and numbers that are set with the thumb on a ruler at the bottom, never on a system keyboard unless
 * it is asked for. Swiping the sheet goes to the next day; holding an exercise lifts it.
 */
import { Dialog } from 'radix-ui';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Ellipsis,
  FlipHorizontal2,
  Heart,
  HeartOff,
  History,
  Keyboard,
  Link2,
  Moon,
  NotebookPen,
  Pause,
  Plus,
  Redo2,
  Rows2,
  Rows4,
  SlidersHorizontal,
  Sun,
  Timer,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  addAlternative,
  nudgeField,
  patchDay,
  readField,
  removeAlternative,
  setField,
  setSides,
  setTechnique,
  setTempo,
  setTimed,
  type Field,
} from '../../lib/workout-lab/ops';
import {
  REST_MAX,
  rirOf,
  warmups,
  working,
  type Day,
  type Id,
  type Item,
  type Range,
} from '../../lib/workout-lab/types';
import {
  about,
  copyDayText,
  giveReps,
  givePreset,
  giveUsual,
  habitOf,
  misread,
  dayName,
  doubleDay,
  dropDay,
  dropPicks,
  duplicate,
  moveTo,
  newDay,
  note,
  notFor,
  openDay,
  pick,
  presets,
  remove,
  replaceWith,
  say,
  together,
  turnDay,
} from './actions';
import type { Exercise } from './data/library';
import { dragItems } from './drag';
import {
  ClientFacts,
  PlanName,
  PublishButton,
  redoStep,
  undoStep,
  usePlanEntries,
} from './Header';
import { Elsewhere, useBehind } from './Elsewhere';
import { DayMarks, Marks } from './Marks';
import { capture, MOVE, reduced } from './motion';
import { WeekMarks } from './Muscles';
import { cellText, fieldName, FIELDS, readCell } from './Num';
import { PasteDraft } from './Paste';
import { Review } from './Review';
import { Pace, SetStrip } from './Row';
import { DayTitle, earlier, groupsOf, Total } from './Session';
import { Bring, Versions } from './Side';
import { showDense } from './keys';
import { instead, look, opinion } from './suggest';
import { Tools } from './Tools';
import { exercise, useLab, useLabStore, useShown, type Lab } from './store';
import { Icon } from './ui';
import { TemplateFacts, unsaved } from './Template';
import { PlanNote, WeekPanel } from './Week';
import { whose } from './whose';
import { WritingLine } from './Write';
import {
  EQUIP,
  exercises,
  half,
  minutes,
  MUSCLE,
  numbersText,
  rangeText,
  REGION,
  restText,
  rirShort,
} from './words';

/* ---- a sheet that comes from below and can be thrown back ---- */
export function Sheet({
  open,
  onClose,
  title,
  children,
  tall,
  bare,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  tall?: boolean;
  bare?: boolean;
}) {
  const { locale } = useLabStore().get();
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<{ y: number; t: number; dy: number } | null>(null);
  const t = useLabStore().t;
  const opener = useRef<HTMLElement | null>(null);
  /* A note is kept when its field is left. However the sheet goes, the field is left first. */
  const shut = () => {
    const at = document.activeElement;
    if (at instanceof HTMLElement && box.current?.contains(at)) at.blur();
    onClose();
  };
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) shut();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="ec-veil" />
        <Dialog.Content
          ref={box}
          className="ec-sheet"
          data-tall={tall ? '' : undefined}
          data-bare={bare ? '' : undefined}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          lang={locale}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const at = document.activeElement;
            opener.current =
              at instanceof HTMLElement && at !== document.body ? at : null;
            box.current?.focus({ preventScroll: true });
          }}
          /* Back to where it was opened from, unless the sheet has sent the hand somewhere else. */
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const at = document.activeElement;
            if (!at || at === document.body || !at.isConnected)
              opener.current?.focus({ preventScroll: true });
          }}
        >
          <header
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              from.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const f = from.current;
              if (!f || !box.current) return;
              f.dy = e.clientY - f.y;
              box.current.style.transition = 'none';
              box.current.style.transform = `translateY(${f.dy > 0 ? f.dy : f.dy * 0.12}px)`;
            }}
            onPointerUp={(e) => {
              const f = from.current,
                node = box.current;
              from.current = null;
              if (!f || !node) return;
              const speed = f.dy / Math.max(1, e.timeStamp - f.t);
              if (f.dy > node.offsetHeight * 0.32 || speed > 0.55)
                return shut();
              node.style.transition = `transform 260ms ${MOVE}`;
              node.style.transform = '';
            }}
            onPointerCancel={() => {
              from.current = null;
              if (box.current) box.current.style.transform = '';
            }}
          >
            <i aria-hidden />
            <Dialog.Title dir="auto">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="ec-icon"
                aria-label={t('اقفل', 'Close')}
              >
                <X size={19} aria-hidden />
              </button>
            </Dialog.Close>
          </header>
          <div className="ec-sheet-in" data-scroll="">
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * A button beside something that is flicked. After a flick the browser may swallow the next tap's click, so this answers
 * when the finger lifts; the click stays for the keyboard and for whatever the finger did not already do.
 */
function Tap({
  onTap,
  onHold,
  ...rest
}: { onTap: () => void; onHold?: () => void } & Omit<
  React.ComponentProps<'button'>,
  'onClick' | 'onPointerDown' | 'onPointerUp'
>) {
  const from = useRef<{ x: number; y: number } | null>(null),
    done = useRef(0),
    timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      {...rest}
      onPointerDown={(e) => {
        from.current = e.button ? null : { x: e.clientX, y: e.clientY };
        if (onHold && !e.button) {
          const at = e.timeStamp;
          timer.current = setTimeout(() => {
            if (!from.current) return;
            from.current = null;
            done.current = at + 1200;
            navigator.vibrate?.(8);
            onHold();
          }, 460);
        }
        /* What it does may take this button away. A late click must not land on whatever is under the finger then, so it is
           stopped on the button itself, which hears the end of its own touch even after it has gone. */
        if (e.pointerType === 'touch')
          e.currentTarget.addEventListener(
            'touchend',
            (end) => {
              if (end.cancelable) end.preventDefault();
            },
            { once: true, passive: false },
          );
      }}
      onPointerMove={(e) => {
        const f = from.current;
        if (f && Math.hypot(e.clientX - f.x, e.clientY - f.y) > 10)
          clearTimeout(timer.current);
      }}
      onPointerCancel={() => {
        from.current = null;
        clearTimeout(timer.current);
      }}
      onContextMenu={(e) => {
        if (onHold) e.preventDefault();
      }}
      onPointerUp={(e) => {
        const f = from.current;
        from.current = null;
        clearTimeout(timer.current);
        if (!f || Math.hypot(e.clientX - f.x, e.clientY - f.y) > 10) return;
        done.current = e.timeStamp;
        e.currentTarget.focus({ preventScroll: true });
        onTap();
      }}
      onClick={(e) => {
        if (e.timeStamp - done.current < 700 && e.detail) return;
        onTap();
      }}
    />
  );
}

/* ---- the days ---- */
function Strip({ onHold }: { onHold: (day: Day) => void }) {
  const lab = useLabStore();
  const t = lab.t;
  const shown = useShown();
  const dayId = useLab((s) => s.dayId);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const node =
      list.current?.querySelector<HTMLElement>('[aria-current]')?.parentElement;
    if (!node || !list.current) return;
    const r = node.getBoundingClientRect(),
      b = list.current.getBoundingClientRect();
    if (r.left < b.left || r.right > b.right)
      node.scrollIntoView({
        inline: 'center',
        block: 'nearest',
        behavior: reduced() ? 'auto' : 'smooth',
      });
  }, [dayId]);
  return (
    <ol
      className="ec-strip-days"
      ref={list}
      aria-label={t('أيام الخطة', 'Days of the plan')}
    >
      {shown.days.map((d, i) => (
        <li key={d.id} data-drop-day={d.id} data-drop-end="" data-day={d.id}>
          <Tap
            aria-current={d.id === dayId || undefined}
            data-rest={d.kind === 'rest' ? '' : undefined}
            aria-label={`${t(`يوم ${i + 1}`, `Day ${i + 1}`)}: ${d.title || (d.kind === 'rest' ? t('راحة', 'Rest') : t('من غير اسم', 'untitled'))}`}
            onHold={() => onHold(d)}
            onTap={() => {
              if (d.id !== dayId) slideTo(lab, d.id);
            }}
          >
            <b>{i + 1}</b>
            <DayMarks sets={d.items.reduce((a, x) => a + working(x), 0)} />
          </Tap>
        </li>
      ))}
      <li>
        <button
          type="button"
          className="ec-strip-new"
          aria-label={t('زوّد يوم', 'Add a day')}
          onClick={() => newDay(lab, 'session')}
        >
          <Plus size={17} aria-hidden />
        </button>
      </li>
    </ol>
  );
}

/** To another day, from the side it is on. */
function slideTo(lab: Lab, id: Id, from = 0) {
  const { days } = lab.get().program;
  const at = days.findIndex((d) => d.id === lab.get().dayId),
    to = days.findIndex((d) => d.id === id);
  if (to < 0) return;
  const side = Math.sign(to - at) * (lab.get().locale === 'ar' ? -1 : 1);
  openDay(lab, id, true);
  if (reduced()) return;
  requestAnimationFrame(() => {
    const node = document.querySelector<HTMLElement>('.ec-ph-sheet > *');
    node?.animate(
      [
        { transform: `translateX(${side * 38 + from * 0.25}px)`, opacity: 0.2 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 260, easing: MOVE },
    );
  });
}

/* ---- one exercise ---- */
const PhoneRow = memo(function PhoneRow({
  item,
  was,
  start,
  before,
  group,
  active,
  onField,
  onOpen,
}: {
  item: Item;
  was?: Item | null;
  start: number;
  before: number;
  group?: string;
  active: Field | null;
  onField: (item: Item, f: Field) => void;
  onOpen: (item: Item) => void;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const e = exercise(item.ex);
  const picked = useLab((s) => s.picked.has(item.id));
  const picking = useLab((s) => s.picked.size > 0);
  const hold = useRef<{
    timer: ReturnType<typeof setTimeout>;
    x: number;
    y: number;
    on: boolean;
  } | null>(null);
  const fresh = was === null;
  const range = item.seconds ?? item.reps;
  const said = [
    item.tempo && `${t('تمبو', 'Tempo')} \u200e${item.tempo.join('-')}`,
    item.technique &&
      (item.technique.kind === 'drop'
        ? t('آخرها دروب سيت', 'last set drops')
        : t('ريست بوز', 'rest-pause')),
    item.perSide && t('كل جنب لوحده', 'each side'),
    item.note,
    !item.note &&
      item.alts.length > 0 &&
      t(
        `أو ${item.alts.map((a) => lab.nameOf(a)).join('، ')}`,
        `or ${item.alts.map((a) => lab.nameOf(a)).join(', ')}`,
      ),
  ].filter(Boolean) as string[];
  /* Held still for a moment: it lifts. Let go without moving and it is chosen; move and it is carried. */
  const down = (ev: React.PointerEvent<HTMLElement>) => {
    if (ev.button) return;
    const node = ev.currentTarget,
      id = ev.pointerId,
      at = { x: ev.clientX, y: ev.clientY };
    const kept = {
      button: 0,
      currentTarget: node,
      clientX: at.x,
      clientY: at.y,
    } as unknown as React.PointerEvent<HTMLElement>;
    hold.current = {
      ...at,
      on: false,
      timer: setTimeout(() => {
        if (!hold.current) return;
        hold.current.on = true;
        navigator.vibrate?.(8);
        const block = (te: TouchEvent) => te.preventDefault();
        window.addEventListener('touchmove', block, { passive: false });
        window.addEventListener(
          'pointerup',
          () => window.removeEventListener('touchmove', block),
          { once: true },
        );
        window.addEventListener(
          'pointercancel',
          () => window.removeEventListener('touchmove', block),
          { once: true },
        );
        dragItems(kept, lab, about(lab, item.id), () =>
          pick(lab, item.id, 'toggle'),
        );
        node
          .closest('li')
          ?.animate(
            [
              { transform: 'none' },
              { transform: 'scale(0.985)' },
              { transform: 'none' },
            ],
            { duration: 240, easing: MOVE },
          );
      }, 340),
    };
    void id;
  };
  const stop = () => {
    clearTimeout(hold.current?.timer);
  };
  const token = (f: Field, body: React.ReactNode) => (
    <Tap
      key={f}
      data-field={f}
      data-on={active === f ? '' : undefined}
      data-fresh={
        was && was !== item && cellText(was, f) !== cellText(item, f)
          ? ''
          : undefined
      }
      aria-label={`${e[locale]}, ${fieldName(lab, f)}: ${cellText(item, f) || t('فاضية', 'empty')}`}
      onTap={() => {
        if (hold.current?.on) return;
        /* A number of a chosen one speaks for all of them. */ if (
          picking &&
          !picked
        )
          pick(lab, item.id, 'toggle');
        else onField(item, f);
      }}
    >
      {body}
    </Tap>
  );
  return (
    <li
      className="ec-ph-row"
      data-row={item.id}
      data-fly={`i:${item.id}`}
      data-fly-new={fresh ? undefined : ''}
      data-picked={picked ? '' : undefined}
      data-active={active ? '' : undefined}
      data-group={group}
      data-main={e.primary}
      data-help={e.secondary.join(' ')}
      data-ghost={fresh ? '' : undefined}
      onPointerDown={down}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onContextMenu={(ev) => ev.preventDefault()}
      onPointerMove={(ev) => {
        const h = hold.current;
        if (h && !h.on && Math.hypot(ev.clientX - h.x, ev.clientY - h.y) > 8)
          stop();
      }}
    >
      <Tap
        className="ec-ph-name"
        onTap={() => {
          if (hold.current?.on) return;
          if (picking) pick(lab, item.id, 'toggle');
          else onOpen(item);
        }}
      >
        <small dir="ltr">
          {picked ? (
            <Check size={15} strokeWidth={2.6} aria-hidden />
          ) : (
            item.sets.length > 0 && <>{minutes(start)}′</>
          )}
        </small>
        <b dir="auto">{e[locale]}</b>
        {said.length > 0 && <span dir="auto">{said.join(t('، ', ', '))}</span>}
      </Tap>
      <div className="ec-ph-n">
        {token(
          'sets',
          <>
            <Marks
              warm={warmups(item)}
              work={working(item)}
              was={fresh ? 0 : was && was !== item ? working(was) : undefined}
              before={before}
              max={62}
            />
            <span className="ec-mini" aria-hidden>
              <Marks
                work={working(item)}
                before={before}
                size="line"
                max={15}
              />
            </span>
            <span>{working(item) || '–'}</span>
          </>,
        )}
        {token(
          'reps',
          <span dir="ltr">
            {rangeText(range) || '–'}
            {item.seconds && <small>{t('ث', 's')}</small>}
          </span>,
        )}
        {token('rir', <span dir="ltr">{rirShort(rirOf(item)) || '–'}</span>)}
        {token(
          'rest',
          <span dir="ltr">
            {item.rest === null ? '–' : restText(item.rest)}
          </span>,
        )}
      </div>
    </li>
  );
});

/* ---- the number, riding on its ruler ---- */
type Scale = {
  step: number;
  min: number;
  max: number;
  px: number;
  say: (n: number) => string | null;
};
const scaleOf = (field: Field, timed: boolean): Scale =>
  field === 'sets'
    ? { step: 1, min: 0, max: 12, px: 42, say: String }
    : field === 'rir'
      ? { step: 1, min: 0, max: 5, px: 58, say: String }
      : field === 'rest'
        ? {
            step: 15,
            min: 0,
            max: REST_MAX,
            px: 21,
            say: (n) => (n % 30 ? null : restText(n)),
          }
        : timed
          ? {
              step: 5,
              min: 5,
              max: 300,
              px: 21,
              say: (n) => (n % 15 ? null : String(n)),
            }
          : {
              step: 1,
              min: 1,
              max: 50,
              px: 23,
              say: (n) => (n % 2 && n !== 1 ? null : String(n)),
            };
type Span2 = { min: number; max: number };
/**
 * The ruler slides under a fixed place. A range is a band lying on it: pull the ruler and both ends change together, pull
 * one end of the band and only that end does.
 */
function Ruler({
  scale: S,
  value,
  range,
  onLive,
  onSet,
  label,
}: {
  scale: Scale;
  value: Span2;
  range: boolean;
  onLive: (v: Span2) => void;
  onSet: (v: Span2) => void;
  label: string;
}) {
  const strip = useRef<HTMLDivElement>(null),
    band = useRef<HTMLElement>(null),
    box = useRef<HTMLDivElement>(null);
  const from = useRef<{
    x: number;
    last: number;
    t: number;
    v: number;
    what: 'all' | 'min' | 'max';
    now: Span2;
    moved: boolean;
  } | null>(null);
  const fit = (n: number) => Math.min(S.max, Math.max(S.min, n));
  const mid = (v: Span2) => (v.min + v.max) / 2;
  const snap = (n: number) => S.min + Math.round((n - S.min) / S.step) * S.step;
  const slide = (v: Span2) => {
    const w = v.max - v.min;
    const min = Math.min(S.max - w, Math.max(S.min, v.min));
    return { min, max: min + w };
  };
  const put = (c: number, ms = 0) => {
    const n = strip.current;
    if (!n) return;
    n.style.transition =
      ms && !reduced()
        ? `transform ${ms}ms cubic-bezier(0.23, 1, 0.32, 1)`
        : 'none';
    n.style.transform = `translateX(${((S.min - c) / S.step) * S.px}px)`;
  };
  const lay = (v: Span2, c: number, ms = 0) => {
    const n = band.current;
    if (!n) return;
    n.style.transition =
      ms && !reduced()
        ? `left ${ms}ms cubic-bezier(0.23, 1, 0.32, 1), width ${ms}ms cubic-bezier(0.23, 1, 0.32, 1)`
        : 'none';
    n.style.left = `calc(50% + ${((v.min - c) / S.step) * S.px - 11}px)`;
    n.style.width = `${((v.max - v.min) / S.step) * S.px + 22}px`;
  };
  useLayoutEffect(() => {
    if (from.current) return;
    put(mid(value), 240);
    lay(
      value,
      mid(value),
      240,
    ); /* eslint-disable-next-line react-hooks/exhaustive-deps -- it follows the value */
  }, [value.min, value.max, S.px]);
  const count = Math.round((S.max - S.min) / S.step) + 1;
  return (
    <div
      ref={box}
      className="ec-ruler"
      dir="ltr"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuenow={value.min}
      aria-valuemin={S.min}
      aria-valuemax={S.max}
      aria-valuetext={
        value.min === value.max
          ? (S.say(value.min) ?? restText(value.min))
          : `${value.min} - ${value.max}`
      }
      onKeyDown={(e) => {
        const by =
          e.key === 'ArrowRight' || e.key === 'ArrowUp'
            ? S.step
            : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
              ? -S.step
              : 0;
        if (!by) return;
        e.preventDefault();
        e.stopPropagation();
        onSet(
          e.shiftKey && range
            ? { min: value.min, max: Math.max(value.min, fit(value.max + by)) }
            : slide({ min: value.min + by, max: value.max + by }),
        );
      }}
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect(),
          x = e.clientX - r.left - r.width / 2;
        const half = (((value.max - value.min) / S.step) * S.px) / 2;
        const what =
          range && Math.abs(x - half) < 20 && x > 0
            ? 'max'
            : range && Math.abs(x + half) < 20 && x < 0
              ? 'min'
              : 'all';
        from.current = {
          x: e.clientX,
          last: e.clientX,
          t: e.timeStamp,
          v: 0,
          what,
          now: value,
          moved: false,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        if (band.current) band.current.dataset.end = what;
      }}
      onPointerMove={(e) => {
        const f = from.current;
        if (!f) return;
        const dx = e.clientX - f.x,
          dt = Math.max(1, e.timeStamp - f.t);
        if (!f.moved && Math.abs(dx) < 4) return;
        f.moved = true;
        f.v = f.v * 0.6 + ((e.clientX - f.last) / dt) * 0.4;
        f.last = e.clientX;
        f.t = e.timeStamp;
        const by = (dx / S.px) * S.step;
        let next: Span2;
        if (f.what === 'all') {
          const c = mid(value) - by,
            w = (value.max - value.min) / 2,
            lo = S.min + w,
            hi = S.max - w;
          put(
            c < lo ? lo - (lo - c) * 0.25 : c > hi ? hi + (c - hi) * 0.25 : c,
          );
          const min = snap(Math.min(hi, Math.max(lo, c)) - w);
          next = { min, max: min + value.max - value.min };
        } else {
          next =
            f.what === 'max'
              ? {
                  min: value.min,
                  max: Math.max(value.min, fit(snap(value.max + by))),
                }
              : {
                  min: Math.min(value.max, fit(snap(value.min + by))),
                  max: value.max,
                };
          lay(
            f.what === 'max'
              ? { min: value.min, max: Math.max(value.min, value.max + by) }
              : { min: Math.min(value.max, value.min + by), max: value.max },
            mid(value),
          );
        }
        if (next.min !== f.now.min || next.max !== f.now.max) {
          f.now = next;
          navigator.vibrate?.(3);
          onLive(next);
        }
      }}
      onPointerUp={(e) => {
        const f = from.current;
        from.current = null;
        if (band.current) delete band.current.dataset.end;
        if (!f) return;
        let next = f.now;
        if (!f.moved) {
          const r = box.current!.getBoundingClientRect(),
            n = snap(
              mid(value) + ((e.clientX - r.left - r.width / 2) / S.px) * S.step,
            );
          next = slide(
            range
              ? {
                  min:
                    n -
                    Math.floor((value.max - value.min) / S.step / 2) * S.step,
                  max:
                    n -
                    Math.floor((value.max - value.min) / S.step / 2) * S.step +
                    value.max -
                    value.min,
                }
              : { min: n, max: n },
          );
        } else if (f.what === 'all' && Math.abs(f.v) > 0.25) {
          const by = snap(S.min + ((f.v * 110) / S.px) * S.step) - S.min;
          next = slide({ min: f.now.min - by, max: f.now.max - by });
        }
        put(mid(next), 280);
        lay(next, mid(next), 280);
        onSet(next);
      }}
      onPointerCancel={() => {
        from.current = null;
        put(mid(value), 200);
        lay(value, mid(value), 200);
        onLive(value);
      }}
    >
      <div ref={strip}>
        {Array.from({ length: count }, (_, i) => {
          const n = S.min + i * S.step,
            said = S.say(n);
          return (
            <i
              key={i}
              data-big={said ? '' : undefined}
              style={{ left: i * S.px }}
            >
              {said && <span>{said}</span>}
            </i>
          );
        })}
      </div>
      {range ? (
        <b ref={band} className="ec-ruler-band" aria-hidden />
      ) : (
        <b className="ec-ruler-line" aria-hidden />
      )}
    </div>
  );
}

function NumberBar({
  item,
  field,
  onField,
  onClose,
  onGo,
  onMuscle,
}: {
  item: Item;
  field: Field;
  onField: (f: Field) => void;
  onClose: () => void;
  onGo: (by: 1 | -1) => void;
  onMuscle: (m: string) => void;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const [typing, setTyping] = useState<string | null>(null);
  const program = useLab((s) => s.program);
  const shown = useShown();
  const day =
    program.days.find((d) => d.items.some((i) => i.id === item.id)) ?? null;
  const at = day?.items.findIndex((i) => i.id === item.id) ?? 0;
  const real = day?.items[at] ?? item;
  const below = day?.items.slice(at + 1) ?? [];
  const timed = Boolean(real.seconds),
    e = exercise(item.ex);
  const scale = useMemo(() => scaleOf(field, timed), [field, timed]);
  useEffect(() => setTyping(null), [field, item.id]);
  /* A phone can have a keyboard too. A sheet that is open over the bar closes first. */
  useEffect(() => {
    const out = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('.ec-sheet')
      )
        onClose();
    };
    document.addEventListener('keydown', out);
    return () => document.removeEventListener('keydown', out);
  }, [onClose]);
  const list = rirOf(real);
  const reps = real.seconds ?? real.reps;
  const one =
    field === 'sets'
      ? working(real)
      : field === 'rir'
        ? Array.isArray(list)
          ? list.at(-1)!
          : (list ?? 1)
        : (real.rest ?? 90);
  const value: Span2 =
    field === 'reps' ? (reps ?? { min: 8, max: 12 }) : { min: one, max: one };
  const chosen = useLab((s) => s.picked);
  const many = chosen.has(item.id) && chosen.size > 1;
  const ids = useMemo(
    (): ReadonlySet<Id> => (many ? chosen : new Set([item.id])),
    [many, chosen, item.id],
  );
  const make = (v: Span2) => (field === 'reps' ? v : v.min);
  const same = (v: Span2) => v.min === value.min && v.max === value.max;
  const live = (v: Span2) =>
    same(v)
      ? lab.preview(null, 'ruler')
      : lab.preview(setField(lab.get().program, ids, field, make(v)), 'ruler');
  const put = (v: Span2) => {
    if (!same(v) || Array.isArray(list) || many)
      lab.edit((p) => setField(p, ids, field, make(v)), { label: field });
    lab.preview(null, 'ruler');
  };
  const type = (text: string) => {
    const r = readCell(field, text, timed);
    if (r)
      lab.edit(
        (p) => {
          const next =
            field === 'reps'
              ? giveReps(p, ids, r.value as Range | null, r.unit)
              : setField(
                  p,
                  ids,
                  field,
                  r.value ?? (field === 'sets' ? 0 : null),
                );
          return r.warm === undefined
            ? next
            : setField(next, ids, 'warm', r.warm);
        },
        { label: field },
      );
    return Boolean(r);
  };
  /* From here down to nothing left, one less each set: how many coaches write it. */
  const n = working(real);
  const steps =
    field === 'rir' && n > 1
      ? Array.from({ length: n }, (_, i) => Math.min(5, value.min + n - 1 - i))
      : null;
  const falling = steps && JSON.stringify(list) === JSON.stringify(steps);
  const now = lab.analysis(shown).muscles.get(e.primary),
    was =
      shown === program
        ? undefined
        : lab.analysis(program).muscles.get(e.primary);
  return (
    <div
      className="ec-bar"
      role="group"
      aria-label={many ? exercises(chosen.size, locale) : e[locale]}
    >
      {many && (
        <p className="ec-bar-many">
          {t(
            `الرقم ده لـ ${exercises(chosen.size, 'ar')}`,
            `For ${exercises(chosen.size, 'en')}`,
          )}
        </p>
      )}
      {field === 'sets' && e.counts && !many && (
        <Tap
          className="ec-bar-link"
          onTap={() => onMuscle(e.primary)}
          aria-label={t(
            `${MUSCLE[e.primary]!.ar}: ${half(now?.value ?? 0)} في الأسبوع. افتح العضلات`,
            `${MUSCLE[e.primary]!.en}: ${half(now?.value ?? 0)} a week. Open muscles`,
          )}
        >
          <span>{MUSCLE[e.primary]![locale]}</span>
          <WeekMarks now={now} was={was} />
          <b data-changed={was && was.value !== now?.value ? '' : undefined}>
            {half(now?.value ?? 0)}
          </b>
        </Tap>
      )}
      <div className="ec-bar-vals" role="tablist" aria-label={e[locale]}>
        {FIELDS.map((f) => (
          <Tap
            key={f}
            role="tab"
            aria-selected={f === field}
            onTap={() =>
              f === field ? setTyping(cellText(real, f)) : onField(f)
            }
          >
            <span dir="ltr">{cellText(item, f, true) || '–'}</span>
            <small>{fieldName(lab, f)}</small>
          </Tap>
        ))}
      </div>
      {typing === null ? (
        <Ruler
          key={`${item.id}${field}`}
          scale={scale}
          value={value}
          range={field === 'reps'}
          onLive={live}
          onSet={put}
          label={`${e[locale]}, ${fieldName(lab, field)}`}
        />
      ) : (
        <input
          className="ec-bar-type"
          autoFocus
          value={typing}
          dir="ltr"
          inputMode={field === 'sets' ? 'numeric' : 'text'}
          placeholder={
            field === 'reps'
              ? '8-12'
              : field === 'rest'
                ? '1:30'
                : field === 'rir'
                  ? '2·1·0'
                  : '3'
          }
          aria-label={fieldName(lab, field)}
          enterKeyHint="done"
          onFocus={(ev) => ev.target.select()}
          onChange={(ev) => setTyping(ev.target.value)}
          onKeyDown={(ev) => {
            ev.stopPropagation();
            if (ev.key === 'Enter' && type(typing)) setTyping(null);
            if (ev.key === 'Escape') setTyping(null);
          }}
          aria-invalid={
            (typing.trim() !== '' && !readCell(field, typing, timed)) ||
            undefined
          }
          onBlur={() => {
            if (typing.trim() && !type(typing)) misread(lab, typing);
            setTyping(null);
          }}
        />
      )}
      <footer>
        {!many && (
          <>
            <Tap
              aria-label={t('التمرين اللي قبله', 'Exercise before')}
              disabled={at <= 0}
              onTap={() => onGo(-1)}
            >
              <ArrowUp size={20} aria-hidden />
            </Tap>
            <Tap
              aria-label={t('التمرين اللي بعده', 'Next exercise')}
              disabled={!below.length}
              onTap={() => onGo(1)}
            >
              <ArrowDown size={20} aria-hidden />
            </Tap>
          </>
        )}
        <span className="ec-gap" />
        {field === 'sets' && (
          <span className="ec-bar-warm">
            <Tap
              aria-label={t('إحماء أقل', 'Fewer warm-ups')}
              disabled={!warmups(real)}
              onTap={() =>
                lab.edit((p) => nudgeField(p, ids, 'warm', -1), {
                  label: 'warm',
                })
              }
            >
              −
            </Tap>
            <small>
              {t(
                `${warmups(real) || ''} إحماء`,
                `${warmups(real) || ''} warm-up`,
              )}
            </small>
            <Tap
              aria-label={t('إحماء أكتر', 'More warm-ups')}
              onTap={() =>
                lab.edit((p) => nudgeField(p, ids, 'warm', 1), {
                  label: 'warm',
                })
              }
            >
              +
            </Tap>
          </span>
        )}
        {steps && (
          <Tap
            className="ec-bar-fall"
            aria-pressed={Boolean(falling)}
            aria-label={t('أقل بواحد كل مجموعة', 'One less each set')}
            onTap={() =>
              lab.edit(
                (p) => setField(p, ids, 'rir', falling ? value.min : steps),
                { label: 'rir' },
              )
            }
          >
            <span dir="ltr">{rirShort(steps)}</span>
          </Tap>
        )}
        {below.length > 0 && field !== 'sets' && !many && (
          <Tap
            className="ec-bar-share"
            onTap={() =>
              lab.edit(
                (p) =>
                  setField(
                    p,
                    new Set(below.map((i) => i.id)),
                    field,
                    readField(real, field),
                  ),
                {
                  label: 'share',
                  say: t(
                    `${cellText(real, field) || '–'} لـ ${exercises(below.length, 'ar')} تحته`,
                    `${cellText(real, field) || '–'} for the ${exercises(below.length, 'en')} below`,
                  ),
                },
              )
            }
          >
            {t('للي تحته', 'All below')}
          </Tap>
        )}
        <Tap
          aria-label={t('اكتبه بالكيبورد', 'Type it')}
          onTap={() => setTyping(cellText(real, field))}
        >
          <Keyboard size={19} aria-hidden />
        </Tap>
        <Tap className="ec-bar-done" onTap={onClose}>
          {t('تمام', 'Done')}
        </Tap>
      </footer>
    </div>
  );
}

/* ---- everything about one exercise ---- */
function ExerciseSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale, client } = lab.get();
  const [text, setText] = useState('');
  const e = exercise(item.ex);
  const program = useLab((s) => s.program);
  const here = lab.item(item.id)?.day.id;
  const list = useMemo(
    (): Exercise[] =>
      text.trim()
        ? look(lab, text, 8, new Set([item.ex])).hits.map((h) => h.entry)
        : [
            ...item.alts.map((a) => exercise(a)),
            ...instead(lab, item.ex, 5, new Set(item.alts)).map((a) => a.entry),
          ].slice(0, 6),
    [text, item, lab],
  );
  const ids = new Set([item.id]);
  useLab((s) => s.mine);
  const usual = habitOf(lab, item.ex),
    thinks = opinion(lab, item.ex);
  const act = (
    label: string,
    icon: React.ReactNode,
    run: () => void,
    on = false,
    close = true,
  ) => (
    <button
      type="button"
      aria-pressed={on || undefined}
      onClick={() => {
        run();
        if (close) onClose();
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
  return (
    <div className="ec-ex">
      <p>
        {MUSCLE[e.primary]![locale]}
        {e.secondary.length > 0 &&
          t(
            `، وبيساعد: ${e.secondary.map((m) => MUSCLE[m]!.ar).join('، ')}`,
            `, helped by ${e.secondary.map((m) => MUSCLE[m]!.en.toLowerCase()).join(', ')}`,
          )}
      </p>
      <h4>{t('بدّله بـ', 'Replace with')}</h4>
      <input
        className="ec-side-find"
        value={text}
        dir="auto"
        autoComplete="off"
        placeholder={t('دوّر في المكتبة كلها', 'Search the whole library')}
        aria-label={t('دوّر عن بديل', 'Search for a replacement')}
        onChange={(ev) => setText(ev.target.value)}
      />
      <ul className="ec-ex-list">
        {list.map((x) => {
          const alt = item.alts.includes(x.id);
          return (
            <li key={x.id}>
              <button
                type="button"
                onClick={() => {
                  replaceWith(lab, item.id, x.id);
                  onClose();
                }}
              >
                <b dir="auto">{x[locale]}</b>
                <small>
                  {(x.region ? REGION[x.region]! : MUSCLE[x.primary]!)[locale]}
                  {t('، ', ', ')}
                  {client.equipment &&
                  !x.equipment.some((q) => client.equipment!.includes(q))
                    ? t(
                        `محتاج ${EQUIP[x.equip]!.ar}`,
                        `needs ${EQUIP[x.equip]!.en.toLowerCase()}`,
                      )
                    : EQUIP[x.equip]![locale]}
                </small>
              </button>
              <button
                type="button"
                aria-pressed={alt}
                disabled={!alt && item.alts.length >= 3}
                aria-label={t(`${x.ar} كبديل`, `${x.en} as an alternative`)}
                onClick={() =>
                  lab.edit(
                    (p) =>
                      alt
                        ? removeAlternative(p, item.id, x.id)
                        : addAlternative(p, item.id, x.id),
                    { label: 'alternative' },
                  )
                }
              >
                {alt ? (
                  <Check size={17} aria-hidden />
                ) : (
                  <Plus size={17} aria-hidden />
                )}
              </button>
            </li>
          );
        })}
        {!list.length && (
          <li>
            <p>{t(`مش لاقي «${text}»`, `Nothing matches “${text}”`)}</p>
          </li>
        )}
      </ul>
      <h4>{t('أرقام جاهزة', 'Number sets')}</h4>
      <div className="ec-ex-sets">
        {usual && (
          <button
            type="button"
            data-usual=""
            onClick={() => giveUsual(lab, item.id, usual)}
          >
            <b>{t('زي ما بتكتبه', 'As you write it')}</b>
            <small>{numbersText(usual, locale)}</small>
          </button>
        )}
        {presets(lab).map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => givePreset(lab, ids, n)}
          >
            <b dir="auto">{n.name}</b>
            <small>{numbersText(n, locale)}</small>
          </button>
        ))}
      </div>
      <h4>{t('ملحوظة', 'Note')}</h4>
      <textarea
        key={item.note}
        className="ec-ex-note"
        rows={2}
        dir="auto"
        defaultValue={item.note}
        placeholder={t(
          'اللي عايز العميل ياخد باله منه',
          'What should the client keep in mind?',
        )}
        aria-label={t('ملحوظة', 'Note')}
        onBlur={(ev) => note(lab, item.id, ev.target.value)}
      />
      <h4>{t('كل مجموعة لوحدها', 'Each set on its own')}</h4>
      <SetStrip item={item} />
      <div className="ec-ex-do">
        {act(
          item.group
            ? t('فك السوبرسيت', 'Undo superset')
            : t('سوبرسيت مع اللي بعده', 'Superset with the next'),
          <Link2 size={19} aria-hidden />,
          () => together(lab, ids),
          Boolean(item.group),
        )}
        {act(
          t('آخرها دروب سيت', 'Last set drops'),
          <ArrowDownWideNarrow size={19} aria-hidden />,
          () =>
            void lab.edit(
              (p) =>
                setTechnique(
                  p,
                  ids,
                  item.technique?.kind === 'drop'
                    ? null
                    : { kind: 'drop', times: 1 },
                ),
              { label: 'technique' },
            ),
          item.technique?.kind === 'drop',
          false,
        )}
        {act(
          t('آخرها ريست بوز', 'Last set is rest-pause'),
          <Pause size={19} aria-hidden />,
          () =>
            void lab.edit(
              (p) =>
                setTechnique(
                  p,
                  ids,
                  item.technique?.kind === 'rest_pause'
                    ? null
                    : { kind: 'rest_pause', times: 2 },
                ),
              { label: 'technique' },
            ),
          item.technique?.kind === 'rest_pause',
          false,
        )}
        {act(
          t('تمبو', 'Tempo'),
          <Timer size={19} aria-hidden />,
          () =>
            void lab.edit(
              (p) => setTempo(p, ids, item.tempo ? null : [3, 1, 1, 0]),
              { label: 'tempo' },
            ),
          Boolean(item.tempo),
          false,
        )}
        {item.tempo && <Pace item={item} />}
        {act(
          t('كل جنب لوحده', 'Each side on its own'),
          <FlipHorizontal2 size={19} aria-hidden />,
          () =>
            void lab.edit(
              (p) =>
                setSides(
                  p,
                  ids,
                  (item.perSide ?? e.perSide)
                    ? e.perSide
                      ? false
                      : null
                    : e.perSide
                      ? null
                      : true,
                ),
              { label: 'sides' },
            ),
          item.perSide ?? e.perSide,
          false,
        )}
        {(item.reps || item.seconds) &&
          act(
            t('بالثواني مش بالعدّات', 'In seconds, not reps'),
            <ArrowLeftRight size={19} aria-hidden />,
            () =>
              void lab.edit((p) => setTimed(p, ids, !item.seconds), {
                label: 'unit',
              }),
            Boolean(item.seconds),
            false,
          )}
        {act(t('كرره', 'Duplicate'), <Copy size={19} aria-hidden />, () =>
          duplicate(lab, ids),
        )}
        {act(
          t('اختار كذا تمرين', 'Select several'),
          <Check size={19} aria-hidden />,
          () => pick(lab, item.id, 'toggle'),
        )}
        {act(
          t('بحبه، قدّمه', 'I like it, offer it first'),
          <Heart size={19} aria-hidden />,
          () => say(lab, item.ex, 'like', thinks !== 'liked'),
          thinks === 'liked',
          false,
        )}
        {act(
          t('متقترحوش عليا', 'Do not suggest it to me'),
          <HeartOff size={19} aria-hidden />,
          () => say(lab, item.ex, 'hide', thinks !== 'hidden'),
          thinks === 'hidden',
          false,
        )}
        {!lab.get().template &&
          act(
            t(`مش مناسب لـ ${client.first.ar}`, `Not for ${client.first.en}`),
            <X size={19} aria-hidden />,
            () => notFor(lab, item.ex, thinks !== 'notFor'),
            thinks === 'notFor',
            false,
          )}
        {act(t('شيله', 'Remove'), <Trash2 size={19} aria-hidden />, () =>
          remove(lab, ids),
        )}
      </div>
      <h4>{t('انقله لـ', 'Move to')}</h4>
      <div className="ec-ex-days">
        {program.days
          .filter((d) => d.kind === 'session' && d.id !== here)
          .slice(0, 12)
          .map((d) => (
            <button
              type="button"
              key={d.id}
              dir="auto"
              onClick={() => {
                moveTo(lab, ids, d);
                onClose();
              }}
            >
              {dayName(lab, d)}
            </button>
          ))}
      </div>
    </div>
  );
}

function Picked({
  onDays,
  onNumbers,
}: {
  onDays: () => void;
  onNumbers: () => void;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const picked = useLab((s) => s.picked);
  const { locale } = lab.get();
  return (
    <div
      className="ec-ph-picked"
      role="toolbar"
      aria-label={t('اللي اخترتهم', 'Chosen exercises')}
    >
      <Icon tipless label={t('سيبهم', 'Clear')} onClick={() => dropPicks(lab)}>
        <X size={20} aria-hidden />
      </Icon>
      {/* The rows show which ones; here the count is enough, and every action keeps its place. */}
      <b aria-label={exercises(picked.size, locale)}>{picked.size}</b>
      <button type="button" onClick={onNumbers}>
        {t('الأرقام', 'Numbers')}
      </button>
      <button type="button" onClick={onDays}>
        {t('انقل', 'Move')}
      </button>
      <Icon
        tipless
        label={t('سوبرسيت', 'Superset')}
        disabled={picked.size < 2}
        onClick={() => together(lab, picked)}
      >
        <Link2 size={20} aria-hidden />
      </Icon>
      <Icon
        tipless
        label={t('كررهم', 'Duplicate')}
        onClick={() => duplicate(lab, picked)}
      >
        <Copy size={20} aria-hidden />
      </Icon>
      <Icon
        tipless
        label={t('شيلهم', 'Remove')}
        onClick={() => remove(lab, picked)}
      >
        <Trash2 size={20} aria-hidden />
      </Icon>
    </div>
  );
}

type Over =
  | null
  | { kind: 'item'; id: Id }
  | { kind: 'day'; id: Id }
  | { kind: 'muscles' }
  | { kind: 'plan' }
  | { kind: 'week' }
  | { kind: 'move' };

export function Phone({
  start,
  onLeave,
}: {
  start: React.ReactNode;
  onLeave: () => void;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale, client, template } = lab.get();
  const own = whose(lab);
  const shown = useShown();
  const dayId = useLab((s) => s.dayId),
    side = useLab((s) => s.side),
    review = useLab((s) => s.review),
    paste = useLab((s) => s.paste),
    picking = useLab((s) => s.picked.size > 0),
    previewing = useLab((s) => s.preview !== null);
  const undo = useLab((s) => s.past.length > 0),
    redo = useLab((s) => s.future.length > 0),
    name = useLab((s) => s.name),
    versions = useLab((s) => s.versions.length),
    save = useLab((s) => s.save),
    behind = useBehind(),
    ask = useLab((s) => s.ask),
    naming = useLab((s) => s.naming),
    waits = useLab((s) => (s.template ? unsaved(s) : 0));
  useLab((s) => s.settings);
  const dense = useLab((s) => s.dense);
  const [over, setOver] = useState<Over>(null);
  const [cell, setCell] = useState<{ id: Id; field: Field } | null>(null);
  const day = shown.days.find((d) => d.id === dayId) ?? null;
  const base = previewing
    ? (lab.get().program.days.find((d) => d.id === dayId) ?? null)
    : day;
  const sheet = useRef<HTMLDivElement>(null);
  const swipe = useRef<{
    x: number;
    y: number;
    t: number;
    way: null | 'side' | 'no';
  } | null>(null);
  const before = useMemo(() => (day ? earlier(day.items) : []), [day]);
  const groups = useMemo(() => (day ? groupsOf(day.items) : []), [day]);
  const starts = day ? lab.clock(day).starts : null;
  const active = cell && day?.items.find((i) => i.id === cell.id);
  const Back = locale === 'ar' ? ArrowRight : ArrowLeft;
  const close = useCallback(() => setOver(null), []);
  /* The name is written in the sheet about the whole thing, unless the start page has a place for it. */
  useEffect(() => {
    if (!naming || document.querySelector('.ec-start [data-plan-name]')) return;
    setCell(null);
    setOver({ kind: 'plan' });
    const timer = setTimeout(
      () =>
        document
          .querySelector<HTMLInputElement>('.ec-ph-rename [data-plan-name]')
          ?.focus(),
      320,
    );
    return () => clearTimeout(timer);
  }, [naming]);

  useEffect(() => {
    setCell(null);
  }, [dayId, picking]);
  /* The line is asked for from a sheet: the sheet goes first, because it holds the focus while it is open. */
  useEffect(() => {
    if (!ask) return;
    setOver(null);
    setCell(null);
    const timer = setTimeout(
      () =>
        document
          .querySelector<HTMLInputElement>('.ec-ph [data-write]')
          ?.focus(),
      280,
    );
    return () => clearTimeout(timer);
  }, [ask]);
  useEffect(() => {
    setOver((o) => (o?.kind === 'week' ? null : o));
  }, [dayId]);
  useEffect(() => {
    if (!cell) return;
    const row = sheet.current?.querySelector<HTMLElement>(
      `[data-row="${cell.id}"]`,
    );
    requestAnimationFrame(() =>
      row?.scrollIntoView({
        block: 'nearest',
        behavior: reduced() ? 'auto' : 'smooth',
      }),
    );
  }, [cell]);

  /* Sideways on the sheet: the next day, or the one before. */
  const move = (e: React.PointerEvent) => {
    const s = swipe.current;
    if (
      !s ||
      e.pointerType === 'mouse' ||
      document.documentElement.dataset.ecDrag
    )
      return;
    const dx = e.clientX - s.x,
      dy = e.clientY - s.y;
    if (!s.way) {
      if (Math.hypot(dx, dy) < 12) return;
      s.way = Math.abs(dx) > Math.abs(dy) * 1.6 ? 'side' : 'no';
    }
    if (s.way === 'side' && sheet.current?.firstElementChild)
      (sheet.current.firstElementChild as HTMLElement).style.transform =
        `translateX(${dx * 0.55}px)`;
  };
  const end = (e: React.PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    const node = sheet.current?.firstElementChild as HTMLElement | undefined;
    if (!s || s.way !== 'side' || !node) return;
    const dx = e.clientX - s.x,
      quick = Math.abs(dx) / Math.max(1, e.timeStamp - s.t) > 0.35;
    const now = node.style.transform;
    node.style.transform = '';
    const { days } = lab.get().program;
    const by = (dx > 0 ? -1 : 1) * (locale === 'ar' ? -1 : 1);
    const to = days[days.findIndex((d) => d.id === dayId) + by];
    if (to && (Math.abs(dx) > 90 || (quick && Math.abs(dx) > 30)))
      return slideTo(lab, to.id, dx * 0.55);
    if (!reduced())
      node.animate([{ transform: now }, { transform: 'none' }], {
        duration: 260,
        easing: MOVE,
      });
  };

  const chosen = over?.kind === 'item' ? lab.item(over.id)?.item : null;
  const held =
    over?.kind === 'day'
      ? lab.get().program.days.find((d) => d.id === over.id)
      : null;
  if (side)
    return (
      <div className="ec-ph" data-side="">
        {side.kind === 'bring' ? (
          <Bring onClose={() => lab.set({ side: null })} />
        ) : (
          <Versions onClose={() => lab.set({ side: null })} />
        )}
      </div>
    );
  if (review)
    return (
      <div className="ec-ph" data-review="">
        <Review />
      </div>
    );
  return (
    <div
      className="ec-ph"
      data-bar={active ? '' : undefined}
      data-dense={dense ? '' : undefined}
    >
      <header className="ec-ph-top">
        <Icon tipless label={own.back} onClick={onLeave}>
          <Back size={21} aria-hidden />
        </Icon>
        <button
          type="button"
          className="ec-ph-plan"
          onClick={() => setOver({ kind: 'plan' })}
        >
          <b dir="auto">{name || own.untitled}</b>
          <small data-s={save}>
            <bdi>{client.name[locale]}</bdi>
            <span>
              {waits > 0 && versions > 0 && save === 'saved'
                ? t('، لسه متحفظش', ', not saved yet')
                : ''}
              {save === 'offline'
                ? t('، محفوظ على الموبايل', ', kept on this phone')
                : save === 'saving'
                  ? t('، بيتحفظ', ', saving')
                  : save === 'failed'
                    ? t('، لسه ما اتحفظش', ', not saved yet')
                    : save === 'stale' && !behind
                      ? template
                        ? t('، اتعدل من مكان تاني', ', changed somewhere else')
                        : t('، اتعدلت من مكان تاني', ', changed somewhere else')
                      : save === 'refused'
                        ? t('، مش مسموحلك تعدّل', ', you may not change it')
                        : ''}
            </span>
          </small>
        </button>
        <Icon
          tipless
          label={t('ارجع خطوة', 'Undo')}
          disabled={!undo}
          onClick={() => undoStep(lab)}
        >
          <Undo2 size={20} className="ec-turn" aria-hidden />
        </Icon>
        <PublishButton short />
      </header>
      {shown.days.length > 0 && (
        <Strip onHold={(d) => setOver({ kind: 'day', id: d.id })} />
      )}
      <Elsewhere />
      <div
        className="ec-ph-sheet"
        ref={sheet}
        onPointerDown={(e) => {
          if (!(e.target as HTMLElement).closest('input, textarea, .ec-paste'))
            swipe.current = {
              x: e.clientX,
              y: e.clientY,
              t: e.timeStamp,
              way: null,
            };
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        {!day || !base ? (
          start
        ) : (
          <div
            className="ec-ph-day"
            data-scroll=""
            data-sheet=""
            data-drop-day={day.id}
          >
            <header>
              {day.kind === 'rest' ? (
                <h2>{t('راحة', 'Rest')}</h2>
              ) : (
                <DayTitle day={base} />
              )}
              <span className="ec-gap" />
              <Total day={day} />
              <Icon
                tipless
                label={t('اختيارات اليوم', 'Day options')}
                onClick={() => setOver({ kind: 'day', id: base.id })}
              >
                <Ellipsis size={20} aria-hidden />
              </Icon>
            </header>
            {day.kind === 'rest' ? (
              <div className="ec-rest-day">
                <p>
                  {t('مفيش تمرين في اليوم ده.', 'No training on this day.')}
                </p>
                <button
                  type="button"
                  className="ec-text"
                  onClick={() => turnDay(lab, base)}
                >
                  {t('خليه يوم تمرين', 'Make it a training day')}
                </button>
              </div>
            ) : (
              <>
                {day.items.length > 0 && (
                  <p className="ec-ph-cols" aria-hidden>
                    {FIELDS.map((f) => (
                      <span key={f}>{fieldName(lab, f)}</span>
                    ))}
                  </p>
                )}
                <ol>
                  {day.items.map((item, i) => (
                    <PhoneRow
                      key={item.id}
                      item={item}
                      was={
                        previewing
                          ? (base.items.find((x) => x.id === item.id) ?? null)
                          : undefined
                      }
                      start={starts?.get(item.id)?.[1] ?? 0}
                      before={before[i]!}
                      group={groups[i]}
                      active={cell?.id === item.id ? cell.field : null}
                      onField={(x, field) => setCell({ id: x.id, field })}
                      onOpen={(x) => {
                        setCell(null);
                        setOver({ kind: 'item', id: x.id });
                      }}
                    />
                  ))}
                </ol>
                {paste && <PasteDraft key={paste.at} day={base} />}
                {!day.items.length && !paste && (
                  <p className="ec-ph-first">
                    {t(
                      'اكتب أول تمرين تحت.',
                      'Write the first exercise below.',
                    )}
                    {client.minutes
                      ? t(
                          ` ${client.first.ar} عنده ${client.minutes} دقيقة${client.equipment ? ` و${client.place.ar}` : ''}.`,
                          ` ${client.first.en} has ${client.minutes} minutes${client.equipment ? `, ${client.place.en.toLowerCase()}` : ''}.`,
                        )
                      : ''}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
      {base?.kind === 'session' &&
        !paste &&
        (picking && !active ? (
          <Picked
            onDays={() => setOver({ kind: 'move' })}
            onNumbers={() => {
              const first = day!.items.find((i) => lab.get().picked.has(i.id));
              if (first) setCell({ id: first.id, field: 'sets' });
            }}
          />
        ) : active ? (
          <NumberBar
            item={active}
            field={cell!.field}
            onField={(field) => setCell({ id: cell!.id, field })}
            onClose={() => setCell(null)}
            onMuscle={(m) => {
              lab.set({ muscle: m });
              setOver({ kind: 'muscles' });
            }}
            onGo={(by) => {
              const n =
                day!.items[day!.items.findIndex((i) => i.id === cell!.id) + by];
              if (n) setCell({ id: n.id, field: cell!.field });
            }}
          />
        ) : (
          <div className="ec-ph-write">
            <WritingLine day={base} phone />
            <Tap
              className="ec-ph-mus"
              onTap={() => setOver({ kind: 'muscles' })}
            >
              <b>
                {Math.round(
                  ((a) => (a.cycle ? (a.sets * 7) / a.cycle : 0))(
                    lab.analysis(shown),
                  ),
                )}
              </b>
              <small>{t('العضلات', 'Muscles')}</small>
            </Tap>
          </div>
        ))}

      <Sheet
        open={Boolean(chosen)}
        onClose={close}
        title={chosen ? exercise(chosen.ex)[locale] : ''}
        tall
      >
        {chosen && <ExerciseSheet item={chosen} onClose={close} />}
      </Sheet>
      <Sheet
        open={over?.kind === 'muscles'}
        onClose={close}
        title={t('العضلات والحاسبات', 'Muscles and calculators')}
        tall
        bare
      >
        <Tools wide={false} overlay="phone" onFold={close} />
      </Sheet>
      <Sheet
        open={over?.kind === 'week'}
        onClose={close}
        title={t('الأسبوع كله', 'The whole week')}
        tall
      >
        <WeekPanel />
      </Sheet>
      <Sheet
        open={over?.kind === 'move'}
        onClose={close}
        title={t('انقلهم لـ', 'Move them to')}
      >
        <div className="ec-ex-days">
          {shown.days
            .filter((d) => d.kind === 'session' && d.id !== dayId)
            .map((d) => (
              <button
                type="button"
                key={d.id}
                dir="auto"
                onClick={() => {
                  moveTo(lab, lab.get().picked, d);
                  dropPicks(lab);
                  close();
                }}
              >
                {dayName(lab, d)}
              </button>
            ))}
        </div>
      </Sheet>
      <Sheet
        open={Boolean(held)}
        onClose={close}
        title={held ? dayName(lab, held) : ''}
      >
        {held && (
          <div className="ec-ph-menu">
            {held.kind === 'session' && (
              <>
                <h4>{t('ملحوظة اليوم', 'Day note')}</h4>
                <textarea
                  key={held.note}
                  className="ec-ex-note"
                  rows={2}
                  dir="auto"
                  defaultValue={held.note}
                  placeholder={t(
                    'حاجة تخص اليوم كله',
                    'Something about the whole day',
                  )}
                  aria-label={t('ملحوظة اليوم', 'Day note')}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v !== held.note)
                      lab.edit((p) => patchDay(p, held.id, { note: v }), {
                        label: 'day-note',
                      });
                  }}
                />
              </>
            )}
            <button
              type="button"
              onClick={() => {
                doubleDay(lab, held);
                close();
              }}
            >
              <Copy size={19} aria-hidden />
              {t('كرر اليوم', 'Duplicate day')}
            </button>
            <button
              type="button"
              disabled={!held.items.length}
              onClick={() => {
                void copyDayText(lab, held);
                close();
              }}
            >
              <NotebookPen size={19} aria-hidden />
              {t('انسخه كنص', 'Copy as text')}
            </button>
            <button
              type="button"
              onClick={() => {
                turnDay(lab, held);
                close();
              }}
            >
              {held.kind === 'rest' ? (
                <Sun size={19} aria-hidden />
              ) : (
                <Moon size={19} aria-hidden />
              )}
              {held.kind === 'rest'
                ? t('خليه يوم تمرين', 'Make it a training day')
                : t('خليه يوم راحة', 'Make it a rest day')}
            </button>
            <DayOrder day={held} />
            <button
              type="button"
              data-danger=""
              onClick={() => {
                dropDay(lab, held);
                close();
              }}
            >
              <Trash2 size={19} aria-hidden />
              {t('شيل اليوم', 'Remove day')}
            </button>
          </div>
        )}
      </Sheet>
      <Sheet open={over?.kind === 'plan'} onClose={close} title={own.it} tall>
        <div className="ec-ph-menu">
          <h4>{own.name}</h4>
          <div className="ec-ph-rename">
            <PlanName />
          </div>
          <h4>{t('ملحوظة', 'Note')}</h4>
          <PlanNote open />
          <button type="button" onClick={() => setOver({ kind: 'week' })}>
            <ArrowDownWideNarrow size={19} aria-hidden />
            {t('الأسبوع كله', 'The whole week')}
          </button>
          <button
            type="button"
            aria-pressed={dense}
            onClick={() => {
              showDense(lab);
              close();
            }}
          >
            {dense ? (
              <Rows2 size={19} aria-hidden />
            ) : (
              <Rows4 size={19} aria-hidden />
            )}
            {dense
              ? t('بالتفاصيل', 'With details')
              : t(
                  'مختصر: الاسم والأرقام بس',
                  'Compact: names and numbers only',
                )}
          </button>
          <button
            type="button"
            onClick={() => {
              close();
              lab.set({ window: 'sets' });
            }}
          >
            <SlidersHorizontal size={19} aria-hidden />
            {t(
              'طريقتك: الأرقام الجاهزة واللي بتحبه',
              'Your way: number sets and likes',
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              close();
              lab.set({ side: { kind: 'bring' } });
            }}
          >
            <ArrowDownToLine size={19} aria-hidden />
            {t('هات من خطة تانية', 'Bring from another plan')}
          </button>
          <button
            type="button"
            disabled={!versions}
            onClick={() => {
              close();
              lab.set({ side: { kind: 'versions' } });
            }}
          >
            <History size={19} aria-hidden />
            {own.versions}
          </button>
          <button
            type="button"
            disabled={!redo}
            onClick={() => {
              redoStep(lab);
              close();
            }}
          >
            <Redo2 size={19} className="ec-turn" aria-hidden />
            {t('قدّم خطوة', 'Redo')}
          </button>
          <PlanList onDone={close} />
          {template ? <TemplateFacts /> : <ClientFacts client={client} />}
        </div>
      </Sheet>
    </div>
  );
}
function PlanList({ onDone }: { onDone: () => void }) {
  return usePlanEntries(19).map((e, i) =>
    !e || e === 'line' || 'more' in e ? null : 'title' in e ? (
      <h4 key={i}>{e.title}</h4>
    ) : (
      <button
        key={i}
        type="button"
        disabled={e.off}
        data-danger={e.danger ? '' : undefined}
        aria-current={e.on || undefined}
        onClick={() => {
          onDone();
          e.run();
        }}
      >
        {e.icon}
        <span dir="auto">{e.label}</span>
        {e.note && <small>{e.note}</small>}
      </button>
    ),
  );
}
function DayOrder({ day }: { day: Day }) {
  const lab = useLabStore();
  const t = lab.t;
  const n = useLab((s) => s.program.days.length),
    at = useLab((s) => s.program.days.findIndex((d) => d.id === day.id));
  const go = (by: number) => {
    capture();
    lab.edit(
      (p) => {
        const days = [...p.days];
        const [d] = days.splice(at, 1);
        days.splice(at + by, 0, d!);
        return { ...p, days };
      },
      { label: 'day-order', key: `day:${day.id}` },
    );
  };
  return (
    <div className="ec-ph-order">
      <span>{t(`مكانه: يوم ${at + 1}`, `Place: day ${at + 1}`)}</span>
      <button type="button" disabled={at <= 0} onClick={() => go(-1)}>
        {t('قبل كده', 'Earlier')}
      </button>
      <button type="button" disabled={at >= n - 1} onClick={() => go(1)}>
        {t('بعد كده', 'Later')}
      </button>
    </div>
  );
}
