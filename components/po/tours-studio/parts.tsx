'use client';

/** Pieces of the editor that stand on their own. */
import {
  Check,
  CircleAlert,
  ListPlus,
  Maximize2,
  MousePointerClick,
  Plus,
  Rows3,
  X,
} from 'lucide-react';
import { animate, motion, useMotionValue } from 'motion/react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Tour, TourStep } from '../../../lib/platform-owner/releases';
import { placeTooltip } from '../../../lib/tours/engine';
import type { StepHealth, Todo } from '../../../lib/tours/health';
import type { Look } from './known';
import { Chip } from './Picture';
import type { Aim, Geometry } from './Stage';
import { useStore, type Clash, type SaveState } from './store';
import { Ask, Btn, Icon, Pop, Sheet, useWords, WALK } from './ui';

/** The card rides beside the light, where the recipient will have it. */
export function Float({
  geometry,
  step,
  lang,
  reduced,
  children,
}: {
  geometry: Geometry;
  step: TourStep;
  lang: 'en' | 'ar';
  reduced: boolean;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 340, height: 190 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () =>
      setSize({ width: el.offsetWidth, height: el.offsetHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const at = placeTooltip(
    geometry.lit,
    size,
    geometry.size,
    step.placement,
    lang === 'ar',
  );
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (!geometry.size.width) return;
    if (!placed.current || reduced) {
      x.set(at.x);
      y.set(at.y);
      placed.current = true;
      return;
    }
    animate(x, at.x, WALK);
    animate(y, at.y, WALK);
  }, [at.x, at.y, geometry.size.width, reduced, x, y]);
  return (
    <motion.div
      ref={box}
      className="tg-float"
      style={{ x, y }}
      initial={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ ...WALK, opacity: { duration: 0.2, delay: 0.06 } }}
    >
      {children}
    </motion.div>
  );
}

export function Name({
  tour,
  onRename,
}: {
  tour: Tour;
  onRename: (name: string) => void;
}) {
  const { c } = useWords();
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? tour.name;
  return (
    <h1 className="tg-name">
      <span className="tg-name-size" aria-hidden>
        {value || c.newTour}
      </span>
      <input
        aria-label={c.renameTour}
        title={c.nameHint}
        value={value}
        dir={value ? 'auto' : undefined}
        maxLength={120}
        placeholder={c.newTour}
        autoComplete="off"
        disabled={tour.steps.length === 0}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            e.stopPropagation();
            setTyped(null);
            requestAnimationFrame(() => (e.target as HTMLElement).blur());
          }
        }}
        onBlur={() => {
          const next = typed?.trim();
          setTyped(null);
          if (next && next !== tour.name) onRename(next);
        }}
      />
    </h1>
  );
}

/** Quiet while things go well. "Saved" shows after a change and leaves. */
export function Saved({
  state,
  onRetry,
  onChoose,
}: {
  state: SaveState | null;
  onRetry: () => void;
  onChoose: () => void;
}) {
  const { c } = useWords();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (state !== 'saved') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a moment's confirmation
    setShow(true);
    const t = window.setTimeout(() => setShow(false), 2200);
    return () => window.clearTimeout(t);
  }, [state]);
  return (
    <span className="tg-saved" role="status">
      {state === 'failed' ? (
        <>
          <span data-tone="bad">
            <CircleAlert size={15} aria-hidden /> {c.saveFailedLong}
          </span>
          <button type="button" onClick={onRetry}>
            {c.retry}
          </button>
        </>
      ) : state === 'clash' ? (
        <>
          <span data-tone="bad">
            <CircleAlert size={15} aria-hidden /> {c.clashShort}
          </span>
          <button type="button" onClick={onChoose}>
            {c.clashLook}
          </button>
        </>
      ) : state === 'saving' ? (
        <span>{c.saving}</span>
      ) : state === 'saved' && show ? (
        <span>
          <Check size={15} strokeWidth={2.4} aria-hidden /> {c.saved}
        </span>
      ) : null}
    </span>
  );
}

const said = (c: ReturnType<typeof useWords>['c'], t: Todo) =>
  t.what === 'title_en' || t.what === 'title_ar'
    ? c.todo[t.what]((t.step ?? 0) + 1)
    : c.todo[t.what];

/** What is left before people can take the tour. Each line goes to its place. */
export function Left({
  items,
  onGo,
  setLang,
}: {
  items: Todo[];
  onGo: (step: number) => void;
  setLang: (l: 'en' | 'ar') => void;
}) {
  const { c } = useWords();
  const [open, setOpen] = useState(false);
  return (
    <Pop
      open={open}
      onOpenChange={setOpen}
      title={c.cantUpdate}
      align="start"
      trigger={
        <button type="button" className="tg-left">
          {c.todoCount(items.length)}
        </button>
      }
    >
      <TodoList
        items={items}
        onGo={(t) => {
          setOpen(false);
          if (t.what === 'title_ar') setLang('ar');
          if (t.what === 'title_en') setLang('en');
          if (t.step !== null) onGo(t.step);
        }}
      />
    </Pop>
  );
}
function TodoList({ items, onGo }: { items: Todo[]; onGo: (t: Todo) => void }) {
  const { c } = useWords();
  return (
    <ul className="tg-todo">
      {items.map((t, i) => (
        <li key={i}>
          <button type="button" className="tg-item" onClick={() => onGo(t)}>
            <ListPlus size={17} aria-hidden />
            {said(c, t)}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Sending changes to people who already have this tour. */
export function Update({
  tour,
  left,
  onDone,
}: {
  tour: Tour;
  left: number;
  /** `before` is what people had until now. */
  onDone: (ok: boolean, before: Tour | null) => void;
}) {
  const { c } = useWords();
  const store = useStore();
  const busy = store.state(tour.id) === 'saving';
  return (
    <Btn
      look="main"
      disabled={busy || left > 0}
      onClick={() => {
        const before = store.sent(tour.id);
        void store.send(tour.id).then((r) => onDone(r.ok, before));
      }}
    >
      {busy ? c.saving : c.update}
    </Btn>
  );
}

/** Back to what people see now. Asks first: the changes are gone for good. */
export function DiscardAsk({
  open,
  onClose,
  onDiscard,
}: {
  open: boolean;
  onClose: () => void;
  onDiscard: () => void;
}) {
  const { c } = useWords();
  return (
    <Ask open={open} onClose={onClose} title={c.discardAsk}>
      <p>{c.discardBody}</p>
      <footer>
        <Btn onClick={onClose}>{c.keep}</Btn>
        <Btn
          look="danger"
          onClick={() => {
            onClose();
            onDiscard();
          }}
        >
          {c.discard}
        </Btn>
      </footer>
    </Ask>
  );
}

/** Saved in another window after it was opened here: nothing is overwritten before the owner has chosen. */
export function ClashAsk({
  clash,
  onClose,
  onTake,
}: {
  clash: Clash | null;
  onClose: () => void;
  onTake: (take: 'mine' | 'theirs') => void;
}) {
  const { c } = useWords();
  // The words stay while the window closes.
  const [last, setLast] = useState(clash);
  if (clash && clash !== last) setLast(clash);
  const gone = last?.kind === 'gone';
  return (
    <Ask
      open={clash !== null}
      onClose={onClose}
      title={gone ? c.clashGone : c.clash}
    >
      <p>{gone ? c.clashGoneBody : c.clashBody}</p>
      <footer>
        <Btn onClick={() => onTake('theirs')}>
          {gone ? c.clashLet : c.clashTheirs}
        </Btn>
        <Btn look="main" onClick={() => onTake('mine')}>
          {gone ? c.clashKeep : c.clashMine}
        </Btn>
      </footer>
    </Ask>
  );
}

export function MoveTo({
  id,
  steps,
  onClose,
  onMove,
}: {
  id: string | null;
  steps: TourStep[];
  onClose: () => void;
  onMove: (from: number, to: number) => void;
}) {
  const { c, locale } = useWords();
  const from = steps.findIndex((s) => s.id === id);
  const typed = useRef({ text: '', at: 0 });
  /** Arrows walk the list; a number goes straight to its place. */
  const onKeyDown = (e: React.KeyboardEvent<HTMLOListElement>) => {
    const all = [...e.currentTarget.querySelectorAll('button')];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    let to = -1;
    if (e.key === 'ArrowDown') to = Math.min(at + 1, all.length - 1);
    else if (e.key === 'ArrowUp') to = Math.max(at - 1, 0);
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = all.length - 1;
    else if (/^[0-9]$/.test(e.key)) {
      const { text, at: when } = typed.current;
      const join = e.timeStamp - when < 900 ? text + e.key : e.key;
      typed.current = { text: join, at: e.timeStamp };
      to = Math.min(Number(join), all.length) - 1;
    }
    if (to < 0) return;
    e.preventDefault();
    all[to]?.focus();
  };
  return (
    <Ask
      open={id !== null && from >= 0}
      onClose={onClose}
      title={c.moveToTitle}
    >
      <ol className="tg-to" onKeyDown={onKeyDown}>
        {steps.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              aria-current={i === from || undefined}
              autoFocus={i === from}
              onClick={() => {
                onClose();
                if (i !== from) onMove(from, i);
              }}
            >
              <b>{i + 1}</b>
              <span>
                <bdi>
                  {s.title[locale] || s.title.en || s.title.ar || c.untitled}
                </bdi>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </Ask>
  );
}

/* ---- on a phone */

/** What the finger is on, and what to do with it. Nothing happens to the tour before "Explain this". */
export function Pointing({
  aim,
  title,
  onPick,
  onWider,
  canWiden,
  onOpen,
  onClear,
  onCancel,
  places,
}: {
  aim: Aim | null;
  title: string;
  onPick: () => void;
  onWider: () => void;
  canWiden: boolean;
  /** Go through this control to the page behind it. */
  onOpen: { label: string; run: () => void } | null;
  onClear: () => void;
  onCancel: (() => void) | null;
  places: ReactNode;
}) {
  const { c } = useWords();
  const [list, setList] = useState(false);
  return (
    <div className="tg-pointing">
      {aim ? (
        <>
          <p>
            <b>{aim.name}</b>
            {aim.danger ? (
              <span>
                {c.danger(aim.danger)} {c.dangerLight(aim.name)}
              </span>
            ) : null}
          </p>
          <div>
            <Btn
              look="main"
              icon={<MousePointerClick size={18} aria-hidden />}
              onClick={onPick}
            >
              {c.explain}
            </Btn>
            {canWiden ? (
              <Btn icon={<Maximize2 size={16} aria-hidden />} onClick={onWider}>
                {c.wider}
              </Btn>
            ) : null}
            {onOpen ? (
              <Btn onClick={onOpen.run} aria-label={onOpen.label}>
                {c.open}
              </Btn>
            ) : null}
            <Icon label={c.cancel} onClick={onClear}>
              <X size={19} aria-hidden />
            </Icon>
          </div>
        </>
      ) : (
        <>
          <p>
            <b>{title}</b>
          </p>
          <div>
            <Btn
              className="tg-wide"
              icon={<Rows3 size={17} aria-hidden />}
              onClick={() => setList(true)}
            >
              {c.placesHere}
            </Btn>
            {onCancel ? (
              <Icon label={c.cancel} onClick={onCancel}>
                <X size={19} aria-hidden />
              </Icon>
            ) : null}
          </div>
        </>
      )}
      <Sheet
        open={list && !aim}
        onClose={() => setList(false)}
        title={c.placesHere}
      >
        {places}
      </Sheet>
    </div>
  );
}

/** The script on one line: the step being written is wide, the others are only their places. */
export function Strip({
  tour,
  look,
  health,
  selected,
  onSelect,
  onAdd,
  onAll,
}: {
  tour: Tour;
  look: Look;
  health: StepHealth[];
  selected: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onAll: () => void;
}) {
  const { c } = useWords();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector('[aria-current]')?.scrollIntoView({
      block: 'nearest',
      inline: 'center',
      behavior: 'smooth',
    });
  }, [selected]);
  return (
    <nav className="tg-strip" aria-label={c.script}>
      <Icon label={c.script} onClick={onAll}>
        <Rows3 size={19} aria-hidden />
      </Icon>
      <div ref={box}>
        {tour.steps.map((s, i) => {
          const h = health[i]?.problem;
          const gone =
            h === 'gone_skipped' || h === 'gone_middle' || h === 'page_gone';
          return (
            <button
              key={s.id}
              type="button"
              aria-current={s.id === selected ? 'step' : undefined}
              aria-label={`${c.stepN(i + 1, tour.steps.length)}. ${s.title[look.locale] || c.untitled}`}
              data-problem={h ? '' : undefined}
              onClick={() => onSelect(s.id)}
            >
              <Chip
                portal={tour.portal}
                path={s.path}
                anchor={s.anchor}
                look={look}
                gone={gone}
              />
              <b>{i + 1}</b>
            </button>
          );
        })}
      </div>
      <Icon label={c.pointNext} className="tg-strip-add" onClick={onAdd}>
        <Plus size={21} strokeWidth={2.2} aria-hidden />
      </Icon>
    </nav>
  );
}
