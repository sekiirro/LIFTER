'use client';

import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronRight, Users } from 'lucide-react';
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { Exercise, Muscle } from '../../../lib/exercise-catalog/types';
import {
  EQUIPMENT_NAMES,
  MUSCLE_NAMES,
} from '../../../lib/exercise-catalog/vocabulary';
import type { Code } from './body';
import { Glyph } from './glyphs';
import type { Lit } from './Stage';
import { fold } from '../../../lib/exercise-catalog/search';
import { nameOf, sayParts, type Run } from './model';
import { useLibrary } from './store';

/** What the page may ask of the body. */
export type Body = {
  point: (it: Exercise | Code | null) => void;
  /** While muscles are being chosen for a record, pressing the body answers that question. */
  borrow: (use: Borrowed | null) => void;
};
export type Role = 'main' | 'help';
export type Borrowed = {
  pick: (code: Muscle) => void;
  lit: Lit;
  role: Role;
  ask: (role: Role) => void;
  done?: () => void;
};
export const BodyContext = createContext<Body>({
  point: () => {},
  borrow: () => {},
});
export const useBody = () => useContext(BodyContext);

export const EXTRA_NAMES: Record<string, { en: string; ar: string }> = {
  neck: { en: 'Neck', ar: 'الرقبة' },
  tibialis: { en: 'Shin', ar: 'قصبة الساق' },
  serratus: { en: 'Serratus', ar: 'العضلة المنشارية' },
  obliques: { en: 'Obliques', ar: 'بطن جانبي' },
};
export const litOf = (
  e: Pick<Exercise, 'primary' | 'secondary' | 'region' | 'movement'>,
): Lit => ({
  main:
    e.region === 'obliques'
      ? ['obliques']
      : e.primary
        ? [e.primary]
        : (({
            neck_extension: ['neck'],
            neck_flexion: ['neck'],
            dorsiflexion: ['tibialis'],
            push_up: ['serratus'],
          }[e.movement] as Code[] | undefined) ?? []),
  help: e.secondary,
});

/** Both names of an exercise, the reader's language first. */
export function Name({ e }: { e: Exercise }) {
  const { locale } = useLibrary();
  const mine = nameOf(e, locale);
  return <bdi lang={locale === 'ar' && e.ar ? 'ar' : 'en'}>{mine}</bdi>;
}

/** A name in a list: the words of its movement are the strong ones, what sets it apart follows. */
export const Title = memo(function Title({ e }: { e: Exercise }) {
  const { locale, catalogue } = useLibrary();
  const mine = nameOf(e, locale);
  const own =
    catalogue?.movements[e.movement]?.[locale === 'ar' && e.ar ? 'ar' : 'en'];
  const parts = useMemo(() => {
    const words = new Set(
      fold(own ?? '')
        .split(' ')
        .filter(Boolean),
    );
    const out: { text: string; strong: boolean }[] = [];
    for (const w of mine.split(/(?<=\s)/)) {
      const strong = fold(w)
        .split(' ')
        .some((x) => words.has(x));
      if (out.length && out.at(-1)!.strong === strong) out.at(-1)!.text += w;
      else out.push({ text: w, strong });
    }
    // Nothing of the movement in it: then all of it is the name.
    return out.some((p) => p.strong) ? out : [{ text: mine, strong: true }];
  }, [mine, own]);
  return (
    <bdi lang={locale === 'ar' && e.ar ? 'ar' : 'en'}>
      {parts.map((p, i) =>
        p.strong ? <b key={i}>{p.text}</b> : <span key={i}>{p.text}</span>,
      )}
    </bdi>
  );
});

/** The prescription as text on the page. A piece never breaks, and Arabic parts them with space, not with a comma stuck to a digit. */
export function Say({ p }: { p: Exercise['defaults'] }) {
  const { locale } = useLibrary();
  const all = sayParts(p, locale);
  return (
    <span className="xlb-say">
      {all.map((x, i) => (
        <span key={i}>
          {x}
          {locale === 'en' && i < all.length - 1 && ','}
        </span>
      ))}
    </span>
  );
}

/** The gym's own, not LIFTER's: the same sign as in the food library. */
export function Ours() {
  const { t } = useLibrary();
  return (
    <small className="xlb-ours-sign">
      <Users aria-hidden size={14} />
      {t.onlyHere}
    </small>
  );
}

/** The equipment of an exercise: its sign and its word, always together and always in the same place. */
export function Tool({ e }: { e: Pick<Exercise, 'equipment'> }) {
  const { locale, t } = useLibrary();
  const it = e.equipment[0] ?? null;
  return (
    <span className="xlb-tool">
      <Glyph of={it} />
      <span>{it ? EQUIPMENT_NAMES[it][locale] : t.noTool}</span>
    </span>
  );
}

/** One line is one exercise, everywhere: its name, its equipment, and all of it can be pressed. */
export const Row = memo(function Row({
  e,
  sure,
  note,
  result,
  onOpen,
}: {
  e: Exercise;
  /** The one Enter opens. */ sure?: boolean;
  note?: ReactNode;
  /** It answers a search. */ result?: boolean;
  onOpen: (e: Exercise) => void;
}) {
  const { t, drafts } = useLibrary();
  const body = useBody();
  return (
    <li>
      <button
        type="button"
        className="xlb-item"
        data-word={e.key}
        data-result={result ? e.key : undefined}
        data-sure={sure ? '' : undefined}
        data-changed={drafts[e.key] ? '' : undefined}
        onPointerEnter={(p) => p.pointerType !== 'touch' && body.point(e)}
        onPointerLeave={() => body.point(null)}
        onFocus={(f) =>
          f.currentTarget.matches(':focus-visible') && body.point(e)
        }
        onBlur={() => body.point(null)}
        onClick={() => onOpen(e)}
      >
        <span className="xlb-item-name">
          <span data-name="">
            <Title e={e} />
          </span>
          {e.workspace && (
            <>
              {' '}
              <Ours />
            </>
          )}
          {note && <small> {note}</small>}
          {drafts[e.key] && (
            <i className="xlb-dot" title={t.notSaved}>
              <span className="xlb-sr">{t.notSaved}</span>
            </i>
          )}
        </span>
        <Tool e={e} />
        <ChevronRight aria-hidden size={16} className="xlb-flip xlb-item-go" />
      </button>
    </li>
  );
});

/** Past this many, a movement shows the first few and says how many are left. */
const MANY = 16;
const FIRST = 10;

/** The exercises of one movement. */
export function RunList({
  run,
  onOpen,
}: {
  run: Run;
  onOpen: (e: Exercise) => void;
}) {
  const { t, unfolded, unfold } = useLibrary();
  const list = useRef<HTMLUListElement>(null);
  const id = `${run.movement}:${run.muscle ?? ''}`;
  const rest =
    run.list.length <= MANY || unfolded.has(id)
      ? run.list
      : run.list.slice(0, FIRST);
  const more = () => {
    unfold(id);
    requestAnimationFrame(() =>
      list.current
        ?.querySelectorAll('button')
        [FIRST]?.focus({ preventScroll: true }),
    );
  };
  return (
    <ul ref={list} className="xlb-run" data-family={id}>
      {rest.map((e) => (
        <Row key={e.key} e={e} onOpen={onOpen} />
      ))}
      {rest.length < run.list.length && (
        <li>
          <button
            type="button"
            className="xlb-item xlb-item-more"
            onClick={more}
          >
            {t.more1(run.list.length - rest.length)}
          </button>
        </li>
      )}
    </ul>
  );
}

/** A quiet panel that grows from the thing pressed. */
export function Pop({
  trigger,
  children,
  label,
  open,
  onOpenChange,
  wide,
}: {
  trigger: ReactNode;
  children: ReactNode;
  label: string;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  wide?: boolean;
}) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="xlb xlb-pop"
          data-wide={wide || undefined}
          align="start"
          sideOffset={8}
          collisionPadding={16}
          aria-label={label}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Finds one exercise inside a panel: for an alternative, or to merge into. */
export function Picker({
  label,
  start,
  exclude,
  onPick,
}: {
  label: string;
  start: { exercise: Exercise; note?: string }[];
  exclude: readonly string[];
  onPick: (e: Exercise) => void;
}) {
  const { index, t } = useLibrary();
  const body = useBody();
  const [q, setQ] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const found = useMemo(() => {
    if (!q.trim())
      return start.filter((s) => !exclude.includes(s.exercise.key));
    const r = index.search(q, { limit: 8 });
    return [...r.matches, ...(r.near?.matches ?? [])]
      .filter((m) => !exclude.includes(m.exercise.key))
      .slice(0, 8)
      .map((m) => ({ exercise: m.exercise, note: t.reason[m.reason] }));
  }, [q, index, start, exclude, t]);
  const move = (k: KeyboardEvent) => {
    if (k.key !== 'ArrowDown' && k.key !== 'ArrowUp') return;
    const all = [...(list.current?.querySelectorAll('button') ?? [])];
    const i =
      all.indexOf(document.activeElement as HTMLButtonElement) +
      (k.key === 'ArrowDown' ? 1 : -1);
    k.preventDefault();
    if (i < 0)
      (
        list.current?.parentElement?.querySelector(
          'input',
        ) as HTMLElement | null
      )?.focus();
    else all[Math.min(i, all.length - 1)]?.focus();
  };
  return (
    <div className="xlb-picker" onKeyDown={move}>
      <input
        autoFocus
        className="xlb-input"
        value={q}
        onChange={(c) => setQ(c.target.value)}
        placeholder={t.find}
        aria-label={label}
      />
      <ul ref={list}>
        {found.map(({ exercise: e, note }) => (
          <li key={e.key}>
            <button
              type="button"
              onPointerEnter={() => body.point(e)}
              onPointerLeave={() => body.point(null)}
              onFocus={() => body.point(e)}
              onClick={() => (body.point(null), onPick(e))}
            >
              <span>
                <Name e={e} />
              </span>
              {note && <small>{note}</small>}
            </button>
          </li>
        ))}
        {!found.length && q.trim() && (
          <li className="xlb-soft">{t.nothing(q.trim())}</li>
        )}
      </ul>
      <span className="xlb-sr" role="status">
        {q ? t.results(found.length) : ''}
      </span>
    </div>
  );
}

/** Main and helping muscles as a sentence, edited on the body or in words. */
export function MusclesSentence({
  primary,
  secondary,
}: {
  primary: Muscle | null;
  secondary: readonly Muscle[];
}) {
  const { t, locale } = useLibrary();
  if (!primary) return <span className="xlb-soft">{t.musclesUnknown}</span>;
  const name = (m: Muscle, first?: boolean) =>
    locale === 'en' && !first
      ? MUSCLE_NAMES[m].en.toLowerCase()
      : MUSCLE_NAMES[m][locale];
  const plural = (m: Muscle) =>
    /s$/.test(MUSCLE_NAMES[m].en) &&
    !/^(Biceps|Triceps)$/.test(MUSCLE_NAMES[m].en)
      ? t.leadN
      : t.lead;
  const all = secondary.map((m, i) => <b key={m}>{name(m, i === 0)}</b>);
  const joined = all.flatMap((b, i) =>
    i === 0
      ? [b]
      : i === all.length - 1
        ? [` ${t.and}${locale === 'en' ? ' ' : ''}`, b]
        : [locale === 'ar' ? '، ' : ', ', b],
  );
  return (
    <>
      {locale === 'ar' ? (
        <span>
          {t.lead} <b className="xlb-leads">{name(primary, true)}</b>.
        </span>
      ) : (
        <span>
          <b className="xlb-leads">{name(primary, true)}</b> {plural(primary)}.
        </span>
      )}{' '}
      {secondary.length > 0 && (
        <span>
          {joined}{' '}
          {secondary.length > 1 || /s$/.test(MUSCLE_NAMES[secondary[0]!].en)
            ? t.helpN
            : t.help1}
          .
        </span>
      )}
    </>
  );
}

/** Two questions, one list: which muscle leads, and which ones help. The body answers the same question. */
export function MuscleChooser({
  primary,
  secondary,
  onChange,
  onDone,
}: {
  primary: Muscle | null;
  secondary: readonly Muscle[];
  onChange: (p: Muscle | null, s: Muscle[]) => void;
  onDone?: () => void;
}) {
  const { t, locale } = useLibrary();
  const body = useBody();
  const [role, setRole] = useState<Role>('main');
  const latest = useRef({ primary, secondary, onChange, role });
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
    latest.current = { primary, secondary, onChange, role };
  });
  const press = useRef((m: Muscle) => {
    const { primary: p, secondary: s, onChange: set, role: r } = latest.current;
    if (r === 'main') {
      set(
        p === m ? null : m,
        s.filter((x) => x !== m),
      );
      // The first time, the next question follows by itself.
      if (!p) setRole('help');
    } else if (p !== m)
      set(p, s.includes(m) ? s.filter((x) => x !== m) : [...s, m]);
  });
  useEffect(() => {
    body.borrow({
      pick: press.current,
      lit: { main: primary ? [primary] : [], help: [...secondary] },
      role,
      ask: setRole,
      done: () => (done.current ? done.current() : body.borrow(null)),
    });
  }, [body, primary, secondary, role]);
  useEffect(() => () => body.borrow(null), [body]);
  return (
    <div className="xlb-chooser">
      <RoleSwitch role={role} onRole={setRole} />
      <div
        className="xlb-picks"
        role="group"
        aria-label={role === 'main' ? t.whichLeads : t.whichHelp}
      >
        {(Object.keys(MUSCLE_NAMES) as Muscle[]).map((m) => {
          const state =
            primary === m ? 'main' : secondary.includes(m) ? 'help' : undefined;
          return (
            <button
              key={m}
              type="button"
              className="xlb-pick-one"
              data-state={state}
              aria-pressed={
                role === 'main' ? state === 'main' : state === 'help'
              }
              aria-disabled={(role === 'help' && state === 'main') || undefined}
              onPointerEnter={(p) => p.pointerType !== 'touch' && body.point(m)}
              onPointerLeave={() => body.point(null)}
              onClick={() => press.current(m)}
            >
              {state && <Check aria-hidden size={15} />}
              {MUSCLE_NAMES[m][locale]}
              {state && (
                <span className="xlb-sr">
                  , {state === 'main' ? t.main : t.helping}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="xlb-chooser-end">
        <p className="xlb-soft">{role === 'main' ? t.leadsHow : t.helpsHow}</p>
        {onDone && (
          <button type="button" className="xlb-second" onClick={onDone}>
            {t.doneMuscles}
          </button>
        )}
      </div>
    </div>
  );
}

export function RoleSwitch({
  role,
  onRole,
}: {
  role: Role;
  onRole: (r: Role) => void;
}) {
  const { t } = useLibrary();
  return (
    <div
      className="xlb-switch xlb-roles"
      role="radiogroup"
      aria-label={t.editMuscles}
      data-at={role === 'main' ? 'names' : 'numbers'}
    >
      {(['main', 'help'] as const).map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={role === r}
          tabIndex={role === r ? 0 : -1}
          onClick={() => onRole(r)}
          onKeyDown={(k) =>
            ['ArrowLeft', 'ArrowRight'].includes(k.key) &&
            (k.preventDefault(),
            onRole(r === 'main' ? 'help' : 'main'),
            (
              (k.currentTarget.nextElementSibling ??
                k.currentTarget.previousElementSibling) as HTMLElement | null
            )?.focus())
          }
        >
          {r === 'main' ? t.leads1 : t.helps1}
        </button>
      ))}
    </div>
  );
}
