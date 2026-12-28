/* The keyboard, in one place: what a key does, what the buttons say and what the window lists are the same lines, and a
   coach can give any of them another key. Letters are read by their position, so they work with an Arabic keyboard too.
   The Deck owns W, G, /, ?, [ and ], Ctrl K and Ctrl B: the Lab never takes them, and stays out of the way while the Deck
   waits for the letter after G. */
import { flushSync } from 'react-dom';
import { looksLikeProgram, readProgram } from '../../lib/workout-lab/read';
import {
  byPress,
  isSingle,
  keyFor,
  keyText,
  pressOf,
  type Command,
  type Reserved,
} from '../../lib/workout-lab/shortcuts';
import type { Day, Id } from '../../lib/workout-lab/types';
import {
  about,
  copyDayText,
  dropPicks,
  duplicate,
  moveTo,
  openDay,
  pick,
  remove,
  step,
  together,
} from './actions';
import { redoStep, undoStep } from './Header';
import { byKey, capture, morph } from './motion';
import type { Lab, Locale, Pane, Tab } from './store';

export const inText = (n: EventTarget | null) =>
  n instanceof HTMLElement &&
  (n.isContentEditable ||
    n.matches('input, textarea, select') ||
    n.closest('[role="menu"], [role="dialog"]') !== null);
const focusCell = (id: string, field = 'sets') =>
  requestAnimationFrame(() =>
    document
      .querySelector<HTMLElement>(`.ec-page [data-cell="${id}:${field}"]`)
      ?.focus(),
  );

/* ---- what the views do, for the keys and for the buttons ---- */
const inFocus = (lab: Lab) => lab.get().focus !== null;
/** Changes made while the sheet has the whole screen move the screen itself. */
const moving = (lab: Lab, change: () => void) => {
  if (inFocus(lab)) return morph(change);
  capture();
  change();
};
export const foldPage = (
  lab: Lab,
  on = lab.get().wide === null,
  by: Pane = 'week',
) =>
  moving(lab, () => {
    if (on) lab.set({ focus: null });
    lab.layout({ wide: on ? by : null });
  });
/** Focus mode, and back. The panels keep what the coach set for them, so leaving finds everything where it was. */
export function focusPage(lab: Lab) {
  /* A phone has one thing on its screen already. */
  if (!inFocus(lab) && document.querySelector('.ec[data-kind="phone"]')) return;
  /* Read when it happens, not when it was pressed: the press before may still be on its way. */
  morph(() => {
    const { focus, wide } = lab.get();
    lab.set(
      focus
        ? { focus: null, wide: focus.wide }
        : { focus: { wide, guest: false }, wide: null },
    );
  });
}
/** A tool beside the sheet in focus mode: it comes as a guest, and goes without a trace. */
export function guest(lab: Lab, on: boolean) {
  const { focus } = lab.get();
  if (focus && focus.guest !== on) lab.set({ focus: { ...focus, guest: on } });
}
/** Opens or folds a side for good. Opening one is the end of focus mode: the coach asked for more than the sheet. */
export function foldSide(lab: Lab, pane: Pane, on = !lab.get().folded[pane]) {
  const { focus } = lab.get();
  if (focus?.guest && pane === 'muscles') return guest(lab, false);
  const to = focus ? false : on;
  moving(lab, () => {
    lab.set({
      focus: null,
      ...(to
        ? {}
        : pane === 'week'
          ? { weekAt: Date.now() }
          : { tabAt: Date.now() }),
    });
    lab.layout({ folded: { ...lab.get().folded, [pane]: to } });
  });
}
export const showDense = (lab: Lab) => lab.layout({ dense: !lab.get().dense });
export function showAll(lab: Lab) {
  capture();
  lab.layout({
    all: !lab.get().all,
    wide: null,
    seek: lab.get().dayId ? { id: lab.get().dayId!, at: Date.now() } : null,
  });
}
/** Opens a tool. Asked for again it takes the page's room, and gives it back. */
export function showTab(lab: Lab, tab: Tab, again = true) {
  const s = lab.get();
  if (s.focus) {
    /* Beside the sheet. Asked for again it goes: there is no page whose room it could take. */
    if (s.focus.guest && s.tab === tab && !s.side && again)
      return guest(lab, false);
    lab.set({
      side: null,
      tabAt: Date.now(),
      focus: { ...s.focus, guest: true },
    });
    return lab.layout({ tab });
  }
  const here =
    s.tab === tab && !s.side && (!s.folded.muscles || s.wide === 'muscles');
  capture();
  if (here && again)
    return lab.layout({ wide: s.wide === 'muscles' ? null : 'muscles' });
  lab.set({ side: null, tabAt: Date.now() });
  lab.layout({ tab, folded: { ...s.folded, muscles: false } });
}

type Hand = {
  lab: Lab;
  day: Day | null;
  /** What it is about: the chosen ones, or the one the hand is on. */ ids: ReadonlySet<Id>;
  here: Id | null;
  e: KeyboardEvent;
};
export type Do = Command & {
  needs?: 'item';
  /** Works while a number or a name is being written. */ writing?: boolean;
  run: (h: Hand) => void;
};
export const GROUPS: { id: string; ar: string; en: string }[] = [
  { id: 'items', ar: 'التمارين', en: 'Exercises' },
  { id: 'view', ar: 'الشاشة', en: 'The screen' },
  { id: 'plan', ar: 'الخطة', en: 'The plan' },
];
const toDay =
  (by: 1 | -1) =>
  ({ lab, day, ids }: Hand) => {
    const open = lab.get().program.days.filter((d) => d.kind === 'session');
    const to = day && open[open.findIndex((d) => d.id === day.id) + by];
    if (to && moveTo(lab, ids, to))
      lab.set({ cursor: null, picked: new Set() });
  };
const reorder =
  (by: 1 | -1) =>
  ({ lab, ids, here }: Hand) => {
    step(lab, ids, by);
    if (here) focusCell(here, lab.get().cursor?.field);
  };
const walkDays =
  (by: 1 | -1) =>
  ({ lab }: Hand) => {
    const { program, dayId } = lab.get();
    const to = program.days[program.days.findIndex((d) => d.id === dayId) + by];
    if (to) openDay(lab, to.id, true);
  };
/** The days run from right to left in Arabic, so "the next day" is the arrow that points there. */
export const commands = (locale: Locale, template = false): readonly Do[] =>
  (template ? TEMPLATES : LISTS)[locale];
const list = (rtl: boolean): Do[] => [
  {
    id: 'write',
    group: 'items',
    key: 'A',
    ar: 'اكتب تمرين',
    en: 'Write an exercise',
    run: ({ lab }) => {
      /* At once, because the next letters are already the exercise's name. */
      const line = () =>
        document.querySelector<HTMLElement>('.ec [data-write]');
      if (line()) return line()!.focus();
      if (lab.get().wide) flushSync(() => foldPage(lab, false));
      line()?.focus();
    },
  },
  {
    id: 'replace',
    group: 'items',
    key: 'R',
    ar: 'بدّل',
    en: 'Replace',
    needs: 'item',
    run: ({ lab, here }) => lab.set({ replacing: here }),
  },
  {
    id: 'note',
    group: 'items',
    key: 'N',
    ar: 'ملحوظة',
    en: 'Note',
    needs: 'item',
    run: ({ lab, here }) => lab.set({ noting: here }),
  },
  {
    id: 'sets',
    group: 'items',
    key: 'S',
    ar: 'كل مجموعة لوحدها',
    en: 'Each set on its own',
    needs: 'item',
    run: ({ lab, here }) =>
      lab.set({ opened: lab.get().opened === here ? null : here }),
  },
  {
    id: 'pick',
    group: 'items',
    key: 'Space',
    ar: 'اختار',
    en: 'Select',
    needs: 'item',
    run: ({ lab, here }) => pick(lab, here!, 'toggle'),
  },
  {
    id: 'pickTo',
    group: 'items',
    key: 'Shift+Space',
    ar: 'اختار لحد هنا',
    en: 'Select to here',
    needs: 'item',
    run: ({ lab, here }) => pick(lab, here!, 'range'),
  },
  {
    id: 'pickAll',
    group: 'items',
    key: 'Ctrl+A',
    ar: 'اختار اليوم كله',
    en: 'Select the day',
    run: ({ lab, day }) => {
      if (day?.items.length)
        lab.set({ picked: new Set(day.items.map((i) => i.id)) });
    },
  },
  {
    id: 'up',
    group: 'items',
    key: 'Alt+ArrowUp',
    ar: 'اطلع بيه',
    en: 'Move up',
    needs: 'item',
    run: reorder(-1),
  },
  {
    id: 'down',
    group: 'items',
    key: 'Alt+ArrowDown',
    ar: 'انزل بيه',
    en: 'Move down',
    needs: 'item',
    run: reorder(1),
  },
  {
    id: 'toNext',
    group: 'items',
    key: rtl ? 'Alt+ArrowLeft' : 'Alt+ArrowRight',
    ar: 'انقله لليوم اللي بعده',
    en: 'To the next day',
    needs: 'item',
    run: toDay(1),
  },
  {
    id: 'toPrev',
    group: 'items',
    key: rtl ? 'Alt+ArrowRight' : 'Alt+ArrowLeft',
    ar: 'انقله لليوم اللي قبله',
    en: 'To the day before',
    needs: 'item',
    run: toDay(-1),
  },
  {
    id: 'duplicate',
    group: 'items',
    key: 'Ctrl+D',
    ar: 'كرر',
    en: 'Duplicate',
    needs: 'item',
    run: ({ lab, ids }) => {
      byKey();
      duplicate(lab, ids);
    },
  },
  {
    id: 'together',
    group: 'items',
    key: 'Ctrl+G',
    ar: 'سوبرسيت',
    en: 'Superset',
    needs: 'item',
    run: ({ lab, ids }) => together(lab, ids),
  },
  {
    id: 'remove',
    group: 'items',
    key: 'Delete',
    ar: 'شيل',
    en: 'Remove',
    needs: 'item',
    run: ({ lab, day, ids, here }) => {
      const field = lab.get().cursor?.field,
        at = day?.items.findIndex((i) => i.id === here) ?? 0;
      byKey();
      remove(lab, ids);
      const rest = lab.day()?.items ?? [],
        next = rest[Math.min(Math.max(0, at), rest.length - 1)];
      if (next) focusCell(next.id, field);
      else
        document.querySelector<HTMLElement>('.ec-page [data-write]')?.focus();
    },
  },
  {
    id: 'dense',
    group: 'view',
    key: 'D',
    ar: 'مختصر',
    en: 'Compact',
    run: ({ lab }) => showDense(lab),
  },
  {
    id: 'all',
    group: 'view',
    key: 'V',
    ar: 'كل الأيام ورا بعض',
    en: 'All days, one after the other',
    run: ({ lab }) => showAll(lab),
  },
  {
    id: 'week',
    group: 'view',
    key: 'E',
    ar: 'الأسبوع كله بأرقامه',
    en: 'The whole week with its numbers',
    run: ({ lab }) => foldPage(lab, lab.get().wide !== 'week'),
  },
  {
    id: 'focus',
    group: 'view',
    key: 'F',
    ar: 'وضع التركيز',
    en: 'Focus mode',
    run: ({ lab }) => focusPage(lab),
  },
  {
    id: 'muscles',
    group: 'view',
    key: 'M',
    ar: 'العضلات، وتاني مرة بالعرض',
    en: 'Muscles, and wide the second time',
    run: ({ lab }) => showTab(lab, 'muscles'),
  },
  {
    id: 'intake',
    group: 'view',
    key: 'I',
    ar: 'الاستمارة',
    en: 'Intake form',
    run: ({ lab }) => showTab(lab, 'intake'),
  },
  {
    id: 'calc',
    group: 'view',
    key: 'C',
    ar: 'الحاسبات',
    en: 'Calculators',
    run: ({ lab }) => showTab(lab, 'calc'),
  },
  {
    id: 'foldWeek',
    group: 'view',
    key: '',
    ar: 'اطوي الأسبوع',
    en: 'Fold the week',
    run: ({ lab }) => foldSide(lab, 'week'),
  },
  {
    id: 'foldTools',
    group: 'view',
    key: '',
    ar: 'اطوي العضلات والحاسبات',
    en: 'Fold muscles and calculators',
    run: ({ lab }) => foldSide(lab, 'muscles'),
  },
  {
    id: 'dayBefore',
    group: 'plan',
    key: 'PageUp',
    ar: 'اليوم اللي قبله',
    en: 'Day before',
    run: walkDays(-1),
  },
  {
    id: 'dayAfter',
    group: 'plan',
    key: 'PageDown',
    ar: 'اليوم اللي بعده',
    en: 'Day after',
    run: walkDays(1),
  },
  {
    id: 'bring',
    group: 'plan',
    key: 'B',
    ar: 'هات من خطة تانية',
    en: 'Bring from another plan',
    run: ({ lab }) =>
      lab.set({
        side: lab.get().side?.kind === 'bring' ? null : { kind: 'bring' },
      }),
  },
  {
    id: 'versions',
    group: 'plan',
    key: 'P',
    ar: 'النسخ المنشورة',
    en: 'Published versions',
    run: ({ lab }) => {
      if (lab.get().versions.length)
        lab.set({
          side:
            lab.get().side?.kind === 'versions' ? null : { kind: 'versions' },
        });
    },
  },
  {
    id: 'copy',
    group: 'plan',
    key: 'Ctrl+C',
    ar: 'انسخ اليوم كنص',
    en: 'Copy the day as text',
    run: ({ lab, day }) => {
      const { picked } = lab.get();
      if (day)
        void copyDayText(
          lab,
          picked.size
            ? { ...day, items: day.items.filter((i) => picked.has(i.id)) }
            : day,
        );
    },
  },
  {
    id: 'undo',
    group: 'plan',
    key: 'Ctrl+Z',
    ar: 'ارجع',
    en: 'Undo',
    run: ({ lab }) => {
      byKey();
      undoStep(lab);
    },
  },
  {
    id: 'redo',
    group: 'plan',
    key: 'Ctrl+Y',
    ar: 'قدّم',
    en: 'Redo',
    run: ({ lab }) => {
      byKey();
      redoStep(lab);
    },
  },
  {
    id: 'publish',
    group: 'plan',
    key: 'Ctrl+Enter',
    ar: 'راجع وانشر',
    en: 'Review and publish',
    writing: true,
    run: ({ lab }) => {
      const button = document.querySelector<HTMLElement>('.ec .ec-publish');
      if (button) button.click();
      else if (lab.get().template)
        lab.say(lab.t('كله محفوظ', 'Everything is saved'));
    },
  },
  {
    id: 'mine',
    group: 'plan',
    key: 'H',
    ar: 'الشاشة دي',
    en: 'This window',
    run: ({ lab }) => lab.set({ window: 'keys' }),
  },
];
const LISTS: Record<Locale, readonly Do[]> = {
  ar: list(true),
  en: list(false),
};
/** The same commands under the same keys, in the words of a template. */
const OTHERWISE: Record<string, Pick<Do, 'ar' | 'en'>> = {
  intake: { ar: 'محتاج إيه من العميل', en: 'What it needs' },
  versions: { ar: 'النسخ المحفوظة', en: 'Saved versions' },
  publish: { ar: 'احفظ القالب', en: 'Save template' },
};
const inTemplate = (l: readonly Do[]): Do[] =>
  l.map((c) => ({ ...c, ...OTHERWISE[c.id] }));
const TEMPLATES: Record<Locale, readonly Do[]> = {
  ar: inTemplate(LISTS.ar),
  en: inTemplate(LISTS.en),
};

/** Keys of the sheet itself. They are how numbers are written, so they stay where they are. */
export const FIXED: { ar: string; en: string; keys: string }[] = [
  {
    keys: 'Tab',
    ar: 'خد أرقامك المعتادة وانت بتكتب',
    en: 'Take your usual numbers while writing',
  },
  {
    keys: 'Enter',
    ar: 'ضيفه، أو عدّل الرقم',
    en: 'Add it, or change a number',
  },
  { keys: '0-9', ar: 'اكتب على الرقم على طول', en: 'Type over a number' },
  {
    keys: 'ArrowUp+ArrowDown+ArrowLeft+ArrowRight',
    ar: 'اتحرك بين الأرقام',
    en: 'Walk the numbers',
  },
  { keys: 'Shift+ArrowUp+ArrowDown', ar: 'زوّد أو قلّل', en: 'Raise or lower' },
  { keys: 'Ctrl+V', ar: 'الصق برنامج كامل', en: 'Paste a whole program' },
  { keys: 'Escape', ar: 'ارجع خطوة لورا', en: 'Step out' },
];
const own = (keys: string[], ar: string, en: string): Reserved[] =>
  keys.map((key) => ({ key, ar, en }));
export const RESERVED: readonly Reserved[] = [
  ...own(
    ['W', 'G', '/', 'Shift+/', '[', ']', 'Ctrl+K', 'Ctrl+B'],
    'باقي البرنامج',
    'the rest of the app',
  ),
  ...own(
    [
      'Tab',
      'Shift+Tab',
      'Enter',
      'Shift+Enter',
      'Escape',
      'Backspace',
      'Ctrl+V',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'Shift+ArrowUp',
      'Shift+ArrowDown',
      'Shift+ArrowLeft',
      'Shift+ArrowRight',
      ...'0123456789+-=',
    ],
    'كتابة الأرقام',
    'writing numbers',
  ),
];

/** The key of a command as the coach has it now: "Ctrl D", or nothing. */
export function keyOf(lab: Lab, id: string): string {
  const { mine, locale, template } = lab.get();
  const c = commands(locale, template).find((x) => x.id === id);
  const key = c && keyFor(c, mine.keys);
  return key && (mine.singles || !isSingle(key)) ? keyText(key) : '';
}

const SAVE = { id: 'publish', key: 'Ctrl+Enter', ar: '', en: '', group: '' };
let chord = 0;
export function onKey(e: KeyboardEvent, lab: Lab) {
  if (
    e.defaultPrevented ||
    e.isComposing ||
    e.keyCode === 229 ||
    e.key === 'Process'
  )
    return;
  if (
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    e.key.length === 1 &&
    e.code !== 'Space' &&
    (e.repeat ||
      document.querySelector('[data-platform-shell][data-single-keys="off"]'))
  )
    return;
  const s = lab.get();
  const text = inText(e.target);
  if (!e.ctrlKey && !e.metaKey && !e.altKey && !text) {
    if (e.code === 'KeyG') {
      chord = Date.now();
      return;
    }
    if (Date.now() - chord < 1600 && e.key.length === 1) {
      chord = 0;
      return;
    }
  }
  if (e.key === 'Escape' && !e.defaultPrevented) {
    if (text) return;
    if (s.preview) return lab.preview(null);
    if (s.picked.size) return dropPicks(lab);
    if (s.review) return lab.set({ review: false });
    if (s.side) return lab.set({ side: null });
    if (s.opened) return lab.set({ opened: null });
    if (s.wide) return foldPage(lab, false);
    /* The muscle's row is not on the screen in focus mode, so there is nothing to see closing. */
    if (s.muscle && (!s.focus || s.focus.guest))
      return lab.set({ muscle: null });
    if (s.focus?.guest) return guest(lab, false);
    if (s.focus) return focusPage(lab);
    return;
  }
  const press = pressOf(e);
  if (!press) return;
  const known = byPress(
    commands(s.locale, s.template),
    s.mine.keys,
    s.mine.singles,
  );
  /* Two habits that have no line of their own: the other way to redo, and Backspace for what is chosen. */
  const c =
    known.get(press) ??
    (press === 'Ctrl+Shift+Z'
      ? known.get(
          keyFor(
            { id: 'redo', key: 'Ctrl+Y', ar: '', en: '', group: '' },
            s.mine.keys,
          ) ?? '',
        )
      : press === 'Backspace' && s.picked.size
        ? commands(s.locale).find((x) => x.id === 'remove')
        : /* What every editor with a save button answers to. */
          press === 'Ctrl+S' && s.template
          ? known.get(keyFor(SAVE, s.mine.keys) ?? '')
          : undefined);
  if (!c || (text && !c.writing)) return;
  if (s.review && !['undo', 'redo', 'publish'].includes(c.id)) return;
  /* Space and Enter on a button press that button. On a number, or on nothing, they are ours. */
  const target = e.target as HTMLElement;
  if (
    /(?:^|\+)(?:Space|Enter)$/.test(press) &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !target.matches?.('.ec-num, body')
  )
    return;
  if (c.id === 'copy' && window.getSelection()?.toString()) return;
  /* The row the hand is on: where the focus stands, then the last number touched. */
  const row = document.activeElement?.closest<HTMLElement>(
    '.ec-page [data-row]',
  )?.dataset.row;
  if (row && row !== s.cursor?.itemId)
    lab.set({ cursor: { itemId: row, field: s.cursor?.field ?? 'sets' } });
  const here = row ?? s.cursor?.itemId ?? [...s.picked][0] ?? null,
    ids = about(lab);
  if (c.needs === 'item' && (!here || !ids.size)) return;
  e.preventDefault();
  if (e.repeat && c.group === 'view') return;
  c.run({ lab, day: lab.day(), ids, here, e });
}

export function onPaste(e: ClipboardEvent, lab: Lab) {
  if (inText(e.target) || lab.get().review) return;
  const said = e.clipboardData?.getData('text') ?? '';
  const day = lab.day();
  if (!said.trim() || (!day && lab.get().program.days.length)) return;
  e.preventDefault();
  if (!day)
    return lab.set({ paste: { days: readProgram(said), at: Date.now() } });
  if (day.kind === 'rest')
    return lab.say(
      lab.t(
        'ده يوم راحة. افتح يوم تمرين والصق',
        'That is a rest day. Open a training day and paste',
      ),
    );
  if (lab.get().wide) foldPage(lab, false);
  if (looksLikeProgram(said))
    lab.set({ paste: { days: readProgram(said), at: Date.now() } });
  else lab.set({ ask: { text: said.trim(), at: Date.now() } });
}
