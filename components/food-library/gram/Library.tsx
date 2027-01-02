'use client';

import { pageKeyAllowed } from '../../po/deck/pageKeys';

import { Plus, X } from 'lucide-react';
import { Dialog, Tooltip } from 'radix-ui';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  judgeFood,
  loadLibrary,
  loadRecord,
  removeFood,
  saveFood,
} from '../../../app/(app)/food-library/library-actions';
import {
  countFilters,
  inUnit,
  NO_FILTERS,
  type LibraryFood,
} from '../../../lib/food-library/ask';
import type {
  FoodRecord,
  Verdict,
  Written,
} from '../../../lib/food-library/record';
import { useLate } from '../../../lib/nutrition-lab/use-late';
import { have, listOf, type Have } from '../../../lib/nutrition-lab/food-parts';
import { loadMoreFoods } from '../../plans/nutrition/nx/actions';
import { foodNews, readFoods } from '../../plans/nutrition/nx/cache';
import { keptFor } from '../../../lib/device/kept';
import { ToastProvider, useToast } from '../../ui/Toast';
import { LeaveDialog, RemoveDialog, SameDialog } from './Dialogs';
import { Find, MeasureLine, Sifted } from './Find';
import { List, rowId } from './List';
import {
  Btn,
  nameOf,
  Num,
  PHONE,
  plainNumber,
  Tip,
  unitWord,
  useMedia,
  useWeighed,
} from './parts';
import { recordOf } from './Proof';
import { message, Stage, Together, type StageActions } from './Stage';
import {
  askOf,
  canEdit,
  canSwap,
  gather,
  isOwner,
  LibraryStore,
  linesOf,
  MOST_BESIDE,
  portionNow,
  shelfCounts,
  StoreProvider,
  useFl,
  useLocale,
  useStore,
  useT,
  wordsOf,
  type Line,
  type Setup,
  type Shelf,
  type State,
} from './store';
import { PageMark } from './PageMark';
import { amountOf, readAddress, writeAddress, type Address } from './url';
import { weighedOf } from '../../../lib/food-library/ask';
import type { Draft } from './draft';
import { Write } from './Write';
import './gram.css';

type Give = (
  have?: Have,
  workspaceId?: string | null,
) => ReturnType<typeof loadLibrary>;

export function FoodLibrary({
  setup,
  give = loadLibrary,
}: {
  setup: Setup;
  give?: Give;
}) {
  const [store] = useState(() => new LibraryStore(setup));
  return (
    <ToastProvider
      dismissLabel={
        setup.locale === 'ar' ? 'اقفل الرسالة' : 'Dismiss the message'
      }
    >
      <Tooltip.Provider delayDuration={450} skipDelayDuration={300}>
        <StoreProvider store={store}>
          <Page give={give} />
        </StoreProvider>
      </Tooltip.Provider>
    </ToastProvider>
  );
}

const whole = (s: State) => s;
const recentKey = (s: State) => `lifter.food-library.recent.${s.setup.person}`;

function readRecent(s: State): string[] {
  try {
    const list: unknown = JSON.parse(
      localStorage.getItem(recentKey(s)) ?? '[]',
    );
    return Array.isArray(list)
      ? list.filter((id) => typeof id === 'string').slice(0, 12)
      : [];
  } catch {
    return [];
  }
}

/** A press whose answer got lost goes out again under its own number: the database then says what it already did. */
function useNumbered() {
  const numbers = useRef(new Map<string, string>());
  return useCallback(
    async <T extends { status: string }>(
      what: unknown,
      ask: (key: string) => Promise<T>,
    ): Promise<T | { status: 'unavailable' }> => {
      const of = JSON.stringify(what);
      const key = numbers.current.get(of) ?? crypto.randomUUID();
      numbers.current.set(of, key);
      const result = await ask(key).catch(() => ({
        status: 'unavailable' as const,
      }));
      if (result.status !== 'unavailable') numbers.current.delete(of);
      return result;
    },
    [],
  );
}

function Page({ give }: { give: Give }) {
  const store = useStore();
  const s = useFl(whole);
  const t = useT();
  const locale = useLocale();
  const toast = useToast();
  const phone = useMedia(PHONE);
  const listId = useId().replace(/[^\w-]/g, '');
  const field = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const guardRef = useRef<(() => boolean) | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ run: () => void } | null>(null);
  const [dialog, setDialog] = useState<{
    kind: 'same' | 'remove';
    id: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [record, setRecord] = useState<FoodRecord | null>(null);
  const [carry, setCarry] = useState<{
    start: Draft;
    mine: Draft;
    time: number;
  } | null>(null);
  const [sheet, setSheet] = useState(false);
  /** The list on screen came from the server, not from what this device kept. */
  const [fresh, setFresh] = useState(false);
  /** The server did not answer: these are the foods of an earlier visit. */
  const [old, setOld] = useState(false);
  /** The food of this address is not here: removed, hidden, or never this person's to see. */
  const [missing, setMissing] = useState(false);
  const wanted = useRef<Address | null>(null);

  /* The field and the form's last line stand on the keyboard, not behind it. */
  useEffect(() => {
    const view = window.visualViewport;
    if (!phone || !view) return;
    const html = document.documentElement;
    const read = () => {
      const under = Math.max(
        0,
        Math.round(window.innerHeight - view.height - view.offsetTop),
      );
      html.style.setProperty('--gm-keyboard', `${under > 80 ? under : 0}px`);
      // A keyboard of its own (a tablet's, a laptop's) covers nothing, and the field stays where it is.
      const up = under > 80;
      const came = up && !html.hasAttribute('data-gm-keys');
      html.toggleAttribute('data-gm-keys', up);
      // The form just became shorter: what is being written comes back into sight.
      const writing = document.activeElement;
      if (came && writing?.closest('.gm-form-in'))
        window.requestAnimationFrame(() =>
          writing.scrollIntoView({ block: 'center' }),
        );
    };
    read();
    view.addEventListener('resize', read);
    view.addEventListener('scroll', read);
    return () => {
      view.removeEventListener('resize', read);
      view.removeEventListener('scroll', read);
      html.style.removeProperty('--gm-keyboard');
      html.removeAttribute('data-gm-keys');
    };
  }, [phone]);

  /* ---- Reading ------------------------------------------------------------------------------- */

  /** False when a food was changed here while the list was being made ready: what was read is then older than the page. */
  const readOnce = useCallback(async () => {
    const { user, role, workspaceId } = store.get().setup;
    const gym = role !== 'platform_owner';
    store.set({ status: store.get().foods.length ? 'ready' : 'loading' });
    keptFor(user);
    const kept = await readFoods(user);
    const asked = give(have(kept), workspaceId).catch(() => null);
    // The list this device already has is shown at once, however long the answer takes; what changed replaces it.
    const old = listOf(kept);
    if (old && !store.get().foods.length)
      await store.fillInTurns(gather(old, null, gym));
    const answer = await asked;
    // Somebody else signed in from another tab: the answer is theirs, this page is not.
    const found = answer?.person === user ? answer : null;
    const news = found?.foods
      ? await foodNews(user, kept, found.foods, loadMoreFoods)
      : null;
    const foods = news?.status === 'new' ? news.foods : old;
    if (!found || !news || news.status === 'failed' || !foods) {
      // What this device kept is still worth reading, as long as it says that it may be old.
      if (store.get().foods.length) setOld(true);
      else store.set({ status: 'failed' });
      return true;
    }
    const was = store.get().open;
    const whole = gather(foods, found.desk, gym);
    if (!(await store.fillInTurns(whole, found.desk === null))) return false;
    if (was && !store.get().open && store.get().mode === 'read')
      setMissing(true);
    setFresh(true);
    setOld(false);
    return true;
  }, [give, store]);
  const reads = useRef(0);
  const read = useCallback(async () => {
    const mine = ++reads.current;
    while (!(await readOnce()) && mine === reads.current);
  }, [readOnce]);

  const settle = useCallback(
    (address: Address) => {
      const now = store.get();
      const food = address.open ? now.byId.get(address.open) : undefined;
      const first = address.beside
        ? now.byId.get(address.beside.ids[0]!)
        : food;
      const amount = first ? amountOf(first, address.amount) : null;
      store.set({
        text: address.text,
        measure: address.measure,
        filters: address.filters,
        shelf: address.shelf,
        open: food?.id ?? null,
        beside:
          address.beside && address.beside.ids.every((id) => now.byId.has(id))
            ? address.beside
            : null,
        mode: address.mode === 'new' ? 'new' : 'read',
        from: address.from && now.byId.has(address.from) ? address.from : null,
        chosen:
          first && amount ? { ...now.chosen, [first.id]: amount } : now.chosen,
      });
      setSheet(Boolean(food) || address.mode === 'new');
      return address.mode === 'edit' ? food : undefined;
    },
    [setSheet, store],
  );

  useEffect(() => {
    wanted.current = readAddress(window.location.search);
    store.set((state) => ({
      recent: readRecent(state),
      text: wanted.current!.text,
      measure: wanted.current!.measure,
      filters: wanted.current!.filters,
    }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address and what this device kept are only known in the browser
    void read();
  }, [read, store]);

  const beginEdit = useCallback(
    async (food: LibraryFood) => {
      setBusy(true);
      // Read again, never from memory: what is edited is what is there now.
      const found = await loadRecord(food.id).catch(() => null);
      setBusy(false);
      setCarry(null);
      if (!found?.canEdit) {
        toast.warning(
          t(
            'مش عارفين نفتحها للتعديل دلوقتي.',
            'It cannot be opened for editing right now.',
          ),
        );
        return;
      }
      setRecord(found);
      store.set({ mode: 'edit', open: food.id, beside: null });
      setSheet(true);
    },
    [setSheet, store, t, toast],
  );

  const ready = s.status === 'ready';
  useEffect(() => {
    if (!ready || !wanted.current) return;
    const address = wanted.current;
    const asked = [
      address.open,
      address.from,
      ...(address.beside?.ids ?? []),
    ].filter((id) => id !== null);
    const absent = asked.some((id) => !store.get().byId.has(id));
    // The list this device kept may be older than the link. Nothing else is opened in the meantime.
    if (absent && !fresh) return;
    wanted.current = null;
    const edit = settle(address);
    if (absent && address.open) {
      setMissing(true);
      setSheet(true);
    }
    if (edit) void beginEdit(edit);
  }, [ready, fresh, settle, beginEdit, store]);

  /* ---- The list ------------------------------------------------------------------------------- */

  const late = useLate(s.text, 30);
  // On a phone the form covers the list, so the list behind it stays where it was.
  const mode = phone ? 'read' : s.mode;
  const lines = useMemo(
    () => (ready ? linesOf({ ...s, mode }, late) : []),
    [s, mode, late, ready],
  );
  const foodsIn = useMemo(
    () =>
      lines.filter(
        (one): one is Extract<Line, { kind: 'food' }> => one.kind === 'food',
      ),
    [lines],
  );
  const open = s.open ? s.byId.get(s.open) : undefined;
  const current = s.beside
    ? foodsIn.some((one) => one.key === line)
      ? line
      : null
    : line &&
        foodsIn.some((one) => one.key === line && one.row.food.id === s.open)
      ? line
      : (foodsIn.find((one) => one.row.food.id === s.open)?.key ?? null);

  /* On a desk the best answer opens by itself: typing is asking, and the answer needs no press. */
  const asked = wordsOf(askOf(s));
  const lastAsked = useRef<string | null>(null);
  const closest = foodsIn[0]?.row.near === true;
  // Something close is offered, never opened: its numbers would look like the answer.
  const best = closest ? null : (foodsIn[0]?.row.food.id ?? null);
  useEffect(() => {
    // Somebody changed the page in this very moment (an address was read): the next pass knows it all.
    if (!ready || phone || wanted.current || store.get() !== s) return;
    // Words written while comparing or writing look for something else: they never change what is open afterwards.
    if (s.mode !== 'read' || s.beside) return void (lastAsked.current = asked);
    if (late !== s.text) return;
    const newWords = lastAsked.current !== null && lastAsked.current !== asked;
    lastAsked.current = asked;
    if (missing && !newWords) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- new words leave the empty address behind
    if (missing) setMissing(false);
    if (best && (!store.get().open || (newWords && asked))) {
      store.set({ open: best });
      if (side.current && newWords) side.current.scrollTop = 0;
    }
  }, [ready, fresh, missing, phone, best, asked, late, s, store]);

  /* Half a word is close to everything. Only a word that somebody finished is "not here". */
  const paused = useLate(s.text, 700) === s.text && late === s.text;
  const unknown =
    ready &&
    paused &&
    closest &&
    s.mode === 'read' &&
    !s.beside &&
    asked !== '';
  useEffect(() => {
    if (unknown && !phone) store.set({ open: null });
  }, [unknown, asked, phone, store]);

  const remembered = useCallback(
    (id: string) => {
      const now = store.get();
      if (now.recent[0] === id) return;
      const list = [id, ...now.recent.filter((one) => one !== id)].slice(0, 12);
      try {
        localStorage.setItem(recentKey(now), JSON.stringify(list));
      } catch {
        // A full or closed storage only means the short list is not kept.
      }
      // The list on screen is not reshuffled under the hand; the new order shows next time.
    },
    [store],
  );
  const openId = open?.id;
  const changed = openId ? s.chosen[openId] : undefined;
  useEffect(() => {
    if (!openId || s.mode !== 'read') return;
    const timer = window.setTimeout(
      () => remembered(openId),
      changed ? 400 : 4000,
    );
    return () => window.clearTimeout(timer);
  }, [openId, changed, s.mode, remembered]);

  /* ---- The address ----------------------------------------------------------------------------- */

  const pushNext = useRef(false);
  useEffect(() => {
    if (!ready || wanted.current) return;
    const next = writeAddress(
      phone && !sheet ? { ...s, open: null, mode: 'read' } : s,
      window.location.search,
    );
    if (next === window.location.search) return void (pushNext.current = false);
    const url = window.location.pathname + next;
    if (pushNext.current) window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
    pushNext.current = false;
  }, [s, ready, phone, sheet]);
  useEffect(() => {
    const back = () => {
      const address = readAddress(window.location.search);
      if (guardRef.current?.()) {
        // The step is taken back until the person says what happens to what they wrote.
        window.history.pushState(
          null,
          '',
          window.location.pathname +
            writeAddress(store.get(), window.location.search),
        );
        setLeaving({
          run: () => {
            guardRef.current = null;
            settle(address);
          },
        });
        return;
      }
      settle(address);
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [settle, store]);

  /** Leaves the form first when something in it would be lost. */
  const safely = useCallback(
    (run: () => void) => {
      if (guardRef.current?.()) setLeaving({ run });
      else run();
    },
    [setLeaving],
  );

  /* ---- What a press does ------------------------------------------------------------------------ */

  const beside = s.beside;
  const openLine = useCallback(
    (one: Extract<Line, { kind: 'food' }>) =>
      safely(() => {
        const now = store.get();
        const id = one.row.food.id;
        setLine(one.key);
        setMissing(false);
        if (now.beside) {
          // While comparing, a press puts a food beside the others, and another press takes it away again.
          const { by, ids } = now.beside;
          if (ids.includes(id)) {
            store.set({
              beside: { by, ids: ids.filter((other) => other !== id) },
              open: ids[0]!,
            });
            return;
          }
          if (ids.length >= MOST_BESIDE) {
            toast.warning(
              t(
                'أربعة جنب بعض كفاية. شيل واحدة الأول.',
                'Four side by side is the most. Take one away first.',
              ),
            );
            return;
          }
          store.set({ beside: { by, ids: [...ids, id] }, open: id });
        } else store.set({ open: id, mode: 'read', draftName: '', from: null });
        if (phone) pushNext.current = !sheet;
        setSheet(true);
      }),
    [setSheet, phone, sheet, safely, store, t, toast],
  );
  const closeBeside = useCallback(() => {
    store.set((now) =>
      now.beside ? { beside: null, open: now.beside.ids[0]!, text: '' } : {},
    );
  }, [store]);
  const closeForm = useCallback(
    () =>
      safely(() => {
        const fresh = store.get().mode === 'new';
        store.set({ mode: 'read', draftName: '', from: null });
        setRecord(null);
        if (phone) {
          if (fresh) setSheet(false);
        } else window.requestAnimationFrame(() => field.current?.focus());
      }),
    [setSheet, safely, store, phone],
  );
  const beginNew = useCallback(
    () =>
      safely(() => {
        const now = store.get();
        pushNext.current = true;
        // What was looked for and not found is the name of the new food.
        const nothing =
          askOf(now).query && !foodsIn.some((one) => !one.row.near);
        store.set({
          mode: 'new',
          from: null,
          beside: null,
          draftName: nothing ? askOf(now).query : '',
        });
        setSheet(true);
      }),
    [setSheet, safely, store, foodsIn],
  );

  const actions: StageActions = {
    busy,
    onForm: (id) => {
      const now = store.get();
      const from = open;
      const to = now.byId.get(id);
      if (!from || !to) return;
      // The weight stays. Only what is weighed changes.
      const basis = portionNow(now, from).basis;
      const quantity = inUnit(to, basis, { kind: 'basis', value: to.basis });
      store.set({
        open: id,
        chosen: quantity ? { ...now.chosen, [id]: quantity } : now.chosen,
      });
    },
    onEdit: () => open && void beginEdit(open),
    onSwap: () => {
      const now = store.get();
      if (!now.open || !open || !canSwap(open)) return;
      const portion = portionNow(now, open);
      const by = (['kcal', 'protein', 'carbs', 'fat'] as const).find(
        (key) => open.per100[key] > 0,
      )!;
      store.set({
        beside: { by, ids: [now.open] },
        text: '',
        shelf: 'all',
        chosen: { ...now.chosen, [now.open]: portion.quantity },
      });
      if (phone) setSheet(false);
      else field.current?.focus();
    },
    onCopy: () => {
      if (!open) return;
      const now = store.get();
      const words = weighedOf(open, now.twoWay);
      const text = message(
        open,
        portionNow(now, open),
        words ? words[locale === 'ar' ? 0 : 1] : null,
        locale,
      );
      void navigator.clipboard
        .writeText(text)
        .then(() => toast.success(t('اتنسخت', 'Copied')))
        .catch(() =>
          toast.warning(
            t('المتصفح منع النسخ', 'The browser did not allow copying'),
          ),
        );
      remembered(open.id);
    },
    onJudge: (verdict) => open && void judge(open, verdict),
    onLike: () => {
      if (!open) return;
      pushNext.current = true;
      store.set({
        mode: 'new',
        from: open.id,
        beside: null,
        draftName: nameOf(open.names, locale),
      });
      setSheet(true);
    },
    onSame: () => {
      if (!open) return;
      setFailed(false);
      setDialog({ kind: 'same', id: open.id });
    },
    onRemove: () => {
      if (!open) return;
      setFailed(false);
      setRecord(null);
      setDialog({ kind: 'remove', id: open.id });
      void recordOf(open).then(setRecord);
    },
  };

  /** After a word on one food the next one in the same queue opens by itself. */
  const nextAfter = (id: string) => {
    const at = foodsIn.findIndex((one) => one.row.food.id === id);
    return (foodsIn[at + 1] ?? foodsIn[at - 1])?.row.food.id ?? null;
  };
  const numbered = useNumbered();
  async function judge(food: LibraryFood, verdict: Verdict) {
    setBusy(true);
    const result = await numbered(['judge', food.id, verdict], (key) =>
      judgeFood({ id: food.id, verdict, key }),
    );
    setBusy(false);
    if (result.status !== 'ok') {
      toast.warning(t('ماتمتش. جرّب تاني.', 'It did not work. Try again.'));
      return;
    }
    const queue = store.get().shelf !== 'all';
    const next = queue ? nextAfter(food.id) : food.id;
    store.put(
      verdict === 'hide' ? { ...result.food, hidden: true } : result.food,
    );
    store.set({
      open:
        next && next !== food.id
          ? next
          : queue
            ? next === food.id
              ? null
              : next
            : food.id,
    });
    setDialog(null);
    const name = nameOf(food.names, locale);
    toast.success(
      verdict === 'hide'
        ? t(`${name} اتخفت`, `${name} is hidden`)
        : verdict === 'show'
          ? t(`${name} رجعت للمدربين`, `Coaches see ${name} again`)
          : t(`${name} بقت متراجعة`, `${name} is checked`),
    );
  }
  async function away(food: LibraryFood, same?: string) {
    setBusy(true);
    setFailed(false);
    const found = await recordOf(food);
    const result = found
      ? await numbered(['away', food.id, found.revision, same ?? null], (key) =>
          removeFood({
            id: food.id,
            revision: found.revision,
            ...(same ? { same } : {}),
            key,
          }),
        )
      : { status: 'unavailable' as const };
    setBusy(false);
    if (result.status !== 'ok') return setFailed(true);
    const next = same ?? nextAfter(food.id);
    store.take(food.id);
    store.set({ open: next, beside: null });
    setDialog(null);
    if (phone && !same) setSheet(false);
    toast.success(
      same
        ? t('بقوا أكلة واحدة', 'They are one food now')
        : t(
            `${nameOf(food.names, locale)} اتشالت من المكتبة`,
            `${nameOf(food.names, locale)} was removed`,
          ),
    );
  }
  const key = useRef<{ of: string; id: string } | null>(null);
  const save = async (written: Written, sure: boolean) => {
    const edit =
      s.mode === 'edit' && open && record
        ? { id: open.id, version: record.food.version }
        : null;
    // The same words saved twice, after a lost answer, are one save.
    const of = JSON.stringify([written, edit, sure]);
    if (key.current?.of !== of) key.current = { of, id: crypto.randomUUID() };
    const result = await saveFood({
      written,
      edit,
      workspaceId: s.setup.workspaceId,
      sure,
      key: key.current.id,
    });
    if (result.status === 'ok') {
      const old = edit ? store.get().byId.get(edit.id) : undefined;
      const owner = isOwner(store.get());
      const food: LibraryFood = {
        ...result.food,
        ...(old?.team ? { team: old.team } : {}),
        ...(old?.hidden ? { hidden: true as const } : {}),
        ...(!owner && (!edit || old?.mine) ? { mine: true as const } : {}),
        ...((!owner && !edit) || old?.ours ? { ours: true as const } : {}),
        ...(!edit && !owner
          ? {
              team: {
                at: new Date().toISOString(),
                mine: true,
                by: null,
                workspace: null,
              },
            }
          : {}),
      };
      guardRef.current = null;
      store.put(food);
      store.set({
        mode: 'read',
        open: food.id,
        draftName: '',
        from: null,
        text: edit ? store.get().text : '',
      });
      setLine(null);
      setRecord(null);
      setSheet(true);
      remembered(food.id);
      toast.success(
        edit
          ? t('التعديل اتحفظ', 'Changes saved')
          : t(
              `${nameOf(food.names, locale)} بقت في المكتبة`,
              `${nameOf(food.names, locale)} is in the library`,
            ),
      );
      void read();
    }
    return result;
  };

  /* ---- Keys -------------------------------------------------------------------------------------- */

  const walked = useRef<Extract<Line, { kind: 'food' }> | null>(null);
  const walk = useCallback(
    (by: number) => {
      if (!foodsIn.length) return;
      const at = foodsIn.findIndex((one) => one.key === current);
      const next =
        foodsIn[
          at < 0 ? 0 : Math.max(0, Math.min(foodsIn.length - 1, at + by))
        ]!;
      if (phone || beside) {
        // The food would cover the list, or join the others: the arrows only point at it, and Enter chooses.
        walked.current = next;
        setLine(next.key);
        if (!beside) store.set({ open: next.row.food.id });
      } else if (next.key !== current) openLine(next);
    },
    [foodsIn, current, openLine, phone, beside, store],
  );
  const escape = useCallback(() => {
    const now = store.get();
    if (now.mode !== 'read') closeForm();
    else if (now.beside) closeBeside();
    else if (now.text) store.set({ text: '' });
    else return false;
    return true;
  }, [store, closeForm, closeBeside]);
  const onFindKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      walk(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const pointed =
        walked.current?.key === current ? walked.current : undefined;
      walked.current = null;
      if (beside && !phone) {
        // The one the arrows point at, or the first with this name. Then the field is ready for the next.
        const best = asked && !closest ? foodsIn[0] : undefined;
        const chosen =
          pointed ?? best ?? foodsIn.find((one) => one.key === current);
        if (chosen) openLine(chosen);
        if (best) store.set({ text: '' });
        return;
      }
      if (phone) {
        if (pointed) openLine(pointed);
        else event.currentTarget.blur();
        return;
      }
      root.current?.querySelector<HTMLInputElement>('[data-amount]')?.focus();
    } else if (event.key === 'Escape') {
      if (escape()) event.preventDefault();
    } else if (event.key === '=' && open && s.mode === 'read') {
      event.preventDefault();
      if (!beside) actions.onSwap();
    }
  };
  const latest = useRef({ actions, escape, beginNew, walk, open });
  useEffect(() => {
    latest.current = { actions, escape, beginNew, walk, open };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.keyCode === 229 ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      const target = event.target as HTMLElement;
      if (
        document.querySelector(
          '[role="dialog"], [role="menu"], .dk-sel[data-open]',
        ) &&
        !target.closest('.gm-sheet')
      )
        return;
      const typing = target.closest(
        'input, textarea, select, [contenteditable="true"]',
      );
      const {
        actions: act,
        escape: leave,
        beginNew: fresh,
        walk: go,
        open: food,
      } = latest.current;
      const mode = store.get().mode;
      if (event.key === 'Escape' && !target.closest('[role="search"]')) {
        // Over a list the sheet closes itself, and asks first when something is being written.
        if (target.closest('.gm-sheet')) return;
        if (typing && mode === 'read') {
          event.preventDefault();
          (typing as HTMLElement).blur();
          field.current?.focus();
        } else if (leave()) event.preventDefault();
        return;
      }
      if (typing || event.shiftKey) return;
      if (!event.code.startsWith('Arrow') && !pageKeyAllowed(event)) return;
      const press: Record<string, (() => void) | undefined> = {
        Slash: () => field.current?.focus(),
        KeyN: fresh,
        KeyE:
          mode === 'read' && food && canEdit(store.get(), food)
            ? act.onEdit
            : undefined,
        KeyC: mode === 'read' && food ? act.onCopy : undefined,
        Equal:
          mode === 'read' && food && !store.get().beside
            ? act.onSwap
            : undefined,
        ArrowDown:
          mode === 'read' && !target.closest('[role="menu"]')
            ? () => go(1)
            : undefined,
        ArrowUp:
          mode === 'read' && !target.closest('[role="menu"]')
            ? () => go(-1)
            : undefined,
      };
      const run = press[event.code];
      if (!run) return;
      event.preventDefault();
      event.stopPropagation();
      run();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [store]);

  /* ---- The page ------------------------------------------------------------------------------------ */

  const together = beside
    ? beside.ids
        .map((id) => s.byId.get(id))
        .filter((food): food is LibraryFood => food !== undefined)
    : [];
  // The food the dialog was opened for, whatever happens to the page behind it.
  const inDialog = dialog ? s.byId.get(dialog.id) : undefined;
  const nothing = ready && foodsIn.length === 0;
  const allNear = foodsIn.length > 0 && foodsIn.every((one) => one.row.near);
  const near = paused && allNear;
  const stage: ReactNode =
    s.mode === 'new' ? (
      <Write
        key={`new:${s.from ?? ''}`}
        food={null}
        record={null}
        from={s.from ? s.byId.get(s.from) : undefined}
        guardRef={guardRef}
        air={!phone}
        onSave={save}
        onDone={closeForm}
        onOpenTwin={openTwin}
      />
    ) : s.mode === 'edit' && open && record ? (
      <Write
        key={`${open.id}@${record.food.version}:${carry?.time ?? 0}`}
        food={{ ...open, ...record.food }}
        record={record}
        carry={carry}
        onFresh={async (start, mine) => {
          const found = await loadRecord(open.id).catch(() => null);
          if (!found) return false;
          setCarry((old) => ({ start, mine, time: (old?.time ?? 0) + 1 }));
          setRecord(found);
          void read();
          return true;
        }}
        guardRef={guardRef}
        air={!phone}
        onSave={save}
        onDone={closeForm}
        onOpenTwin={openTwin}
      />
    ) : beside && together.length ? (
      <Together foods={together} by={beside.by} onClose={closeBeside} />
    ) : open ? (
      <Stage food={open} actions={actions} />
    ) : missing ? (
      <section className="gm-stage gm-missing" role="status">
        <p>
          {t('الأكلة دي مش في المكتبة.', 'This food is not in the library.')}
        </p>
        <p className="gm-quiet">
          {t(
            'ممكن تكون اتشالت أو اتخفت. الخطط اللي فيها مش بتتغير.',
            'It may have been removed or hidden. Plans that use it do not change.',
          )}
        </p>
      </section>
    ) : near && !phone ? (
      <section className="gm-stage gm-missing" role="status">
        <p>{t(`مفيش "${asked}" في المكتبة`, `No “${asked}” in the library`)}</p>
        <p className="gm-quiet">
          {t(
            'اختار من الأقرب، أو ضيفها بقيمها.',
            'Choose one of the closest, or add it with its own values.',
          )}
        </p>
        <Btn onClick={beginNew}>
          <Plus size={17} aria-hidden />
          {t(`ضيف "${asked}"`, `Add “${asked}”`)}
        </Btn>
      </section>
    ) : null;
  function openTwin(id: string) {
    safely(() => {
      guardRef.current = null;
      store.set({
        mode: 'read',
        open: id,
        draftName: '',
        from: null,
        text: '',
      });
      setRecord(null);
    });
  }

  return (
    <main
      ref={root}
      className="gm gm-page"
      data-shell={s.setup.role}
      data-phone={phone || undefined}
      data-mode={s.mode}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      lang={locale}
    >
      <header className="gm-head">
        <PageMark />
        <div>
          <h1>{t('مكتبة الأكل', 'Food library')}</h1>
          <Facts onPick={() => setMissing(false)} />
        </div>
        <Tip text={t('أكلة مش موجودة', 'A food that is not here')} keys="N">
          <Btn
            kind="main"
            className="gm-new"
            onClick={beginNew}
            disabled={!ready || s.mode === 'new'}
            data-tour="food-add"
          >
            <Plus size={18} strokeWidth={2.25} aria-hidden />
            <span>{t('ضيف أكلة', 'Add food')}</span>
          </Btn>
        </Tip>
      </header>

      <div className="gm-desk">
        <div className="gm-side">
          {mode === 'new' ? (
            <p className="gm-side-word" role="status">
              {/* Said when there is one, never over an empty column. */}
              {s.draftName.trim() && lines.length
                ? t(
                    'الموجود قريب من الاسم ده',
                    'Already here with a name like that',
                  )
                : null}
            </p>
          ) : (
            <>
              <Find
                field={field}
                onKey={onFindKey}
                listId={listId}
                active={current ? rowId(listId, current) : undefined}
              />
              {beside && together[0] ? (
                <InsteadOf
                  food={together[0]}
                  onClose={closeBeside}
                  // On a phone the list covers the comparison: this is the way back to it.
                  onShow={
                    phone && together.length > 1
                      ? () => setSheet(true)
                      : undefined
                  }
                />
              ) : (
                <MeasureLine />
              )}
              <Sifted />
              {old && (
                <p className="gm-old" role="status">
                  {t(
                    'دي قايمة آخر زيارة، والجديد ماتقراش.',
                    'This is the list of your last visit. The new one could not be read.',
                  )}{' '}
                  <button
                    type="button"
                    className="gm-link"
                    onClick={() => void read()}
                  >
                    {t('جرّب تاني', 'Try again')}
                  </button>
                </p>
              )}
            </>
          )}
          <div
            ref={side}
            className="gm-scroll"
            data-near={allNear || undefined}
            data-tour="food-list"
          >
            {near && mode === 'read' && (
              <p className="gm-side-word" role="status">
                {t(
                  'مفيش حاجة بالاسم ده بالظبط. دول الأقرب:',
                  'Nothing by exactly that name. The closest:',
                )}
              </p>
            )}
            {s.status === 'loading' && <Waiting />}
            {s.status === 'failed' && (
              <div className="gm-empty" role="alert">
                <p>
                  {t('المكتبة ماتقراتش.', 'The library could not be read.')}
                </p>
                <Btn onClick={() => void read()}>
                  {t('جرّب تاني', 'Try again')}
                </Btn>
              </div>
            )}
            {ready && (mode !== 'new' || s.draftName.trim()) && (
              <List
                id={listId}
                lines={lines}
                current={mode === 'new' ? null : current}
                onOpen={openLine}
                chosen={mode === 'read' ? beside?.ids : undefined}
                scrollerRef={side}
                page={phone}
              />
            )}
            {nothing && paused && mode === 'read' && <Empty onNew={beginNew} />}
          </div>
        </div>
        {!phone && (stage ?? <div className="gm-stage" aria-hidden />)}
      </div>

      {phone && (
        <Sheet
          open={sheet && stage !== null}
          label={
            s.mode === 'new'
              ? t('أكلة جديدة', 'New food')
              : open
                ? nameOf(open.names, locale)
                : ''
          }
          onClose={() => {
            if (s.mode !== 'read') return closeForm();
            setSheet(false);
          }}
          onClosed={() =>
            document.getElementById(listId)?.focus({ preventScroll: true })
          }
        >
          {stage}
        </Sheet>
      )}

      {leaving && (
        <LeaveDialog
          onStay={() => setLeaving(null)}
          onLeave={() => {
            guardRef.current = null;
            setLeaving(null);
            leaving.run();
          }}
        />
      )}
      {dialog?.kind === 'same' && inDialog && (
        <SameDialog
          food={inDialog}
          busy={busy}
          failed={failed}
          onClose={() => setDialog(null)}
          onSame={(id) => void away(inDialog, id)}
        />
      )}
      {dialog?.kind === 'remove' && inDialog && (
        <RemoveDialog
          food={inDialog}
          used={record ? record.usage.plans + record.usage.templates : null}
          busy={busy}
          failed={failed}
          onClose={() => setDialog(null)}
          onRemove={() => void away(inDialog)}
          onHide={() => void judge(inDialog, 'hide')}
        />
      )}
    </main>
  );
}

const shelfOf = (s: State) => s.shelf;
const foodsOf = (s: State) => s.foods;
const statusOf = (s: State) => s.status;
const deskFailedOf = (s: State) => s.deskFailed;
/** The numbers under the title are the way into each part of the library. */
const isCoach = (s: State) => s.setup.role === 'trainer';
function Facts({ onPick }: { onPick: () => void }) {
  const store = useStore();
  const t = useT();
  const foods = useFl(foodsOf);
  const shelf = useFl(shelfOf);
  const owner = useFl(isOwner);
  const coach = useFl(isCoach);
  const status = useFl(statusOf);
  const deskFailed = useFl(deskFailedOf);
  if (status !== 'ready') return <p className="gm-facts">&nbsp;</p>;
  const n = shelfCounts(foods);
  const facts: [Shelf, number, string, string][] = [
    ['all', n.all, 'أكلة', n.all === 1 ? 'food' : 'foods'],
    ['estimated', n.estimated, 'تقديرية', 'estimated'],
    ...(owner
      ? ([
          ['team', n.team, 'للمراجعة', 'to check'],
          ['hidden', n.hidden, 'مخفية', 'hidden'],
        ] as [Shelf, number, string, string][])
      : ([
          ['ours', n.ours, 'من الجيم ده', 'from this gym'],
          // A coach works with their own foods. The gym's owner asks what the gym has, whoever typed it.
          ...(coach && n.mine < n.ours
            ? [['mine', n.mine, 'ضفتها إنت', 'added by you']]
            : []),
        ] as [Shelf, number, string, string][])),
  ];
  return (
    <div
      className="gm-facts"
      role="group"
      aria-label={t('أجزاء المكتبة', 'Parts of the library')}
    >
      {facts
        .filter(([id, count]) => id === 'all' || count > 0 || id === shelf)
        .map(([id, count, ar, en]) => (
          <button
            key={id}
            type="button"
            className="gm-fact"
            aria-pressed={shelf === id}
            data-needs={(id === 'team' && count > 0) || undefined}
            onClick={() => {
              store.set({ shelf: id, open: null, beside: null });
              onPick();
            }}
          >
            <Num>{count}</Num> {t(ar, en)}
          </button>
        ))}
      {deskFailed && (
        <span className="gm-quiet">
          {t('جزء المراجعة ماتقراش', 'The part to check could not be read')}
        </span>
      )}
    </div>
  );
}

function InsteadOf({
  food,
  onClose,
  onShow,
}: {
  food: LibraryFood;
  onClose: () => void;
  onShow?: (() => void) | undefined;
}) {
  const t = useT();
  const locale = useLocale();
  const state = useFl(whole);
  const weighed = useWeighed(food);
  const portion = portionNow(state, food);
  return (
    <div className="gm-instead">
      <p>
        <span className="gm-quiet">{t('بدل', 'Instead of')} </span>
        <b>
          <Num>{plainNumber(portion.quantity.value)}</Num>{' '}
          {unitWord(food, portion.quantity, locale)}
          {weighed && ` ${weighed}`}
        </b>{' '}
        <bdi>{nameOf(food.names, locale)}</bdi>
      </p>
      {onShow && <Btn onClick={onShow}>{t('شوفهم', 'See them')}</Btn>}
      <Btn
        kind="icon"
        aria-label={t('ارجع للقايمة كلها', 'Back to the whole list')}
        onClick={onClose}
      >
        <X size={17} aria-hidden />
      </Btn>
    </div>
  );
}

function Empty({ onNew }: { onNew: () => void }) {
  const store = useStore();
  const t = useT();
  const s = useFl(whole);
  const filtered = countFilters(s.filters);
  const words = wordsOf(askOf(s));
  return (
    <div className="gm-empty" role="status">
      <p>
        {words
          ? t(
              `مفيش "${words}"${filtered ? ' مع الفلترة دي' : ''}.`,
              `No “${words}”${filtered ? ' with these filters' : ''}.`,
            )
          : s.beside
            ? t(
                'مفيش بديل قريب بنفس القيمة. دوّر بالاسم.',
                'Nothing close gives the same. Look for one by name.',
              )
            : filtered
              ? t('مفيش أكلة بالفلترة دي.', 'No food matches these filters.')
              : s.shelf === 'team'
                ? t(
                    'خلصت. مفيش أكلات مستنية مراجعة.',
                    'Done. No food is waiting to be checked.',
                  )
                : t('مفيش حاجة هنا.', 'Nothing here.')}
      </p>
      <div>
        {filtered > 0 && (
          <Btn onClick={() => store.set({ filters: NO_FILTERS })}>
            {t('شيل الفلترة', 'Clear the filters')}
          </Btn>
        )}
        {s.shelf !== 'all' && (
          <Btn onClick={() => store.set({ shelf: 'all', open: null })}>
            {t('المكتبة كلها', 'The whole library')}
          </Btn>
        )}
        {words && !s.beside && (
          <Btn onClick={onNew}>
            <Plus size={17} aria-hidden />
            {t(`ضيف "${words}"`, `Add “${words}”`)}
          </Btn>
        )}
      </div>
    </div>
  );
}

export const Waiting = () => (
  <ul className="gm-waiting" aria-hidden>
    {[62, 48, 70, 54, 40, 66, 52, 58].map((width, i) => (
      <li key={i}>
        <i />
        <span style={{ width: `${width}%` }} />
      </li>
    ))}
  </ul>
);

/** On a phone the food rises over the list and leaves the way it came: by the back gesture, the handle, or a pull down. */
function Sheet({
  open,
  label,
  onClose,
  onClosed,
  children,
}: {
  open: boolean;
  label: string;
  onClose: () => void;
  /** Where the reader goes on: the list, not the top of the page. */
  onClosed: () => void;
  children: ReactNode;
}) {
  const locale = useLocale();
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  const pull = useRef<{ y: number; at: number; moved: number } | null>(null);
  const veil = useRef<HTMLDivElement>(null);
  /** The sheet stands where the finger holds it, and the page behind it comes back by the same part. */
  const stand = (by: number, held: boolean) => {
    const el = panel.current;
    if (!el) return;
    const away = Math.max(0, by) / Math.max(1, el.offsetHeight);
    el.style.transition = held ? 'none' : '';
    el.style.translate = by
      ? `0 ${by > 0 ? by : -8 * Math.max(0, Math.log(1 - by) - 1)}px`
      : '';
    if (veil.current) {
      veil.current.style.transition = held ? 'none' : '';
      veil.current.style.opacity = by > 0 ? String(1 - away) : '';
    }
  };
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay ref={veil} className="gm gm-veil" data-sheet="" />
        <Dialog.Content
          ref={panel}
          className="gm gm-sheet"
          data-phone=""
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          lang={locale}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            // The keyboard does not come up before anybody asked for it.
            event.preventDefault();
            panel.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onClosed();
          }}
        >
          <Dialog.Title className="gm-sr">{label}</Dialog.Title>
          <div
            className="gm-grab"
            onPointerDown={(event) => {
              // Holding the pointer here would take the press away from the button that closes.
              if ((event.target as HTMLElement).closest('button')) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              pull.current = {
                y: event.clientY,
                at: event.timeStamp,
                moved: 0,
              };
            }}
            onPointerMove={(event) => {
              if (!pull.current || !panel.current) return;
              const by = event.clientY - pull.current.y;
              pull.current.moved = by;
              stand(by, true);
            }}
            onPointerUp={(event) => {
              const at = pull.current;
              pull.current = null;
              if (!at) return;
              const height = panel.current?.offsetHeight ?? 600;
              const speed = at.moved / Math.max(1, event.timeStamp - at.at);
              if (at.moved > height * 0.25 || (speed > 0.4 && at.moved > 24)) {
                // It leaves from where the finger let go. A form that must ask first comes back up.
                panel.current?.style.setProperty(
                  '--from',
                  `${Math.max(0, at.moved)}px`,
                );
                veil.current?.style.setProperty(
                  '--dim',
                  String(1 - Math.max(0, at.moved) / height),
                );
                onClose();
                window.setTimeout(() => {
                  if (panel.current?.dataset.state === 'open') stand(0, false);
                }, 40);
              } else stand(0, false);
            }}
            onPointerCancel={() => {
              pull.current = null;
              stand(0, false);
            }}
          >
            <Dialog.Close className="gm-x" aria-label={t('اقفل', 'Close')}>
              <X size={18} aria-hidden />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
