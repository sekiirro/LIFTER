'use client';

/*
 * The lab in one hand. Not the desktop squeezed: the day scrolls, the target stays in sight, and the writing
 * line sits where the thumb is. Everything the desktop can finish, this finishes too, publishing included.
 */
import { Roll, Scrub } from '../kit';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Calculator,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  Dumbbell,
  FileStack,
  Info,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Minus,
  MoreHorizontal,
  Plus,
  Redo2,
  Scaling,
  Star,
  Trash2,
  Undo2,
  UserRound,
  X,
  RotateCcw,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onTarget } from '../../../../../lib/nutrition-lab/balance';
import { foodKey } from '../../../../../lib/nutrition-lab/foods';
import { mealKind } from '../../../../../lib/nutrition-lab/meals';
import {
  convertUnit,
  findItem,
  insertItems,
  makeItem,
  moveItems,
  nudgeItem,
  setItemNote,
  setMealNote,
  setQuantity,
  type Id,
  type LabMeal,
  setTitle,
} from '../../../../../lib/nutrition-lab/ops';
import { looksLikeList } from '../../../../../lib/nutrition-lab/search';
import {
  showGrams,
  showKcal,
  shownKcalDifference,
  toMacros,
} from '../../../../../lib/nutrition-lab/totals';
import { offersFor, OfferRow, QuickFoods, type Offer } from '../AddLine';
import { CalculatorBody } from '../Calculator';
import { ClientPanel } from '../Client';
import { clientLine } from '../client-words';
import {
  addMeal,
  command,
  deleteFoods,
  duplicateFoods,
  suggestBalance,
  toArabic,
  wayOut,
} from '../commands';
import { Balance, DayTabs } from '../Day';
import { ComingWay, useAsking } from '../Decide';
import {
  EstimateMark,
  FoodFacts,
  MacroLine,
  mainMacro,
  MACROS,
  NoFoods,
  SplitBar,
  stateText,
  unitAlone,
  unitName,
  unitsOf,
  useFacts,
} from '../foods-ui';
import { isHeavy, playFlip, rowsStyle } from '../motion';
import { PlansPanel } from '../Plans';
import { Ring } from '../Ring';
import { mealMenu, SaveMark, useDay, useDays } from '../Sheet';
import { wordsOf } from '../keys';
import {
  isFresh,
  nameOf,
  newId,
  useIsTemplate,
  useLab,
  useLabStore,
  useT,
} from '../store';
import { Request } from '../request/Request';
import { leaveAtOnce } from '../leave';
import { TemplatePanel } from '../Template';
import { AlternativeRow, SwapPanel } from '../Swap';
import { Menu, NoteField, Segmented, Sky, skyOf, Window } from '../ui';
import { useLate } from '../../../../../lib/nutrition-lab/use-late';

type Page = 'day' | 'client' | 'calc' | 'plans' | 'tools' | 'meal' | null;

export function Phone() {
  const lab = useLabStore();
  const t = useT();
  const router = useRouter();
  const { locale, base, home, clientId, clientName, workspaceId } =
    lab.get().init;
  const template = useIsTemplate();
  const save = useLab((s) => s.save);
  const [page, setPage] = useState<Page>(null);
  useEffect(() => {
    const show = new URLSearchParams(window.location.search).get('show');
    const place = show?.split('-')[0];
    const pages: Record<string, Page> = {
      day: 'day',
      client: 'client',
      answers: 'client',
      calc: 'calc',
      equal: 'calc',
      versions: 'plans',
    };
    const timer = window.setTimeout(
      () => place && pages[place] && setPage(pages[place]),
      300,
    );
    return () => window.clearTimeout(timer);
  }, []);
  const [item, setItem] = useState<Id | null>(null);
  const [adding, setAdding] = useState(false);
  const day = useDay();
  const list = useDays();
  const doc = useLab((s) => s.doc);
  const title = useLab((s) => s.doc.title);
  const mealId = useLab((s) => s.mealId);
  const leaving = useLab((s) => s.leaving);
  const proposal = useLab((s) => s.proposal);
  const byMeal = useLab((s) => s.totals.meals);
  const most = Math.max(
    0,
    ...day.meals.map((entry) => Number(byMeal[entry.id]?.kcal ?? 0)),
  );
  const area = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const held = useRef(0);
  useLayoutEffect(() => playFlip(area.current), [doc]);

  /* The app's own bars step aside while the lab is open; the arrow brings them back. */
  useEffect(() => {
    document.documentElement.setAttribute('data-nx-phone', '');
    return () => document.documentElement.removeAttribute('data-nx-phone');
  }, []);
  useEffect(() => {
    // The browser's own Back: before the router hears of it.
    window.addEventListener('popstate', leaveAtOnce, true);
    return () => {
      window.removeEventListener('popstate', leaveAtOnce, true);
      Reflect.deleteProperty(document, 'startViewTransition');
    };
  }, []);
  /* The on-screen keyboard shrinks the visible part, not the page: keep the writing line above it. */
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const place = () => {
      const node = root.current;
      if (!node) return;
      node.style.setProperty('--nx-h', `${Math.round(view.height)}px`);
      node.style.setProperty('--nx-y', `${Math.round(view.offsetTop)}px`);
    };
    place();
    view.addEventListener('resize', place);
    view.addEventListener('scroll', place);
    return () => {
      view.removeEventListener('resize', place);
      view.removeEventListener('scroll', place);
    };
  }, []);

  const meal = day.meals.find((entry) => entry.id === mealId) ?? day.meals[0];
  /* The writing line belongs to the meal being read, so scrolling is choosing. */
  useEffect(() => {
    const node = area.current;
    if (!node || adding) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const box = node.getBoundingClientRect();
      const end = node.scrollTop + node.clientHeight >= node.scrollHeight - 4;
      const line = box.top + box.height * (end ? 0.8 : 0.34);
      let seen: string | undefined;
      for (const part of node.querySelectorAll<HTMLElement>('[data-meal]'))
        if (part.getBoundingClientRect().top <= line) seen = part.dataset.meal;
      if (seen && seen !== lab.get().mealId) lab.set({ mealId: seen });
    };
    const scroll = () => {
      if (Date.now() < held.current) return;
      if (!frame) frame = requestAnimationFrame(read);
    };
    node.addEventListener('scroll', scroll, { passive: true });
    return () => {
      node.removeEventListener('scroll', scroll);
      cancelAnimationFrame(frame);
    };
  }, [adding, lab, day.index]);
  const show = (id: Id) => {
    lab.set({ mealId: id });
    // A jump passes other meals on its way; they are not choices.
    held.current = Date.now() + 700;
    requestAnimationFrame(() =>
      area.current
        ?.querySelector(`[data-meal="${id}"]`)
        ?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
    );
  };
  const write = (id: Id) => {
    lab.set({ mealId: id });
    root.current?.querySelector<HTMLInputElement>('.nxp-line input')?.focus();
  };
  return (
    <div
      ref={root}
      className="nx nx-root nx-phone"
      data-leaving={leaving || undefined}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      lang={locale}
      data-testid="nutrition-lab"
      data-adding={adding || undefined}
    >
      {/* While foods are being added the rest waits, for the keyboard and a screen reader too. */}
      <div className="nxp-behind" inert={adding && Boolean(meal) && !proposal}>
        <header className="nxp-top">
          <button
            type="button"
            className="nx-icon"
            aria-label={
              template
                ? t('ارجع للقوالب', 'Back to the templates')
                : t(`ارجع لصفحة ${clientName}`, `Back to ${clientName}`)
            }
            onClick={() => {
              void lab.flush();
              if (template && lab.isDirty())
                return lab.set({ dialog: { kind: 'leave', href: base } });
              leaveAtOnce();
              router.push(
                template
                  ? base
                  : (home ??
                      `/clients/${clientId}?workspace=${encodeURIComponent(workspaceId)}`),
              );
            }}
          >
            <ChevronLeft size={22} className="nx-mirror" />
          </button>
          <button
            type="button"
            className="nxp-title"
            onClick={() => setPage(template ? 'client' : 'plans')}
          >
            <strong dir="auto">
              {nameOf(title, locale) ||
                (template
                  ? t('قالب جديد', 'New template')
                  : t('خطة من غير اسم', 'Untitled plan'))}
            </strong>
            <span className="nxp-whose">
              {!template && clientName && <bdi>{clientName}</bdi>}
              <SaveMark />
            </span>
          </button>
          <button
            type="button"
            className="nx-btn"
            data-kind={template && save === 'saved' ? undefined : 'primary'}
            aria-disabled={(template && save === 'saved') || undefined}
            onClick={() => command('publish').run(lab)}
          >
            {template ? t('احفظ', 'Save') : t('انشر', 'Publish')}
          </button>
        </header>

        <Strip onOpen={() => setPage('day')} />

        {list.length > 1 && (
          <div className="nxp-days">
            <DayTabs flat />
          </div>
        )}

        {day.meals.length > 2 && (
          <Chips
            meals={day.meals}
            active={meal?.id ?? null}
            onShow={show}
            onNew={() => setPage('meal')}
          />
        )}

        <div
          className="nxp-scroll"
          ref={area}
          data-nx-flip
          data-nx-scroll
          data-heavy={isHeavy(day.meals) || undefined}
        >
          <Request />
          {day.meals.map((entry, i) => (
            <PhoneMeal
              key={entry.id}
              meal={entry}
              dayIndex={day.index}
              at={i}
              last={i === day.meals.length - 1}
              most={most}
              active={entry.id === meal?.id}
              onItem={setItem}
              onWrite={write}
            />
          ))}
          <PhoneNewMeal meals={day.meals} />
        </div>
      </div>

      {proposal ? (
        <Decision />
      ) : meal ? (
        <Composer
          meal={meal}
          meals={day.meals}
          open={adding}
          onOpen={setAdding}
          onTools={() => setPage('tools')}
        />
      ) : (
        <div className="nxp-composer nxp-bare">
          <button
            type="button"
            className="nx-btn"
            onClick={() => setPage('tools')}
          >
            <LayoutGrid size={18} aria-hidden /> {t('الأدوات', 'Tools')}
          </button>
        </div>
      )}

      {page === 'tools' && (
        <Window
          sheet
          title={t('الأدوات', 'Tools')}
          onClose={() => setPage(null)}
        >
          <Tools onPage={setPage} />
        </Window>
      )}
      {page === 'meal' && (
        <Window
          sheet
          title={t('وجبة جديدة', 'New meal')}
          onClose={() => setPage(null)}
        >
          <PhoneNewMeal
            meals={day.meals}
            bare
            onDone={() => {
              setPage(null);
              const id = lab.get().mealId;
              if (id) show(id);
            }}
          />
        </Window>
      )}

      {item && (
        <ItemSheet id={item} onClose={() => setItem(null)} onItem={setItem} />
      )}
      {page === 'day' && (
        <Window
          sheet
          title={t('اليوم', 'The day')}
          onClose={() => setPage(null)}
        >
          <DaySheet
            onCalc={() => setPage('calc')}
            onBalance={() => {
              setPage(null);
              suggestBalance(lab);
            }}
          />
        </Window>
      )}
      {page === 'client' && (
        <Window
          sheet
          title={template ? t('القالب', 'Template') : clientName}
          onClose={() => setPage(null)}
        >
          {template ? (
            <>
              <NameField />
              <TemplatePanel />
            </>
          ) : (
            <ClientPanel />
          )}
        </Window>
      )}
      {page === 'calc' && (
        <Window
          sheet
          title={template ? t('المقاس', 'Size') : t('الحاسبة', 'Calculator')}
          onClose={() => setPage(null)}
        >
          <CalculatorBody />
        </Window>
      )}
      {page === 'plans' && (
        <Window
          sheet
          title={
            template
              ? t('النسخ', 'Versions')
              : t('الخطط والنسخ', 'Plans and versions')
          }
          onClose={() => setPage(null)}
        >
          <PlansPanel />
        </Window>
      )}
    </div>
  );
}

/** Always in sight: what is left. The whole strip opens the day. */
function Strip({ onOpen }: { onOpen: () => void }) {
  const lab = useLabStore();
  const t = useT();
  const day = useDay();
  const profile = useLab((s) => s.profile);
  const totals = useLab((s) => s.totals.days[s.day]);
  const rest = useLab((s) => s.rest);
  const now = (rest ? totals?.rest : null) ??
    totals?.all ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const goal = Number(day.targets?.kcal ?? 0);
  const left = goal > 0 ? shownKcalDifference(goal, now.kcal) : 0;
  const hit = goal > 0 && onTarget('kcal', now.kcal, goal);
  return (
    <button type="button" className="nxp-strip" onClick={onOpen}>
      <Ring macros={now} target={goal || null} size={46} width={6} label="" />
      <span className="nxp-left">
        <strong>
          <bdi dir="ltr">{showKcal(now.kcal)}</bdi>
        </strong>
        <small data-tone={hit ? 'good' : left < 0 ? 'over' : undefined}>
          {goal === 0
            ? lab.get().template
              ? t('سعرة في اليوم', 'kcal a day')
              : t('سعرة، من غير هدف', 'kcal, no target')
            : hit
              ? t('مظبوط على الهدف', 'On target')
              : left < 0
                ? t(`زيادة ${showKcal(-left)}`, `${showKcal(-left)} over`)
                : t(`فاضل ${showKcal(left)}`, `${showKcal(left)} left`)}
        </small>
      </span>
      <span className="nxp-macros">
        {MACROS.map((macro) => {
          const want = Number(day.targets?.[macro.key] ?? 0);
          const value = now[macro.key];
          return (
            <span key={macro.key} data-macro={macro.key}>
              <small>{t(macro.ar, macro.en)}</small>
              <bdi dir="ltr">
                {showGrams(value)}
                {want > 0 && <i>/{showGrams(want)}</i>}
              </bdi>
              <span className="nx-goal-bar" aria-hidden>
                <i
                  style={{
                    transform: `scaleX(${want > 0 ? Math.min(1, value / want) : 0})`,
                  }}
                />
              </span>
            </span>
          );
        })}
      </span>
      {!lab.get().template && (
        <span className="sr-only">{clientLine(profile, t)}</span>
      )}
    </button>
  );
}

/** Every meal one tap away, however long the day is. */
function Chips({
  meals,
  active,
  onShow,
  onNew,
}: {
  meals: LabMeal[];
  active: Id | null;
  onShow: (id: Id) => void;
  onNew: () => void;
}) {
  const t = useT();
  const locale = useLabStore().get().init.locale;
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = row.current;
    const chip = box?.querySelector<HTMLElement>('[aria-current]');
    if (!box || !chip) return;
    const [a, b] = [box.getBoundingClientRect(), chip.getBoundingClientRect()];
    box.scrollBy({
      left: b.left + b.width / 2 - (a.left + a.width / 2),
      behavior: 'smooth',
    });
  }, [active]);
  return (
    <nav className="nxp-chips" ref={row} aria-label={t('الوجبات', 'Meals')}>
      {meals.map((meal) => (
        <button
          key={meal.id}
          type="button"
          aria-current={meal.id === active || undefined}
          onClick={() => onShow(meal.id)}
        >
          <Sky name={meal.name} size={20} />
          {nameOf(meal.name, locale)}
        </button>
      ))}
      <button
        type="button"
        aria-label={t('وجبة جديدة', 'New meal')}
        onClick={onNew}
      >
        <Plus size={17} aria-hidden />
      </button>
    </nav>
  );
}

/** Everything the desktop keeps in its corners, in reach of one thumb. */
function Tools({ onPage }: { onPage: (page: Page) => void }) {
  const lab = useLabStore();
  const t = useT();
  const past = useLab((s) => s.history.past.length > 0);
  const future = useLab((s) => s.history.future.length > 0);
  const tile = (
    icon: ReactNode,
    label: string,
    run: () => void,
    disabled = false,
  ) => (
    <button type="button" disabled={disabled} onClick={run}>
      {icon}
      {label}
    </button>
  );
  const way = useLab(wayOut);
  const template = useIsTemplate();
  const tool = (id: string) => {
    const c = command(id);
    const words = wordsOf(c, template);
    return tile(<c.icon size={20} />, t(words.ar, words.en), () => {
      onPage(null);
      c.run(lab);
    });
  };
  return (
    <div className="nxp-item">
      <div className="nxp-acts">
        {template
          ? tile(<LayoutTemplate size={20} />, t('القالب', 'Template'), () =>
              onPage('client'),
            )
          : tile(<UserRound size={20} />, t('العميل', 'Client'), () =>
              onPage('client'),
            )}
        {template
          ? tile(<Scaling size={20} />, t('المقاس', 'Size'), () =>
              onPage('calc'),
            )
          : tile(<Calculator size={20} />, t('الحاسبة', 'Calculator'), () =>
              onPage('calc'),
            )}
        {tile(
          <FileStack size={20} />,
          template ? t('النسخ', 'Versions') : t('الخطط', 'Plans'),
          () => onPage('plans'),
        )}
      </div>
      <div className="nxp-acts">
        {tile(<Plus size={20} />, t('وجبة جديدة', 'New meal'), () =>
          onPage('meal'),
        )}
        {!template && tool('balance')}
        {tool('scale')}
        {tool('bring')}
        {tool('paste')}
        {tool('template')}
      </div>
      {way && (
        <button
          type="button"
          className="nx-btn nxp-wide"
          data-kind="quiet"
          onClick={() => {
            onPage(null);
            command(way).run(lab);
          }}
        >
          {way === 'discard' ? (
            <Trash2 size={17} aria-hidden />
          ) : (
            <RotateCcw size={17} aria-hidden />
          )}
          {t(
            wordsOf(command(way), template).ar,
            wordsOf(command(way), template).en,
          )}
        </button>
      )}
      <div className="nxp-pair">
        <button
          type="button"
          className="nx-btn"
          disabled={!past}
          onClick={() => lab.undo()}
        >
          <Undo2 size={18} className="nx-mirror" aria-hidden />
          {t('رجّع', 'Undo')}
        </button>
        <button
          type="button"
          className="nx-btn"
          disabled={!future}
          onClick={() => lab.redo()}
        >
          <Redo2 size={18} className="nx-mirror" aria-hidden />
          {t('عيدها', 'Redo')}
        </button>
      </div>
      <button
        type="button"
        className="nx-btn nxp-wide"
        data-kind="primary"
        onClick={() => {
          onPage(null);
          command('publish').run(lab);
        }}
      >
        {template
          ? t('احفظ القالب', 'Save the template')
          : t('راجع وانشر', 'Review and publish')}
      </button>
    </div>
  );
}

/** On a phone the name has no field of its own above the plan, so a template is named where it is described. */
function NameField() {
  const lab = useLabStore();
  const t = useT();
  const { locale } = lab.get().init;
  const title = useLab((s) => s.doc.title);
  return (
    <label className="nx-textfield nx-tplname">
      <span>{t('اسم القالب', 'Template name')}</span>
      <input
        type="text"
        dir="auto"
        key={nameOf(title, locale)}
        maxLength={120}
        defaultValue={nameOf(title, locale)}
        onBlur={(event) => {
          const name = event.currentTarget.value.trim();
          if (name !== nameOf(lab.get().doc.title, locale))
            lab.edit((doc) => setTitle(doc, name), {
              label: 'title',
              still: true,
            });
        }}
      />
    </label>
  );
}

function PhoneMeal({
  meal,
  dayIndex,
  at,
  last,
  most,
  active,
  onItem,
  onWrite,
}: {
  meal: LabMeal;
  dayIndex: number;
  at: number;
  last: boolean;
  /** The heaviest meal of the day: every split is drawn to its scale. */
  most: number;
  active: boolean;
  onItem: (id: Id) => void;
  onWrite: (id: Id) => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const set = useLab((s) => s.totals.meals[meal.id]);
  const items = useLab((s) => s.totals.items);
  const byId = useLab((s) => s.index.byId);
  const byKey = useLab((s) => s.index.byKey);
  const disliked = useLab((s) => s.context.disliked);
  const proposal = useLab((s) => s.proposal);
  const fresh = useLab((s) => isFresh(s.proposal, meal.id));
  const noteOpen = useLab((s) => s.noteOpen === meal.id);
  const name = nameOf(meal.name, locale);
  const macros = toMacros(set);
  return (
    <section
      className="nxp-meal"
      data-meal={meal.id}
      data-flip={`meal:${meal.id}`}
      data-sky={skyOf(meal.name)}
      data-active={active || undefined}
      data-fresh={fresh || undefined}
      aria-label={name}
    >
      <header>
        <button
          type="button"
          className="nxp-meal-head"
          aria-pressed={active}
          onClick={() => lab.set({ mealId: meal.id })}
        >
          <Sky name={meal.name} size={30} />
          <span>
            <strong dir="auto">{name}</strong>
            {meal.trainingOnly && (
              <small>
                <Dumbbell size={12} aria-hidden />{' '}
                {t('أيام التمرين بس', 'Training days only')}
              </small>
            )}
            {meal.items.length > 0 && <SplitBar macros={macros} most={most} />}
          </span>
          <span className="nx-meal-kcal">
            <Roll>{showKcal(macros.kcal)}</Roll>
          </span>
        </button>
        <button
          type="button"
          className="nx-icon nxp-plus"
          aria-label={t(`زوّد أكلة ${toArabic(name)}`, `Add food to ${name}`)}
          onClick={() => onWrite(meal.id)}
        >
          <Plus size={20} />
        </button>
        <Menu
          label={t(`خيارات ${name}`, `Options for ${name}`)}
          trigger={
            <button
              type="button"
              className="nx-icon"
              aria-label={t(`خيارات ${name}`, `Options for ${name}`)}
            >
              <MoreHorizontal size={19} />
            </button>
          }
          items={() => mealMenu(lab, meal, dayIndex, at, last)}
        />
      </header>
      {(meal.note || noteOpen) && (
        <div className="nxp-note">
          <NoteField
            autoFocus={noteOpen}
            label={t(`ملاحظة على ${name}`, `Note on ${name}`)}
            placeholder={t(
              'ملاحظة للعميل على الوجبة',
              'A note for the client on this meal',
            )}
            value={meal.note ?? ''}
            onValue={(value) =>
              lab.edit((doc) => setMealNote(doc, meal.id, value), {
                label: 'note',
                key: `note:${meal.id}`,
                still: true,
              })
            }
            onDone={() => noteOpen && lab.set({ noteOpen: null })}
          />
        </div>
      )}
      <ul style={rowsStyle(meal.items.length)}>
        {meal.items.map((item) => {
          const food = byKey.get(foodKey(item.foodId, item.foodVersion));
          const change = proposal?.changes.find(
            (entry) => entry.id === item.id,
          );
          const own = items[item.id];
          const main = MACROS.find(
            (macro) => own && macro.key === mainMacro(toMacros(own)),
          );
          return (
            <li key={item.id} data-flip={item.id}>
              <button
                type="button"
                data-row={item.id}
                data-changed={change ? '' : undefined}
                onClick={() => !proposal && onItem(item.id)}
              >
                <span className="nxp-amount">
                  <bdi dir="ltr">{item.quantity.value}</bdi>
                  <small>{unitName(food, item.quantity, locale)}</small>
                </span>
                <span className="nxp-name">
                  <span dir="auto">
                    {food
                      ? nameOf(food.names, locale)
                      : t('أكلة مش متاحة', 'Unavailable food')}
                    <EstimateMark food={byId.get(item.foodId)} />
                  </span>
                  <small>
                    {change ? (
                      t(`كانت ${change.from}`, `was ${change.from}`)
                    ) : (
                      <>
                        {disliked?.has(item.foodId) && (
                          <em>{t('مش مفضّلة', 'Disliked')}</em>
                        )}
                        {item.note && <bdi>{item.note}</bdi>}
                        {item.alternatives.length > 0 && (
                          <span>
                            {t(
                              item.alternatives.length === 1
                                ? 'ليها بديل'
                                : `ليها ${item.alternatives.length === 2 ? 'بديلين' : `${item.alternatives.length} بدايل`}`,
                              `${item.alternatives.length} alt.`,
                            )}
                          </span>
                        )}
                      </>
                    )}
                  </small>
                </span>
                <span className="nxp-kcal">
                  <bdi dir="ltr">{own ? showKcal(own.kcal) : '–'}</bdi>
                  {own && main && (
                    <small data-macro={main.key}>
                      <bdi dir="ltr">{showGrams(own[main.key])}</bdi>{' '}
                      {t(main.shortAr, main.shortEn)}
                    </small>
                  )}
                </span>
              </button>
            </li>
          );
        })}
        {!meal.items.length && (
          <li className="nxp-empty">
            {active
              ? t('اكتب أول أكلة تحت', 'Write the first food below')
              : t('لسه فاضية', 'Still empty')}
          </li>
        )}
      </ul>
      {!meal.items.length && <QuickFoods mealId={meal.id} />}
    </section>
  );
}

const KINDS: [string, string][] = [
  ['فطار', 'Breakfast'],
  ['سناك', 'Snack'],
  ['غدا', 'Lunch'],
  ['قبل التمرين', 'Pre-workout'],
  ['بعد التمرين', 'Post-workout'],
  ['عشا', 'Dinner'],
];

function PhoneNewMeal({
  meals,
  bare,
  onDone,
}: {
  meals: LabMeal[];
  bare?: boolean;
  onDone?: () => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const recent = useLab((s) => Boolean(s.memory?.meals.length));
  const free = KINDS.filter(
    ([ar, en]) =>
      !meals.some((meal) => mealKind(meal.name) === mealKind({ ar, en })),
  );
  return (
    <div className="nxp-new" data-first={!meals.length || undefined}>
      {!bare && (
        <h3>
          {meals.length
            ? t('زوّد وجبة', 'Add a meal')
            : t('ابدأ اليوم بأول وجبة', 'Start the day with a meal')}
        </h3>
      )}
      <div>
        {(free.length
          ? free
          : ([[`وجبة ${meals.length + 1}`, `Meal ${meals.length + 1}`]] as [
              string,
              string,
            ][])
        ).map(([ar, en]) => (
          <button
            key={en}
            type="button"
            onClick={() => {
              addMeal(lab, t(ar, en));
              onDone?.();
            }}
          >
            <Sky name={{ ar, en }} size={meals.length ? 26 : 38} />
            {t(ar, en)}
          </button>
        ))}
        {meals.length > 0 &&
          (recent ? ['bring', 'borrow'] : ['bring']).map((id) => {
            const c = command(id);
            return (
              <button
                key={id}
                type="button"
                className="nxp-new-from"
                onClick={() => {
                  onDone?.();
                  c.run(lab);
                }}
              >
                <c.icon size={18} aria-hidden />
                {t(
                  wordsOf(c, !!lab.get().template).ar,
                  wordsOf(c, !!lab.get().template).en,
                )}
              </button>
            );
          })}
      </div>
    </div>
  );
}

/** The writing line at the thumb. Results grow upwards and stay open, so five foods are five taps. */
function Composer({
  meal,
  meals,
  open,
  onOpen,
  onTools,
}: {
  meal: LabMeal;
  meals: LabMeal[];
  open: boolean;
  onOpen: (open: boolean) => void;
  onTools: () => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const search = useLab((s) => s.search);
  const context = useLab((s) => s.context);
  const index = useLab((s) => s.index);
  const catalogue = useLab((s) => s.catalogue);
  const past = useLab((s) => s.history.past.length > 0);
  const [text, setText] = useState('');
  const [added, setAdded] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const slow = useLate(text);
  const { offers, numbers } = useMemo(
    () =>
      open
        ? offersFor(slow, { search, context, index }, 14)
        : { offers: [], numbers: null },
    [open, slow, search, context, index],
  );
  const name = nameOf(meal.name, locale);
  const choose = (offer: Offer | undefined) => {
    if (!offer?.quantity) return;
    const item = makeItem(offer.food, offer.quantity, newId);
    if (
      !lab.edit((doc) => insertItems(doc, meal.id, [item]), {
        label: 'add',
        mealId: meal.id,
      })
    )
      return;
    setAdded(
      `${offer.quantity.value} ${unitName(offer.food, offer.quantity, locale)} ${nameOf(offer.food.names, locale)}`,
    );
    setText('');
    if (offer.unknownUnit)
      lab.notify(
        t(
          'الوحدة دي مالهاش وزن متسجل. راجع الكمية.',
          'That unit has no recorded weight. Check the amount.',
        ),
      );
    field.current?.focus();
  };
  const close = () => {
    onOpen(false);
    setText('');
    setAdded(null);
    field.current?.blur();
  };
  return (
    <>
      {open && <div className="nxp-shade" onPointerDown={close} aria-hidden />}
      <div className="nxp-composer" data-open={open || undefined}>
        {open && (
          <>
            <div className="nxp-results">
              {offers[0]?.near && (
                <p className="nx-quiet">
                  {t(
                    'مفيش أكلة بالاسم ده بالظبط. دي الأقرب.',
                    'No exact match. These are the closest.',
                  )}
                </p>
              )}
              <ul role="listbox" aria-label={t('نتايج البحث', 'Results')}>
                {offers.map((offer, i) => (
                  <OfferRow
                    key={offer.food.id}
                    id={`nxp-${i}`}
                    offer={offer}
                    active={i === 0 && !offer.near && text.trim() !== ''}
                    onChoose={() => choose(offer)}
                  />
                ))}
              </ul>
              {!offers.length && (
                <p className="nx-quiet">
                  {catalogue === 'loading' ? (
                    t('بنجهز مكتبة الأكل…', 'Getting the food library ready…')
                  ) : catalogue === 'failed' ? (
                    <NoFoods />
                  ) : (
                    t('مفيش أكلة بالاسم ده.', 'No food by that name.')
                  )}
                </p>
              )}
            </div>
            {added && (
              <p className="nxp-added" key={added} role="status">
                <Check size={16} aria-hidden />
                <span>
                  {t('اتضاف', 'Added')} <bdi>{added}</bdi>
                </span>
                <button
                  type="button"
                  className="nx-link"
                  onClick={() => {
                    lab.undo();
                    setAdded(null);
                    field.current?.focus();
                  }}
                >
                  {t('رجّع', 'Undo')}
                </button>
              </p>
            )}
            <div className="nxp-where">
              <span>
                {numbers
                  ? t('أكلات بتدي الرقم ده لـ', 'Foods that give this, for')
                  : t('هتتضاف لـ', 'Adding to')}
              </span>
              <Menu
                align="start"
                label={t('الوجبة', 'Meal')}
                trigger={
                  <button type="button" className="nx-link">
                    {name} <ChevronDown size={13} aria-hidden />
                  </button>
                }
                items={meals.map((entry) => ({
                  id: entry.id,
                  label: nameOf(entry.name, locale),
                  checked: entry.id === meal.id,
                  run: () => {
                    lab.set({ mealId: entry.id });
                    field.current?.focus();
                  },
                }))}
              />
              <button type="button" className="nx-btn" onClick={close}>
                {t('تمام', 'Done')}
              </button>
            </div>
          </>
        )}
        <div className="nxp-foot">
          <label className="nxp-line">
            <Plus size={20} aria-hidden />
            <input
              ref={field}
              type="text"
              dir={/\p{L}/u.test(text) ? 'auto' : undefined}
              value={text}
              placeholder={
                open
                  ? t('150 فراخ، أو 40 بروتين', '150 chicken, or 40 protein')
                  : t(`زوّد أكلة ${toArabic(name)}`, `Add food to ${name}`)
              }
              aria-label={t(
                `زوّد أكلة ${toArabic(name)}`,
                `Add food to ${name}`,
              )}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              onFocus={() => onOpen(true)}
              onChange={(event) => setText(event.currentTarget.value)}
              onPaste={(event) => {
                const value = event.clipboardData.getData('text');
                if (!looksLikeList(value)) return;
                event.preventDefault();
                close();
                lab.set({
                  dialog: { kind: 'paste', text: value, mealId: meal.id },
                });
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  // Answer what is written, also while the list is still catching up with it.
                  const [first] =
                    slow === text
                      ? offers
                      : offersFor(text, { search, context, index }, 14).offers;
                  if (text.trim() && !first?.near) choose(first);
                  else close();
                }
                if (event.key === 'Escape') close();
              }}
            />
            {text && (
              <button
                type="button"
                className="nx-icon"
                aria-label={t('امسح', 'Clear')}
                onClick={() => setText('')}
              >
                <X size={16} />
              </button>
            )}
          </label>
          {!open && past && (
            <button
              type="button"
              className="nx-icon"
              aria-label={t('رجّع', 'Undo')}
              onClick={() => lab.undo()}
            >
              <Undo2 size={20} className="nx-mirror" />
            </button>
          )}
          {!open && (
            <button
              type="button"
              className="nx-icon nxp-tools"
              aria-label={t('الأدوات', 'Tools')}
              onClick={onTools}
            >
              <LayoutGrid size={20} />
            </button>
          )}
        </div>
      </div>
    </>
  );
}

function Decision() {
  const lab = useLabStore();
  const t = useT();
  const name = useAsking();
  const proposal = useLab((s) => s.proposal);
  if (!proposal) return null;
  return (
    <div className="nxp-decision" role="group" aria-label={name}>
      {proposal.coming?.way && <ComingWay />}
      <div>
        <button
          type="button"
          className="nx-btn"
          onClick={() => lab.propose(null)}
        >
          {t('سيبها زي ما كانت', 'Keep as it was')}
        </button>
        <button
          type="button"
          className="nx-btn"
          data-kind="primary"
          onClick={() => lab.acceptProposal()}
        >
          {t('طبّق', 'Apply')}
        </button>
      </div>
    </div>
  );
}

function DaySheet({
  onCalc,
  onBalance,
}: {
  onCalc: () => void;
  onBalance: () => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const day = useDay();
  const rest = useLab((s) => s.rest);
  const hasRest = useLab((s) => Boolean(s.totals.days[s.day]?.rest));
  return (
    <div className="nxp-day">
      <DayTabs flat />
      <Balance onCalc={onCalc} />
      {hasRest && (
        <Segmented
          label={t('نوع اليوم', 'Kind of day')}
          value={rest ? 'rest' : 'training'}
          onChange={(value) => lab.set({ rest: value === 'rest' })}
          options={[
            { value: 'training', label: t('يوم تمرين', 'Training day') },
            { value: 'rest', label: t('يوم راحة', 'Rest day') },
          ]}
        />
      )}
      {day.targets && (
        <button type="button" className="nx-btn" onClick={onBalance}>
          {t('اظبط الكميات على الهدف', 'Balance to target')}
        </button>
      )}
      {day.targets && (
        <button
          type="button"
          className="nx-btn"
          data-kind="quiet"
          onClick={onCalc}
        >
          {t('افتح الحاسبة', 'Open the calculator')}
        </button>
      )}
    </div>
  );
}

/** One food, large enough for a thumb. Changes show in the plan behind it at once. */
function ItemSheet({
  id,
  onClose,
  onItem,
}: {
  id: Id;
  onClose: () => void;
  onItem: (id: Id) => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const doc = useLab((s) => s.doc);
  const byKey = useLab((s) => s.index.byKey);
  const set = useLab((s) => s.totals.items[id]);
  const favourite = useLab((s) => {
    const food = findItem(s.doc, id)?.item.foodId;
    return food ? s.settings.favourites.includes(food) : false;
  });
  const [mode, setMode] = useState<'replace' | 'add' | null>(null);
  const day = useDay();
  const found = useMemo(() => findItem(doc, id), [doc, id]);
  const facts = useFacts(found?.item.foodId);
  useEffect(() => {
    if (!found) onClose();
  }, [found, onClose]);
  if (!found) return null;
  const { item, meal, index } = found;
  const food = byKey.get(foodKey(item.foodId, item.foodVersion));
  const name = food
    ? nameOf(food.names, locale)
    : t('أكلة مش متاحة', 'Unavailable food');
  const step =
    item.quantity.unit.kind === 'serving' ? 0.5 : (food?.practical?.step ?? 5);
  const value = Number(item.quantity.value);
  const write = (next: number) =>
    lab.edit(
      (current) =>
        setQuantity(current, id, {
          ...item.quantity,
          value: String(Number(next.toFixed(3))),
        }),
      { label: 'amount', key: `qty:${id}`, still: true },
    );
  const macros = toMacros(set);
  const units = food ? unitsOf(food, item.quantity) : [];
  const act = (
    icon: ReactNode,
    label: string,
    run: () => void,
    danger = false,
  ) => (
    <button type="button" data-danger={danger || undefined} onClick={run}>
      {icon}
      {label}
    </button>
  );
  if (mode)
    return (
      <Window
        key="swap"
        sheet
        title={
          mode === 'add'
            ? t(`بدايل ${name}`, `Alternatives to ${name}`)
            : t(`بدّل ${name}`, `Swap ${name}`)
        }
        onClose={() => {
          setMode(null);
        }}
      >
        <SwapPanel
          itemId={id}
          mode={mode}
          onDone={() => {
            setMode(null);
          }}
        />
      </Window>
    );
  return (
    <Window
      key="food"
      sheet
      title={name}
      description={[nameOf(meal.name, locale), food && stateText(food, t)]
        .filter(Boolean)
        .join(t('، ', ', '))}
      onClose={onClose}
    >
      <div className="nxp-item">
        <div className="nxp-stepper">
          <button
            type="button"
            aria-label={t('قلل', 'Less')}
            disabled={value <= step}
            onClick={() =>
              write(
                Math.max(step, Math.ceil(value / step - 1e-9) * step - step),
              )
            }
          >
            <Minus size={22} />
          </button>
          <span>
            <Scrub
              size="hero"
              label={t(`كمية ${name}`, `Amount of ${name}`)}
              value={Number(item.quantity.value)}
              unit={unitName(food, item.quantity, locale)}
              step={Math.min(step, 10)}
              fine={1}
              digits={2}
              min={item.quantity.unit.kind === 'serving' ? 0.25 : 1}
              max={9999}
              pace={item.quantity.unit.kind === 'serving' ? 16 : 6}
              onValue={(next) => next !== null && write(next)}
              onNext={onClose}
            />
          </span>
          <button
            type="button"
            aria-label={t('زوّد', 'More')}
            onClick={() => write(Math.floor(value / step + 1e-9) * step + step)}
          >
            <Plus size={22} />
          </button>
        </div>
        {units.length > 1 && food && (
          <div
            className="nxp-units"
            role="radiogroup"
            aria-label={t('الوحدة', 'Unit')}
          >
            {units.map((unit) => {
              const same =
                unit.kind === item.quantity.unit.kind &&
                (unit.kind === 'basis' ||
                  (item.quantity.unit.kind === 'serving' &&
                    unit.unitKey === item.quantity.unit.unitKey));
              return (
                <button
                  key={unit.kind === 'basis' ? 'basis' : unit.unitKey}
                  type="button"
                  role="radio"
                  aria-checked={same}
                  onClick={() =>
                    !same &&
                    lab.edit(
                      (current) =>
                        setQuantity(
                          current,
                          id,
                          convertUnit(food, item.quantity, unit),
                        ),
                      { label: 'unit', still: true },
                    )
                  }
                >
                  {unitAlone(food, unit, locale)}
                </button>
              );
            })}
          </div>
        )}
        <p className="nxp-values">
          <span>
            <strong>
              <bdi dir="ltr">{showKcal(macros.kcal)}</bdi>
            </strong>{' '}
            {t('سعرة', 'kcal')}
          </span>
          <MacroLine macros={macros} t={t} />
        </p>
        {facts?.trust === 'estimated' && facts.note && (
          <p className="nx-quiet nxp-est">
            <Info size={16} strokeWidth={1.75} aria-hidden />
            <span>{nameOf(facts.note, locale)}</span>
          </p>
        )}
        <NoteField
          label={t(`ملاحظة على ${name}`, `Note on ${name}`)}
          placeholder={t(
            'ملاحظة للعميل على الأكلة',
            'A note for the client on this food',
          )}
          value={item.note ?? ''}
          onValue={(next) =>
            lab.edit((current) => setItemNote(current, id, next), {
              label: 'note',
              key: `note:${id}`,
              still: true,
            })
          }
        />
        {item.alternatives.length > 0 && (
          <ul className="nx-alts">
            {item.alternatives.map((alt) => (
              <AlternativeRow key={alt.id} item={item} alt={alt} />
            ))}
          </ul>
        )}
        <div className="nxp-acts">
          {act(<ArrowRightLeft size={20} />, t('بدّلها', 'Swap'), () =>
            setMode('replace'),
          )}
          {act(<Layers size={20} />, t('ضيف بديل', 'Alternative'), () =>
            setMode('add'),
          )}
          {act(<Copy size={20} />, t('كررها', 'Duplicate'), () => {
            duplicateFoods(lab, [id]);
            const copy = lab.get().cursor;
            if (copy) onItem(copy);
          })}
          {act(<ArrowUp size={20} />, t('لفوق', 'Up'), () =>
            lab.edit((current) => nudgeItem(current, id, -1), {
              label: 'move',
              key: `nudge:${id}`,
            }),
          )}
          {act(<ArrowDown size={20} />, t('لتحت', 'Down'), () =>
            lab.edit((current) => nudgeItem(current, id, 1), {
              label: 'move',
              key: `nudge:${id}`,
            }),
          )}
          {act(
            <Star size={20} fill={favourite ? 'currentColor' : 'none'} />,
            favourite ? t('في المفضلة', 'Favourite') : t('مفضلة', 'Favourite'),
            () => {
              lab.set({ cursor: id });
              command('favourite').run(lab);
            },
          )}
        </div>
        {facts?.origin && (
          <details className="nxp-about">
            <summary>
              {t('عن الأكلة', 'About this food')}{' '}
              <ChevronDown size={14} aria-hidden />
            </summary>
            <FoodFacts food={facts} />
          </details>
        )}
        {day.meals.length > 1 && (
          <div className="nxp-move">
            <span>{t('انقلها لـ', 'Move to')}</span>
            {day.meals
              .filter((entry) => entry.id !== meal.id)
              .map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    lab.edit(
                      (current) => moveItems(current, new Set([id]), entry.id),
                      {
                        label: 'move',
                        say: t(
                          `اتنقلت ${toArabic(nameOf(entry.name, locale))}.`,
                          `Moved to ${nameOf(entry.name, locale)}.`,
                        ),
                      },
                    );
                    onClose();
                  }}
                >
                  <Sky name={entry.name} size={22} />
                  {nameOf(entry.name, locale)}
                </button>
              ))}
          </div>
        )}
        <button
          type="button"
          className="nx-btn nxp-remove"
          onClick={() => {
            onClose();
            deleteFoods(lab, [id]);
          }}
        >
          <Trash2 size={17} aria-hidden /> {t('شيل الأكلة', 'Remove food')}
        </button>
        <span className="sr-only">
          {t(`رقم ${index + 1} في الوجبة`, `Number ${index + 1} in the meal`)}
        </span>
      </div>
    </Window>
  );
}
