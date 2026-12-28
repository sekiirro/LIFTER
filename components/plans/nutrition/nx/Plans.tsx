'use client';

/*
 * The client's plans, the versions already delivered, and the ways to start a new one. What is looked at, a version or
 * a template, takes the place of the list; with room for both it opens beside it.
 */
import {
  ChevronDown,
  ChevronRight,
  Copy,
  MoreHorizontal,
  Plus,
  Printer,
  LayoutTemplate,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { blankNutritionDocument } from '../../../../lib/plans/nutrition/blank';
import { foodsFromEntries } from '../../../../lib/nutrition-lab/foods';
import type { Doc } from '../../../../lib/nutrition-lab/ops';
import { showKcal } from '../../../../lib/nutrition-lab/totals';
import { compareDocs, type Change } from '../../../../lib/nutrition-lab/review';
import { createPlan } from './actions';
import { rememberCards, RoomContext, usePlay } from './cards';
import { Changes } from './Changes';
import { ago } from './client-words';
import { command, count, countMeals, wayOut } from './commands';
import { dayKey, openDay } from './Day';
import { macroShares, MACROS } from './foods-ui';
import { Inside, insideOf } from './Inside';
import { Fold } from './kit';
import { LookPage } from './Look';
import { beside, swap } from './move';
import { Scroll } from './Scroll';
import { useDays } from './Sheet';
import { wordsOf } from './keys';
import {
  nameOf,
  newId,
  useIsTemplate,
  useLab,
  useLabStore,
  useT,
  type Lab,
} from './store';
import { readyPicker } from './load';
import { IconButton, Menu, type MenuItem } from './ui';

type Look = { id: string };

export function PlansPanel() {
  const calm = useReducedMotion();
  const locale = useLabStore().get().init.locale;
  const [picked, setLook] = useState<Look | null>(null);
  /* With room for it, what the client has now is open beside the list, until it is closed. */
  const [closed, setClosed] = useState(false);
  const live = useLab((s) => s.revisions[0]?.id ?? '');
  const room = useContext(RoomContext);
  const look: Look | null =
    picked ?? (room > 0 && live && !closed ? { id: live } : null);
  const box = usePlay<HTMLDivElement>(look !== null);
  const node = useRef<HTMLElement | null>(null);
  const show = (next: Look | null) => {
    if ((next === null) !== (look === null)) {
      const from = document.activeElement as HTMLElement | null;
      rememberCards(from?.closest('.nx-stage'));
      if (next) node.current = from;
      else
        requestAnimationFrame(() =>
          node.current?.focus({ preventScroll: true }),
        );
    }
    setLook(next);
    setClosed(next === null);
  };
  const way = calm ? 0 : locale === 'ar' ? -28 : 28;
  return (
    <div
      ref={box}
      className="nx-plans"
      data-room={room}
      data-looking={look ? '' : undefined}
    >
      <Scroll
        className="nx-plans-home"
        inert={(look !== null && room === 0) || undefined}
      >
        <Versions room={room} looking={look?.id ?? null} onLook={show} />
      </Scroll>
      <AnimatePresence initial={false}>
        {look && (
          <motion.div
            key="look"
            className="nx-look-in"
            initial={{ opacity: 0, x: way }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: way * 0.6, transition: { duration: 0.16 } }}
            transition={room > 0 ? beside : swap}
          >
            <VersionLook
              key={look.id}
              id={look.id}
              onBack={() => show(null)}
              onGone={() => show(null)}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---- One version ------------------------------------------------------------------------------------ */

/** A published version never changes, so it is read once. */
const read = new Map<string, Doc>();
async function readVersion(lab: Lab, id: string): Promise<Doc | null> {
  /* A template's versions are only numbers, so they are kept under its own name. */
  const key = `${lab.get().planId}:${id}`;
  const known = read.get(key);
  if (known) return known;
  const found = await lab.readRevision(id).catch(() => null);
  if (!found) return null;
  lab.learn(foodsFromEntries(found.entries));
  read.set(key, found.doc);
  return found.doc;
}

const optionsOf = (
  lab: Lab,
  id: string,
  t: (ar: string, en: string) => string,
): MenuItem[] => [
  {
    id: 'open',
    icon: <Copy size={16} />,
    label: lab.get().template
      ? t('خد منها للقالب', 'Take from it')
      : t('خد منها للخطة', 'Take from it'),
    run: () =>
      lab.set({
        dialog: { kind: 'borrow', source: { type: 'revision', id } },
      }),
  },
  /* Only a version a client has is printed. */
  ...(lab.get().template
    ? []
    : [
        {
          id: 'print',
          icon: <Printer size={16} />,
          label: t('اطبعها أو PDF', 'Print or PDF'),
          run: () => {
            const { planId, init } = lab.get();
            window.open(
              `/nutrition/print?plan=${planId}&revision=${id}&locale=${init.locale}`,
              '_blank',
              'noopener',
            );
          },
        },
      ]),
];

/** What the client saw change when a version arrived. null is the first one; undefined is still being read. */
function useChanges(id: string, before: string | null, ask: boolean) {
  const lab = useLabStore();
  const [docs, setDocs] = useState<{
    id: string;
    now: Doc | null;
    was: Doc | null;
  } | null>(null);
  useEffect(() => {
    if (!ask || docs?.id === id) return;
    let live = true;
    void Promise.all([
      readVersion(lab, id),
      before ? readVersion(lab, before) : Promise.resolve(null),
    ]).then(([now, was]) => live && setDocs({ id, now, was }));
    return () => {
      live = false;
    };
  }, [ask, id, before, lab, docs]);
  const here = docs?.id === id ? docs : null;
  const changes = useMemo<Change[] | null>(
    () => (here?.now && here.was ? compareDocs(here.was, here.now) : null),
    [here],
  );
  return {
    doc: here?.now ?? null,
    changes,
    reading: here === null,
    failed: Boolean(here && (!here.now || (before && !here.was))),
  };
}

function ChangesOf({
  before,
  state,
}: {
  before: string | null;
  state: ReturnType<typeof useChanges>;
}) {
  const t = useT();
  const template = useIsTemplate();
  return !before ? (
    <p className="nx-quiet">
      {template
        ? t('أول نسخة من القالب.', 'The first version of the template.')
        : t('أول نسخة وصلت للعميل.', 'The first version the client got.')}
    </p>
  ) : state.reading ? (
    <div className="nx-wait" data-lines="" aria-busy="true">
      <i /> <i />
    </div>
  ) : state.failed || !state.changes ? (
    <p className="nx-quiet">
      {t('معرفناش نقارن. جرّب تاني.', 'Could not compare. Try again.')}
    </p>
  ) : !state.changes.length ? (
    <p className="nx-quiet">
      {t('مفيش تغيير في الأكل.', 'No change in the food.')}
    </p>
  ) : (
    <Changes changes={state.changes} />
  );
}

function VersionLook({
  id,
  onBack,
  onGone,
}: {
  id: string;
  onBack: () => void;
  onGone: () => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const { locale } = lab.get().init;
  const revisions = useLab((s) => s.revisions);
  const index = useLab((s) => s.index);
  const at = revisions.findIndex((entry) => entry.id === id);
  const revision = revisions[at];
  const before = revisions[at + 1]?.id ?? null;
  const state = useChanges(id, before, true);
  const template = useIsTemplate();
  useEffect(() => {
    if (!revision) onGone();
  });
  const list = useMemo(
    () => (state.doc ? insideOf(state.doc, index) : null),
    [state.doc, index],
  );
  if (!revision) return null;
  return (
    <LookPage
      title={t(`نسخة ${revision.number}`, `Version ${revision.number}`)}
      says={
        at === 0 && template
          ? t(
              `المحفوظة دلوقتي، ${ago(revision.at, t, locale)}`,
              `The saved one, ${ago(revision.at, t, locale)}`,
            )
          : at === 0
            ? t(
                `عند العميل، ${ago(revision.at, t, locale)}`,
                `With the client, ${ago(revision.at, t, locale)}`,
              )
            : ago(revision.at, t, locale)
      }
      back={t('ارجع للنسخ', 'Back to the versions')}
      onBack={onBack}
      actions={
        template ? undefined : (
          <Menu
            label={t('خيارات النسخة', 'Version options')}
            items={optionsOf(lab, id, t).slice(1)}
            trigger={
              <button
                type="button"
                className="nx-icon"
                aria-label={t('خيارات النسخة', 'Version options')}
              >
                <MoreHorizontal size={17} />
              </button>
            }
          />
        )
      }
      footer={
        <button
          type="button"
          className="nx-btn"
          data-kind="primary"
          onClick={() =>
            lab.set({
              dialog: { kind: 'borrow', source: { type: 'revision', id } },
            })
          }
        >
          {template
            ? t('خد منها للقالب', 'Take from it')
            : t('خد منها للخطة', 'Take from it')}
        </button>
      }
    >
      {state.failed && !state.doc ? (
        <p className="nx-quiet" role="alert">
          {t('النسخة ما فتحتش.', 'The version did not open.')}
        </p>
      ) : (
        <Inside id={`revision:${id}`} list={list}>
          <div className="nx-lookpage-diff">
            <h5>{t('اللي اتغير فيها', 'What changed in it')}</h5>
            <ChangesOf before={before} state={state} />
          </div>
        </Inside>
      )}
    </LookPage>
  );
}

/** The days of the plan as they stand, each to the same scale. Pressing one opens it. */
function DayBars() {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const list = useDays();
  const totals = useLab((s) => s.totals.days);
  const at = useLab((s) => s.day);
  if (list.length < 2) return null;
  const most = Math.max(
    1,
    ...list.map((day) => totals[day.index]?.all.kcal ?? 0),
  );
  return (
    <ol className="nx-daybars" data-many={list.length > 7 || undefined}>
      {list.map((day, i) => {
        const all = totals[day.index]?.all;
        const name =
          nameOf(day.name, locale) || t(`يوم ${i + 1}`, `Day ${i + 1}`);
        return (
          <li key={dayKey(list, i)}>
            <button
              type="button"
              aria-current={i === at || undefined}
              title={name}
              onClick={() => openDay(lab, list, i)}
            >
              <b>
                <bdi dir="ltr">{showKcal(all?.kcal ?? 0)}</bdi>
              </b>
              <span className="nx-daybar">
                <span
                  style={{ blockSize: `${((all?.kcal ?? 0) / most) * 100}%` }}
                  aria-hidden
                >
                  {MACROS.map((macro, n) => (
                    <i
                      key={macro.key}
                      data-macro={macro.key}
                      style={{
                        flexGrow: Math.max(
                          all ? macroShares(all)[n]! : 0,
                          0.0001,
                        ),
                      }}
                    />
                  ))}
                </span>
              </span>
              <small>{list.length > 4 ? i + 1 : name}</small>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Versions({
  room,
  looking,
  onLook,
}: {
  room: number;
  looking: string | null;
  onLook: (look: Look) => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const router = useRouter();
  const { locale, base, workspaceId, clientId, newPlanAction } = lab.get().init;
  const list = useDays();
  const meals = list.reduce((sum, day) => sum + day.meals.length, 0);
  const foods = list.reduce(
    (sum, day) => sum + day.meals.reduce((n, meal) => n + meal.items.length, 0),
    0,
  );
  const plans = useLab((s) => s.plans);
  const planId = useLab((s) => s.planId);
  const title = useLab((s) => s.doc.title);
  const revisions = useLab((s) => s.revisions);
  const save = useLab((s) => s.save);
  const way = useLab(wayOut);
  const [busy, start] = useTransition();
  const [going, setGoing] = useState<string | null>(null);
  const few = room > 0 ? 12 : 3;
  const [more, setMore] = useState(0);
  const many = few + more;
  /* The first ones come with the page. The rest are asked for, so the list never says it is all there when it is not. */
  const older = (revisions.at(-1)?.number ?? 1) > 1;
  const [asking, setAsking] = useState(false);
  const live = revisions[0];
  const same = save === 'saved' && lab.isPublished();
  const open = async (event: React.MouseEvent, href: string, id: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    if (id === planId) return;
    setGoing(id);
    // Leaving must not drop an edit that is still on its way to the server.
    if (await lab.flush()) start(() => router.push(href, { scroll: false }));
    else {
      setGoing(null);
      lab.notify(
        t(
          'استنى لحد ما الخطة دي تتحفظ، وبعدين افتح التانية.',
          'Wait for this plan to save, then open the other one.',
        ),
        { tone: 'bad' },
      );
    }
  };
  const blank = () =>
    start(async () => {
      if (!(await lab.flush())) return;
      const made = await createPlan({
        workspaceId,
        clientId,
        document: blankNutritionDocument(newId()),
        operationKey: newId(),
      });
      if (made.status === 'ok')
        router.push(`${base}&plan=${made.id}`, { scroll: false });
      else
        lab.notify(
          t(
            'الخطة ما اتعملتش. جرّب تاني.',
            'The plan was not created. Try again.',
          ),
          {
            tone: 'bad',
          },
        );
    });
  const template = useIsTemplate();
  const untitled = template
    ? t('قالب جديد', 'New template')
    : t('خطة من غير اسم', 'Untitled plan');
  const others = plans.filter((plan) => plan.id !== planId);
  return (
    <>
      <div data-stack="a">
        <section className="nx-plan-now nx-sheetcard" data-card="plans:now">
          {!template && <h4 dir="auto">{nameOf(title, locale) || untitled}</h4>}
          {!template && (
            <p data-state={!live ? 'draft' : same ? 'live' : 'edited'}>
              <i aria-hidden />
              {!live
                ? t('لسه ما وصلتش للعميل', 'Not with the client yet')
                : same
                  ? t('عند العميل زي ما هي', 'With the client, as it is')
                  : t(
                      `عند العميل نسخة ${live.number}، وفيه تعديل بعدها`,
                      `The client has version ${live.number}, edited since`,
                    )}
            </p>
          )}
          <DayBars />
          {(!same || revisions.length > 0) && (
            <ol className="nx-trailmap">
              {!same && (
                <li data-kind="draft">
                  <div>
                    <span>
                      <b>
                        {template
                          ? t('تعديلك', 'Your edit')
                          : t('المسودة', 'Draft')}
                      </b>
                      <small>
                        {t(
                          `${countMeals(meals)}، ${count(foods)}`,
                          `${meals} meals, ${foods} foods`,
                        )}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="nx-link"
                      onClick={() => command('publish').run(lab)}
                    >
                      {template
                        ? t('احفظ', 'Save')
                        : t('راجع وانشر', 'Review and publish')}
                    </button>
                    {way && (
                      <IconButton
                        className="nx-toss"
                        label={t(
                          wordsOf(command(way), template).ar,
                          wordsOf(command(way), template).en,
                        )}
                        onClick={() => command(way).run(lab)}
                      >
                        {way === 'discard' ? (
                          <Trash2 size={15} aria-hidden />
                        ) : (
                          <RotateCcw size={15} aria-hidden />
                        )}
                      </IconButton>
                    )}
                  </div>
                </li>
              )}
              {revisions.slice(0, many).map((revision, i) => (
                <li
                  key={revision.id || revision.number}
                  data-kind={revision === live ? 'live' : undefined}
                >
                  <Version
                    id={revision.id}
                    before={revisions[i + 1]?.id ?? null}
                    current={looking === revision.id}
                    onLook={
                      room > 0 && revision.id
                        ? () => onLook({ id: revision.id })
                        : null
                    }
                    options={
                      revision.id ? () => optionsOf(lab, revision.id, t) : null
                    }
                    name={t(
                      `نسخة ${revision.number}`,
                      `Version ${revision.number}`,
                    )}
                    when={ago(revision.at, t, locale)}
                  />
                </li>
              ))}
            </ol>
          )}
          {revisions.length > 0 && (many < revisions.length || older) && (
            <button
              type="button"
              className="nx-link"
              disabled={asking}
              onClick={async () => {
                /* A long history comes in parts, so asking for it never holds the page. */
                setAsking(true);
                try {
                  if (many + 20 > revisions.length && older)
                    await lab.olderRevisions();
                } finally {
                  setMore((now) => now + 20);
                  setAsking(false);
                }
              }}
            >
              {t('نسخ أقدم', 'Older versions')}
            </button>
          )}
        </section>
      </div>
      {template ? (
        <div data-stack="b">
          <p className="nx-quiet nx-versions-say">
            {t(
              'كل حفظ بيعمل نسخة جديدة. العميل اللي خد القالب عنده خطة لوحده، ومش بتتغير لما القالب يتغير.',
              'Every save makes a new version. A client who got the template has a plan of their own, and it does not change with it.',
            )}
          </p>
        </div>
      ) : (
        <div data-stack="b">
          <section className="nx-sheetcard" data-card="plans:new">
            <header>
              <h5>{t('خطة جديدة', 'New plan')}</h5>
              <button
                type="button"
                className="nx-btn"
                disabled={busy}
                onClick={blank}
              >
                <Plus size={15} strokeWidth={2.4} aria-hidden />
                {t('فاضية', 'Blank')}
              </button>
            </header>
            {newPlanAction && (
              <button
                type="button"
                className="nx-from"
                data-testid="nx-new-from"
                onPointerEnter={() => readyPicker(lab)}
                onFocus={() => readyPicker(lab)}
                onClick={() =>
                  lab.set({ dialog: { kind: 'picker', to: 'new' } })
                }
              >
                <span aria-hidden>
                  <LayoutTemplate size={18} />
                </span>
                <span>
                  <b>
                    {t(
                      'من قالب أو خطة عميل',
                      'From a template or a client’s plan',
                    )}
                  </b>
                  <small>
                    {t(
                      'والمفتوحة تفضل زي ما هي',
                      'The open one stays as it is',
                    )}
                  </small>
                </span>
                <ChevronRight size={16} className="nx-mirror" aria-hidden />
              </button>
            )}
          </section>
          {others.length > 0 && (
            <section className="nx-sheetcard" data-card="plans:others">
              <h5>{t('خطط العميل التانية', 'Other plans')}</h5>
              <ul>
                {others.map((plan) => {
                  const href = `${base}&plan=${plan.id}`;
                  return (
                    <li key={plan.id}>
                      <Link
                        href={href}
                        data-going={going === plan.id || undefined}
                        onClick={(event) => void open(event, href, plan.id)}
                      >
                        <span>
                          <b dir="auto">
                            {nameOf(plan.title, locale) || untitled}
                          </b>
                          <small>
                            {plan.days > 1 &&
                              t(`${plan.days} أيام، `, `${plan.days} days, `)}
                            {ago(plan.editedAt, t, locale)}
                          </small>
                        </span>
                        <ChevronRight
                          size={16}
                          className="nx-mirror"
                          aria-hidden
                        />
                      </Link>
                      {plan.versions === 0 && (
                        <IconButton
                          className="nx-toss"
                          label={t(
                            `ارمي مسودة ${nameOf(plan.title, locale) || untitled}`,
                            `Discard the draft ${nameOf(plan.title, locale) || untitled}`,
                          )}
                          onClick={() =>
                            lab.set({ dialog: { kind: 'discard', plan } })
                          }
                        >
                          <Trash2 size={15} aria-hidden />
                        </IconButton>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}

/** One version. Pressed, it says what the client saw change when it arrived, or opens beside the list. */
function Version({
  id,
  before,
  name,
  when,
  current,
  onLook,
  options,
}: {
  id: string;
  before: string | null;
  name: string;
  when: string;
  current: boolean;
  onLook: (() => void) | null;
  options: (() => MenuItem[]) | null;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const opened = open && !onLook;
  const state = useChanges(id, before, open && !onLook);
  return (
    <>
      <div data-current={current || undefined}>
        <button
          type="button"
          className="nx-version"
          {...(onLook
            ? { 'aria-pressed': current }
            : { 'aria-expanded': opened })}
          title={t('اللي اتغير فيها', 'What changed in it')}
          onClick={() => (onLook ? onLook() : setOpen(!open))}
        >
          <b>{name}</b>
          <small>{when}</small>
          {onLook ? (
            <ChevronRight size={14} className="nx-mirror" aria-hidden />
          ) : (
            <ChevronDown size={14} aria-hidden />
          )}
        </button>
        {options && !onLook && (
          <Menu
            label={`${t('خيارات', 'Options for')} ${name}`}
            items={options()}
            trigger={
              <button
                type="button"
                className="nx-icon"
                aria-label={`${t('خيارات', 'Options for')} ${name}`}
              >
                <MoreHorizontal size={16} />
              </button>
            }
          />
        )}
      </div>
      {!onLook && (
        <Fold open={opened}>
          {(open || state.doc) && <ChangesOf before={before} state={state} />}
        </Fold>
      )}
    </>
  );
}
