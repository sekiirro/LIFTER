'use client';

/*
 * The client, the way a coach reads them: what must not be missed first, then the body, then food, training and the
 * day. The form itself is read in the same column, or beside these cards when there is room for both.
 */
import {
  Ban,
  Briefcase,
  ChevronLeft,
  Clock,
  Coins,
  CookingPot,
  Footprints,
  Heart,
  HeartPulse,
  Pill,
  Plus,
  ShieldCheck,
  TriangleAlert,
  Trophy,
  Utensils,
  type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { defaultQuantity } from '../../../../lib/nutrition-lab/foods';
import { days, insertItems, makeItem } from '../../../../lib/nutrition-lab/ops';
import { toQuantityString } from '../../../../lib/nutrition-lab/text';
import { captionOf, partOf, type PartId } from './answer-items';
import { partsIn, Reader } from './Answers';
import { Week } from './CalcParts';
import { ageOf } from './calc';
import { rememberCards, RoomContext, usePlay } from './cards';
import {
  ago,
  Budget,
  BUDGET,
  clientGoal,
  clientWeight,
  Dots,
  initials,
  LIFE,
  no,
  say,
  yes,
} from './client-words';
import { focusRow } from './commands';
import { Info } from './kit';
import { beside, swap } from './move';
import { Scroll } from './Scroll';
import { nameOf, newId, useLab, useLabStore, useT } from './store';

/* ---- Pieces ----------------------------------------------------------------------------------------------- */

function Block({
  id,
  icon: Icon,
  title,
  children,
  tone,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  tone?: string;
}) {
  return (
    <section className="nx-cblock" data-tone={tone} data-card={`client:${id}`}>
      <h4>
        <Icon size={17} strokeWidth={2.1} aria-hidden />
        {title}
      </h4>
      {children}
    </section>
  );
}

const Row = ({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) => (
  <div className="nx-crow">
    <dt>
      <Icon size={15} strokeWidth={2} aria-hidden />
      {label}
    </dt>
    <dd>{children}</dd>
  </div>
);

/** The weight since it was first told, oldest first. Drawn only when there is a way to compare. */
function Trend({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const y = (kg: number) => 20 - ((kg - low) / Math.max(0.1, high - low)) * 16;
  const x = (i: number) => 3 + (i / (values.length - 1)) * 58;
  return (
    <svg
      viewBox="0 0 64 24"
      width="64"
      height="24"
      className="nx-trend"
      aria-hidden
    >
      <path
        d={values.map((kg, i) => `${i ? 'L' : 'M'}${x(i)} ${y(kg)}`).join('')}
        pathLength={1}
      />
      <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r="3" />
    </svg>
  );
}

/** What was marked on the form as liked or not. A liked food is one press away from the open meal. */
function Foods({
  list,
  kind,
}: {
  list: { foodId: string | null; label: string }[];
  kind: 'like' | 'dislike';
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const byId = useLab((s) => s.index.byId);
  const doc = useLab((s) => s.doc);
  const disliked = useLab((s) => s.context.disliked);
  const meals = useMemo(() => days(doc).flatMap((day) => day.meals), [doc]);
  /* A disliked food that is in the plan now is said here, where the dislike is. */
  const inside = useMemo(() => {
    if (kind !== 'dislike' || !disliked?.size) return [];
    const seen = new Map<string, string>();
    for (const meal of meals)
      for (const item of meal.items)
        if (disliked.has(item.foodId) && !seen.has(item.foodId))
          seen.set(item.foodId, item.id);
    return [...seen];
  }, [kind, disliked, meals]);
  return (
    <>
      <ul className="nx-tags" data-kind={kind}>
        {list.map((tag) => {
          const food = tag.foodId ? byId.get(tag.foodId) : undefined;
          return (
            <li key={tag.label}>
              {kind === 'like' && food ? (
                <button
                  type="button"
                  title={t('زوّدها للوجبة المفتوحة', 'Add to the open meal')}
                  onClick={() => {
                    const { mealId } = lab.get();
                    if (!mealId) return;
                    const { value, unit } = defaultQuantity(food);
                    const item = makeItem(
                      food,
                      { value: toQuantityString(value), unit },
                      newId,
                    );
                    const meal = meals.find((entry) => entry.id === mealId);
                    lab.edit((now) => insertItems(now, mealId, [item]), {
                      label: 'add',
                      cursor: item.id,
                      say: t(
                        `${tag.label} اتزوّدت في ${nameOf(meal?.name, 'ar')}.`,
                        `${tag.label} added to ${nameOf(meal?.name, 'en')}.`,
                      ),
                    });
                    focusRow(item.id);
                  }}
                >
                  <bdi>{tag.label}</bdi>
                  <Plus size={13} strokeWidth={2.6} aria-hidden />
                </button>
              ) : (
                <bdi>{tag.label}</bdi>
              )}
            </li>
          );
        })}
      </ul>
      {inside.length > 0 && (
        <p className="nx-inside">
          <TriangleAlert size={14} aria-hidden />
          <span>{t('موجودة في الخطة:', 'In the plan now:')}</span>
          {inside.map(([foodId, itemId]) => (
            <button
              key={foodId}
              type="button"
              className="nx-link"
              onClick={() => {
                const place = days(lab.get().doc).findIndex((day) =>
                  day.meals.some((meal) =>
                    meal.items.some((item) => item.id === itemId),
                  ),
                );
                lab.set({ day: Math.max(0, place), cursor: itemId });
                focusRow(itemId);
              }}
            >
              <bdi>{nameOf(byId.get(foodId)?.names, locale)}</bdi>
            </button>
          ))}
        </p>
      )}
    </>
  );
}

const questions = (n: number) =>
  n === 1 ? 'سؤال' : n === 2 ? 'سؤالين' : n <= 10 ? `${n} أسئلة` : `${n} سؤال`;

/* ---- The panel ------------------------------------------------------------------------------------------------ */

export function ClientPanel() {
  const lab = useLabStore();
  const t = useT();
  const { locale, clientName, submissions = [] } = lab.get().init;
  const p = useLab((s) => s.profile);
  const reading = useLab((s) => s.reading !== null) && submissions.length > 0;
  const calm = useReducedMotion();
  const [long, setLong] = useState(false);
  const id = useId();
  const room = useContext(RoomContext);
  const box = usePlay<HTMLDivElement>(reading);
  const back = useRef<HTMLElement | null>(null);
  const read = (part: PartId | null) => {
    back.current = document.activeElement as HTMLElement | null;
    rememberCards(back.current?.closest('.nx-stage'));
    lab.set({ reading: { part } });
  };
  const close = () => {
    rememberCards(document.activeElement?.closest('.nx-stage'));
    lab.set({ reading: null });
    requestAnimationFrame(() => back.current?.focus({ preventScroll: true }));
  };
  if (p === undefined)
    return (
      <div
        ref={box}
        className="nx-client"
        data-room={room}
        data-waiting=""
        aria-busy="true"
      >
        <header className="nx-client-head">
          <span className="nx-face" aria-hidden>
            {initials(clientName)}
          </span>
          <div>
            <h3>
              <bdi>{clientName}</bdi>
            </h3>
            <i />
          </div>
        </header>
        <i /> <i /> <i />
      </div>
    );
  const weight = p && clientWeight(p);
  const goal = p && clientGoal(p, t);
  const age = ageOf(p);
  const sex = p?.sex?.value;
  const warnings = p
    ? (
        [
          [TriangleAlert, 'حساسية', 'Allergy', p.allergies?.value],
          [HeartPulse, 'مرض مزمن', 'Condition', p.chronic?.value],
          [Pill, 'علاج', 'Medication', p.medication?.value],
        ] as const
      ).filter(([, , , value]) => !no(value))
    : [];
  /* Only what was asked and answered with "no" is said to be absent. An unanswered question is not a "no". */
  const absent =
    p && !warnings.length
      ? (
          [
            ['حساسية', 'allergy', p.allergies],
            ['مرض', 'condition', p.chronic],
            ['علاج', 'medication', p.medication],
          ] as const
        ).filter(([, , fact]) => fact !== null)
      : [];
  const trail = p ? p.laterWeights.map((entry) => entry.kg).reverse() : [];
  if (p?.weightKg) trail.unshift(p.weightKg.value);
  const moved = trail.length > 1 ? trail.at(-1)! - trail[0]! : 0;
  const food =
    p &&
    (p.liked.length ||
      p.disliked.length ||
      p.budget ||
      p.mealCount ||
      p.weighing ||
      p.hunger);
  const moves =
    p && (p.wantedTrainingDays || p.dailyActivity || !no(p.otherSport?.value));
  const empty = p && !p.assignmentId && !weight && !goal;
  const intake =
    submissions.find((entry) => entry.id === p?.assignmentId) ?? submissions[0];
  return (
    <div
      ref={box}
      className="nx-client"
      data-room={room}
      data-reading={reading || undefined}
    >
      <div className="nx-client-top">
        <header className="nx-client-head">
          <span className="nx-face" aria-hidden>
            {initials(clientName)}
          </span>
          <div>
            <h3>
              <bdi>{clientName}</bdi>
            </h3>
            <p>
              {goal && <b className="nx-goalchip">{goal}</b>}
              {[
                sex &&
                  t(
                    sex === 'female' ? 'ست' : 'راجل',
                    sex === 'female' ? 'Woman' : 'Man',
                  ),
                age !== null && t(`${age} سنة`, `${age} years`),
              ]
                .filter(Boolean)
                .join(t('، ', ', '))}
            </p>
          </div>
        </header>
        {!p && (
          <p className="nx-quiet">
            {t(
              'معرفناش نقرا الاستمارة. اكتب الأرقام في الحاسبة بإيدك.',
              'The form could not be read. Type the numbers in the calculator.',
            )}
          </p>
        )}
        {empty && (
          <p className="nx-quiet">
            {t(
              'العميل لسه ما ملاش استمارة التغذية.',
              'The client has not filled in the nutrition form yet.',
            )}
          </p>
        )}
        {warnings.length > 0 && (
          <ul className="nx-warnings">
            {warnings.map(([Icon, ar, en, value]) => (
              <li key={en}>
                <Icon size={18} strokeWidth={2.2} aria-hidden />
                <span>
                  <b>{t(ar, en)}</b>
                  {yes(value!) ? (
                    <button
                      type="button"
                      className="nx-link"
                      onClick={() => read('health')}
                    >
                      {t('أيوه، شوف الإجابة', 'Yes, see the answer')}
                    </button>
                  ) : (
                    <bdi>{value}</bdi>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {absent.length > 0 && (
          <p className="nx-allclear">
            <ShieldCheck size={17} aria-hidden />
            {t(
              `مفيش ${absent.map(([ar]) => ar).join(' ولا ')}`,
              `No ${absent.map(([, en]) => en).join(' or ')}`,
            )}
          </p>
        )}
      </div>
      <div className="nx-client-body">
        <Scroll
          className="nx-client-cards"
          inert={(reading && room === 0) || undefined}
        >
          <div data-stack="a">
            {p && (weight || p.heightCm || p.bodyFatPicture) && (
              <dl className="nx-bodytiles" data-card="client:body">
                {weight && (
                  <div data-wide={trail.length > 1 || undefined}>
                    <dt>{t('الوزن', 'Weight')}</dt>
                    <dd>
                      <strong>
                        <bdi dir="ltr">{weight.kg}</bdi>
                      </strong>{' '}
                      <small>{t('كجم', 'kg')}</small>
                    </dd>
                    {trail.length > 1 ? (
                      <dd className="nx-bodytrend">
                        <Trend values={trail} />
                        <Info
                          label={t('حركة الوزن', 'Weight so far')}
                          figure={
                            <bdi dir="ltr">
                              {moved > 0 ? '+' : moved < 0 ? '−' : ''}
                              {Math.abs(moved).toFixed(1)}
                            </bdi>
                          }
                          title={t(
                            'كجم من الاستمارة لآخر متابعة',
                            'kg from the form to the latest check-in',
                          )}
                          trigger={
                            <bdi dir="ltr">
                              {moved > 0 ? '+' : moved < 0 ? '−' : ''}
                              {Math.abs(moved).toFixed(1)}
                            </bdi>
                          }
                        >
                          {ago(weight.at, t, locale)}
                        </Info>
                      </dd>
                    ) : (
                      <dd>
                        <small>{ago(weight.at, t, locale)}</small>
                      </dd>
                    )}
                  </div>
                )}
                {p.heightCm && (
                  <div>
                    <dt>{t('الطول', 'Height')}</dt>
                    <dd>
                      <strong>
                        <bdi dir="ltr">{p.heightCm.value}</bdi>
                      </strong>{' '}
                      <small>{t('سم', 'cm')}</small>
                    </dd>
                  </div>
                )}
                {p.bodyFatPicture && (
                  <div>
                    <dt>
                      <Info
                        label={t('الدهون تقدير', 'Body fat is an estimate')}
                        trigger={t('الدهون', 'Body fat')}
                        title={t('تقدير بالعين', 'A guess by eye')}
                      >
                        {t(
                          `العميل اختار صورة ${p.bodyFatPicture.value}%. مش قياس.`,
                          `The client chose the ${p.bodyFatPicture.value}% picture. Not a measurement.`,
                        )}
                      </Info>
                    </dt>
                    <dd>
                      <strong>
                        <bdi dir="ltr">≈{p.bodyFatPicture.value}</bdi>
                      </strong>{' '}
                      <small>%</small>
                    </dd>
                  </div>
                )}
              </dl>
            )}
            {food && p && (
              <Block
                id="food"
                icon={Utensils}
                title={t('الأكل', 'Food')}
                tone="food"
              >
                {p.liked.length > 0 && (
                  <div className="nx-taste">
                    <span>
                      <Heart size={14} aria-hidden />
                      {t('بيحب', 'Likes')}
                    </span>
                    <Foods list={p.liked} kind="like" />
                  </div>
                )}
                {p.disliked.length > 0 && (
                  <div className="nx-taste">
                    <span>
                      <Ban size={14} aria-hidden />
                      {t('مابيحبش', 'Dislikes')}
                    </span>
                    <Foods list={p.disliked} kind="dislike" />
                  </div>
                )}
                <dl>
                  {p.mealCount && (
                    <Row icon={Utensils} label={t('الوجبات', 'Meals')}>
                      <Dots
                        n={p.mealCount.value}
                        of={Math.max(6, p.mealCount.value)}
                      />
                      <b>{p.mealCount.value}</b>
                    </Row>
                  )}
                  {p.budget && (
                    <Row icon={Coins} label={t('الميزانية', 'Budget')}>
                      <Budget level={p.budget.value} />
                      <b>{say(BUDGET, p.budget.value, t)}</b>
                    </Row>
                  )}
                  {p.weighing && (
                    <Row
                      icon={CookingPot}
                      label={t('بيوزن الأكل', 'Weighs food')}
                    >
                      <b>
                        {/raw|before/i.test(p.weighing.value)
                          ? t('قبل الطبخ', 'Before cooking')
                          : /cooked|after/i.test(p.weighing.value)
                            ? t('بعد الطبخ', 'After cooking')
                            : p.weighing.value}
                      </b>
                    </Row>
                  )}
                  {p.hunger && (
                    <Row icon={Clock} label={t('الجوع', 'Hunger')}>
                      <Dots n={p.hunger.value} of={10} />
                      <b>
                        <bdi dir="ltr">{p.hunger.value}/10</bdi>
                      </b>
                    </Row>
                  )}
                </dl>
                {p.budgetFoods.length > 0 && (
                  <p className="nx-affords">
                    <small>{t('في مقدوره', 'Can afford')}</small>{' '}
                    {p.budgetFoods
                      .map((entry) => entry[locale])
                      .join(t('، ', ', '))}
                  </p>
                )}
              </Block>
            )}
          </div>
          <div data-stack="b">
            {moves && p && (
              <Block
                id="moves"
                icon={Footprints}
                title={t('الحركة والتمرين', 'Movement and training')}
              >
                {p.wantedTrainingDays && (
                  <div className="nx-trains">
                    <Week
                      still
                      sessions={p.wantedTrainingDays.value}
                      minutes={p.sessionMinutes?.value ?? 60}
                      effort={0}
                    />
                    <p>
                      <strong>
                        <bdi dir="ltr">{p.wantedTrainingDays.value}</bdi>
                      </strong>{' '}
                      {t('أيام في الأسبوع', 'days a week')}
                      {p.sessionMinutes && (
                        <small>
                          {t(
                            `${p.sessionMinutes.value} دقيقة في المرة`,
                            `${p.sessionMinutes.value} min each`,
                          )}
                        </small>
                      )}
                    </p>
                  </div>
                )}
                <dl>
                  {p.dailyActivity && (
                    <Row icon={Footprints} label={t('يومه', 'The day')}>
                      <b>{say(LIFE, p.dailyActivity.value, t)}</b>
                    </Row>
                  )}
                  {!no(p.otherSport?.value) && (
                    <Row icon={Trophy} label={t('رياضة تانية', 'Other sport')}>
                      <b>
                        <bdi>{p.otherSport!.value}</bdi>
                      </b>
                    </Row>
                  )}
                </dl>
              </Block>
            )}
            {p && (p.job || p.typicalDay) && (
              <Block id="day" icon={Briefcase} title={t('يومه', 'Their day')}>
                {p.job && (
                  <dl>
                    <Row icon={Briefcase} label={t('الشغل', 'Work')}>
                      <b>
                        <bdi>{p.job.value}</bdi>
                      </b>
                    </Row>
                  </dl>
                )}
                {p.typicalDay && (
                  <>
                    <p
                      className="nx-typical"
                      data-long={long || undefined}
                      id={id}
                      dir="auto"
                    >
                      {p.typicalDay.value}
                    </p>
                    {p.typicalDay.value.length > 130 && (
                      <button
                        type="button"
                        className="nx-link"
                        aria-expanded={long}
                        aria-controls={id}
                        onClick={() => setLong(!long)}
                      >
                        {long ? t('أقل', 'Less') : t('كمّل', 'More')}
                      </button>
                    )}
                  </>
                )}
              </Block>
            )}
          </div>
          <div data-stack="c">
            {intake && !(reading && room > 0) && (
              <section className="nx-form" data-card="client:form">
                <button type="button" onClick={() => read(null)}>
                  <span>
                    <b>{t('إجابات الاستمارة', 'Form answers')}</b>
                    <small>
                      {t(
                        `${questions(intake.questions.length)}، ${ago(intake.submittedAt, t, locale)}`,
                        `${intake.questions.length} questions, ${ago(intake.submittedAt, t, locale)}`,
                      )}
                    </small>
                  </span>
                  <ChevronLeft size={17} aria-hidden />
                </button>
                <ul>
                  {partsIn(intake).map((part) => (
                    <li key={part.id}>
                      <button type="button" onClick={() => read(part.id)}>
                        <part.icon size={15} strokeWidth={2.1} aria-hidden />
                        <span>{t(part.ar, part.en)}</span>
                        {/* With room it says what was asked, so the coach knows where to look before opening a private form. */}
                        {room > 0 && (
                          <small>
                            {intake.questions
                              .filter(
                                (question) => partOf(question.id) === part.id,
                              )
                              .map((question) => captionOf(question, t))
                              .join(t('، ', ', '))}
                          </small>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </Scroll>
        <AnimatePresence initial={false}>
          {reading && (
            <motion.div
              key="reader"
              className="nx-reader-in"
              initial={{ opacity: 0, x: calm ? 0 : locale === 'ar' ? -28 : 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{
                opacity: 0,
                x: calm ? 0 : locale === 'ar' ? -18 : 18,
                transition: { duration: 0.16 },
              }}
              transition={room > 0 ? beside : swap}
            >
              <Reader onBack={close} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
