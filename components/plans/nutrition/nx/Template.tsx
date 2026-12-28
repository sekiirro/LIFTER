'use client';

/*
 * About the template: what it is for, what it is called by, what is in it and who gets it. It stands where a client's
 * details stand, made of the same pieces. Goal, tags and the star are saved as they are pressed; the food has its own save.
 */
import {
  Archive,
  Copy,
  Ellipsis,
  Plus,
  Star,
  Tag,
  Target,
  UserRoundPlus,
  Utensils,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useContext, useId, useMemo, useState, type ReactNode } from 'react';
import { foodKey } from '../../../../lib/nutrition-lab/foods';
import { days } from '../../../../lib/nutrition-lab/ops';
import type { LabFood } from '../../../../lib/nutrition-lab/types';
import { LONGEST_TAG, tagsOf } from '../../../../lib/plan-discovery/ask';
import type { Goal as PlanGoal } from '../../../../lib/plan-discovery/types';
import { Slope } from './CalcParts';
import type { Goal } from './calc';
import { RoomContext } from './cards';
import { ago } from './client-words';
import { count } from './commands';
import { useThumb } from './kit';
import { Scroll } from './Scroll';
import { nameOf, useLab, useLabStore, useT } from './store';
import { Menu } from './ui';

export const GOALS: readonly {
  id: PlanGoal;
  ar: string;
  en: string;
  slope: Goal;
}[] = [
  { id: 'cut', ar: 'تنشيف', en: 'Cut', slope: 'cut' },
  { id: 'recomp', ar: 'تكوين', en: 'Recomp', slope: 'recomp' },
  { id: 'maintain', ar: 'ثبات', en: 'Maintain', slope: 'maintain' },
  { id: 'bulk', ar: 'زيادة', en: 'Bulk', slope: 'bulk' },
];
const MOST_TAGS = 12;

const CONTAINS: Record<
  keyof NonNullable<LabFood['contains']>,
  readonly [string, string]
> = {
  milk: ['لبن', 'Milk'],
  egg: ['بيض', 'Egg'],
  gluten: ['جلوتين', 'Gluten'],
  fish: ['سمك', 'Fish'],
  shellfish: ['جمبري ومحار', 'Shellfish'],
  peanut: ['فول سوداني', 'Peanut'],
  treeNut: ['مكسرات', 'Tree nuts'],
  soy: ['صويا', 'Soy'],
  sesame: ['سمسم', 'Sesame'],
};

/** Beside its number: 1 مرة، 4 مرات، 12 مرة. */
const times = (n: number) => (n > 1 && n <= 10 ? 'مرات' : 'مرة');

function Block({
  id,
  icon: Icon,
  title,
  tone,
  children,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  tone?: string;
  children: ReactNode;
}) {
  return (
    <section className="nx-cblock" data-tone={tone} data-card={`about:${id}`}>
      <h4>
        <Icon size={17} strokeWidth={2.1} aria-hidden />
        {title}
      </h4>
      {children}
    </section>
  );
}

/** What it is for. Pressing the chosen one again leaves the template without a goal. */
function GoalTiles() {
  const lab = useLabStore();
  const t = useT();
  const goal = useLab((s) => s.template?.goal ?? null);
  const [box, thumb] = useThumb<HTMLDivElement>(goal);
  return (
    <div
      ref={box}
      className="nx-goalcards"
      data-of="template"
      role="group"
      aria-label={t('هدف القالب', 'Goal of the template')}
    >
      <span ref={thumb} className="nx-goalthumb" aria-hidden />
      {GOALS.map((entry) => (
        <button
          key={entry.id}
          type="button"
          aria-pressed={goal === entry.id}
          data-on={goal === entry.id || undefined}
          onClick={() =>
            lab.setFacts({ goal: goal === entry.id ? null : entry.id })
          }
        >
          <Slope goal={entry.slope} />
          <span>{t(entry.ar, entry.en)}</span>
        </button>
      ))}
    </div>
  );
}

/** Words the coach finds it by. The ones used on other templates are offered first. */
function Tags() {
  const lab = useLabStore();
  const t = useT();
  const id = useId();
  const tags = useLab((s) => s.template?.tags) ?? [];
  const known = lab.get().init.template?.tags ?? [];
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const typed = text.trim();
  const full = tags.length >= MOST_TAGS;
  const offers = known
    .filter(
      (tag) =>
        !tags.includes(tag) &&
        (!typed || tag.toLowerCase().includes(typed.toLowerCase())),
    )
    .slice(0, 6);
  const add = (tag: string) => {
    const next = tagsOf([...tags, tag]);
    if (next && next.length > tags.length) lab.setFacts({ tags: next });
    setText('');
  };
  return (
    <div
      className="nx-tagbox"
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        setOpen(false);
        if (typed) add(typed);
      }}
    >
      <ul className="nx-tags" data-kind="own">
        {tags.map((tag) => (
          <li key={tag}>
            <button
              type="button"
              title={t(`شيل «${tag}»`, `Remove “${tag}”`)}
              aria-label={t(`شيل «${tag}»`, `Remove “${tag}”`)}
              onClick={() =>
                lab.setFacts({ tags: tags.filter((one) => one !== tag) })
              }
            >
              <bdi>{tag}</bdi>
              <X size={13} strokeWidth={2.4} aria-hidden />
            </button>
          </li>
        ))}
        {!full && (
          <li>
            <input
              type="text"
              dir={text ? 'auto' : undefined}
              maxLength={LONGEST_TAG}
              value={text}
              aria-label={t('علامة جديدة', 'New tag')}
              aria-describedby={offers.length ? id : undefined}
              placeholder={t('زوّد علامة', 'Add a tag')}
              onChange={(event) => setText(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && typed) {
                  event.preventDefault();
                  add(typed);
                }
                if (event.key === 'Escape' && text) {
                  event.stopPropagation();
                  setText('');
                }
                if (event.key === 'Backspace' && !text && tags.length)
                  lab.setFacts({ tags: tags.slice(0, -1) });
              }}
            />
          </li>
        )}
      </ul>
      {open && offers.length > 0 && !full && (
        <ul className="nx-tags" data-kind="offer" id={id}>
          {offers.map((tag) => (
            <li key={tag}>
              <button type="button" onClick={() => add(tag)}>
                <Plus size={13} strokeWidth={2.4} aria-hidden />
                <bdi>{tag}</bdi>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** What the foods are known to contain. Only a yes is said: what is not known is said to be not known. */
function Contains() {
  const t = useT();
  const locale = useLabStore().get().init.locale;
  const doc = useLab((s) => s.doc);
  const byKey = useLab((s) => s.index.byKey);
  const { found, unknown, kinds, swaps } = useMemo(() => {
    const foods = new Map<string, LabFood>();
    let swaps = 0;
    for (const day of days(doc))
      for (const meal of day.meals)
        for (const item of meal.items) {
          if (item.alternatives.length) swaps += 1;
          for (const one of [item, ...item.alternatives]) {
            const food = byKey.get(foodKey(one.foodId, one.foodVersion));
            if (food) foods.set(food.id, food);
          }
        }
    const found = new Map<keyof typeof CONTAINS, string[]>();
    const unknown: string[] = [];
    for (const food of foods.values()) {
      /* An answer nobody has is not a no. */
      if (
        !food.contains ||
        Object.keys(CONTAINS).some(
          (key) =>
            (food.contains![key as keyof typeof CONTAINS] ?? 'unknown') ===
            'unknown',
        )
      )
        unknown.push(nameOf(food.names, locale));
      for (const [key, is] of Object.entries(food.contains ?? {}))
        if (is === 'yes') {
          const of = key as keyof typeof CONTAINS;
          found.set(of, [...(found.get(of) ?? []), nameOf(food.names, locale)]);
        }
    }
    return { found: [...found], unknown, kinds: foods.size, swaps };
  }, [doc, byKey, locale]);
  if (!kinds) return null;
  return (
    <Block id="food" icon={Utensils} title={t('فيه إيه', 'What is in it')}>
      {(found.length > 0 || unknown.length > 0) && (
        <ul className="nx-has">
          {found.map(([key, foods]) => (
            <li key={key}>
              <b>{t(...CONTAINS[key])}</b>
              <small dir="auto">{foods.join(t('، ', ', '))}</small>
            </li>
          ))}
          {unknown.length > 0 && (
            <li data-unknown>
              <b>{t('مش متأكدين', 'Not certain')}</b>
              <small dir="auto">{unknown.join(t('، ', ', '))}</small>
            </li>
          )}
        </ul>
      )}
      {!found.length && !unknown.length && (
        <p className="nx-quiet">
          {t(
            'مفيش فيه ولا مسبب من مسببات الحساسية التسعة اللي بنراجعها.',
            'None of the nine allergens we check is in it.',
          )}
        </p>
      )}
      {swaps > 0 && (
        <p className="nx-quiet">
          {t(
            `${count(swaps)} ليها بديل.`,
            `${swaps} ${swaps === 1 ? 'food has' : 'foods have'} an alternative.`,
          )}
        </p>
      )}
    </Block>
  );
}

export function TemplatePanel() {
  const lab = useLabStore();
  const t = useT();
  const { locale } = lab.get().init;
  const facts = useLab((s) => s.template);
  const planId = useLab((s) => s.planId);
  const save = useLab((s) => s.save);
  const doc = useLab((s) => s.doc);
  const room = useContext(RoomContext);
  const list = useMemo(() => days(doc), [doc]);
  const foods = useMemo(
    () =>
      new Set(
        list.flatMap((day) =>
          day.meals.flatMap((meal) => meal.items.map((item) => item.foodId)),
        ),
      ).size,
    [list],
  );
  if (!facts) return null;
  const clean = save === 'saved';
  const give = async (from: DOMRect) => {
    if (!clean && !(await lab.saveTemplate())) return;
    lab.set({ dialog: { kind: 'assign', from } });
  };
  return (
    <div className="nx-client" data-of="template" data-room={room}>
      <div className="nx-client-body">
        <Scroll className="nx-client-cards">
          <div data-stack="a">
            {planId && (
              <dl className="nx-bodytiles" data-card="about:facts">
                <div>
                  <dt>{t('الاستخدام', 'Used')}</dt>
                  <dd>
                    <strong>
                      <bdi dir="ltr">{facts.uses}</bdi>
                    </strong>{' '}
                    <small>
                      {locale === 'ar'
                        ? times(facts.uses)
                        : facts.uses === 1
                          ? 'time'
                          : 'times'}
                    </small>
                  </dd>
                  {facts.usedAt && (
                    <dd>
                      <small>{ago(facts.usedAt, t, locale)}</small>
                    </dd>
                  )}
                </div>
                <div>
                  <dt>{t('الأيام', 'Days')}</dt>
                  <dd>
                    <strong>
                      <bdi dir="ltr">{list.length}</bdi>
                    </strong>
                  </dd>
                </div>
                <div>
                  <dt>{t('أكلات مختلفة', 'Different foods')}</dt>
                  <dd>
                    <strong>
                      <bdi dir="ltr">{foods}</bdi>
                    </strong>
                  </dd>
                </div>
              </dl>
            )}
            <Block id="goal" icon={Target} title={t('الهدف', 'Goal')}>
              <GoalTiles />
            </Block>
            <Block id="tags" icon={Tag} title={t('علامات', 'Tags')}>
              <Tags />
            </Block>
          </div>
          <div data-stack="b">
            <Contains />
          </div>
        </Scroll>
      </div>
      {/* Before the first save there is nothing to give, star or archive. */}
      {planId && (
        <footer className="nx-calc-foot">
          <div>
            <button
              type="button"
              className="nx-btn nx-apply"
              data-kind="tint"
              data-testid="give-template"
              disabled={!foods}
              onClick={(event) =>
                void give(event.currentTarget.getBoundingClientRect())
              }
            >
              <UserRoundPlus size={17} aria-hidden />
              {clean
                ? t('اديه لعميل', 'Give it to a client')
                : t('احفظ واديه لعميل', 'Save and give it to a client')}
            </button>
            <button
              type="button"
              className="nx-btn nx-fav"
              aria-pressed={facts.favourite}
              aria-label={t('في المفضلة', 'In favourites')}
              title={
                facts.favourite
                  ? t('شيله من المفضلة', 'Remove from favourites')
                  : t('ضيفه للمفضلة', 'Add to favourites')
              }
              onClick={() => lab.setFacts({ favourite: !facts.favourite })}
            >
              <Star size={18} aria-hidden />
            </button>
            <Menu
              align="end"
              label={t('خيارات القالب', 'Template options')}
              trigger={
                <button
                  type="button"
                  className="nx-btn"
                  aria-label={t('خيارات القالب', 'Template options')}
                >
                  <Ellipsis size={17} aria-hidden />
                </button>
              }
              items={[
                {
                  id: 'copy',
                  icon: <Copy size={16} />,
                  label: t('احفظه قالب جديد', 'Save as a new template'),
                  run: () => lab.set({ dialog: { kind: 'template' } }),
                },
                {
                  id: 'archive',
                  icon: <Archive size={16} />,
                  label: t('أرشف القالب', 'Archive the template'),
                  disabled: !planId,
                  run: () => lab.set({ dialog: { kind: 'archive' } }),
                },
              ]}
            />
          </div>
        </footer>
      )}
    </div>
  );
}
