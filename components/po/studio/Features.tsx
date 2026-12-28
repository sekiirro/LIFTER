'use client';

/**
 * Features: eleven switches. Where one works through another, the two stand in one block and are joined; the join fills
 * while both are on, and empties from the side that let go. Pointing at a switch says who it will take along before
 * anything is pressed. What a change means for people is said under the switch itself.
 */
import {
  Banknote,
  CalendarCheck2,
  ClipboardList,
  Compass,
  Dumbbell,
  Link2,
  Power,
  Salad,
  Snowflake,
  TrendingUp,
  Trophy,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  defaultFeatureState,
  dependents,
  FEATURES,
  prerequisites,
  toggleFeature,
  type FeatureId,
  type FeatureState,
} from '../../../lib/platform-owner/features';
import { more } from './more';
import { saveFeaturesAction } from '../../../app/(app)/po-workspace-studio';
import { useDraft, useStudio } from './store';
import { Note, Rolls, land, SaveDock, Toggle } from './ui';

export const FEATURE_ICON: Record<FeatureId, LucideIcon> = {
  registration_links: Link2,
  installments: Banknote,
  freezes: Snowflake,
  refunds: Undo2,
  intake_forms: ClipboardList,
  check_ins: CalendarCheck2,
  nutrition_planner: Salad,
  workout_planner: Dumbbell,
  progress_tracking: TrendingUp,
  leaderboard: Trophy,
  client_tours: Compass,
};
/** Two in one place are a pair: the second works through the first. */
type Spot = FeatureId | readonly [FeatureId, FeatureId];
const COLUMNS: { id: 'selling' | 'coaching' | 'client'; has: Spot[] }[] = [
  {
    id: 'selling',
    has: [['registration_links', 'installments'], 'freezes', 'refunds'],
  },
  {
    id: 'coaching',
    has: [
      ['intake_forms', 'check_ins'],
      'workout_planner',
      'nutrition_planner',
    ],
  },
  {
    id: 'client',
    has: [['progress_tracking', 'leaderboard'], 'client_tours'],
  },
];
const of = (id: FeatureId) => FEATURES.find((f) => f.id === id)!;

export function Features() {
  const { model, w, locale, commit, latest } = useStudio();
  const saved = model.features;
  const [draft, setDraft] = useDraft<FeatureState>('features', saved);
  /* The switch last pressed leads; the one it takes along follows a beat later. */
  const [lead, setLead] = useState<FeatureId | null>(null);
  /* What a switch took along, so switching it back brings back the same. */
  const [took, setTook] = useState<Partial<Record<FeatureId, FeatureId[]>>>({});
  const [near, setNear] = useState<FeatureId | null>(null);
  const [theirs, setTheirs] = useState(false);
  const changed = FEATURES.filter((f) => draft[f.id] !== saved[f.id]);
  const names = (ids: FeatureId[]) =>
    ids
      .map((id) => of(id).copy[locale].name)
      .join(locale === 'ar' ? '، ' : ', ');
  const on = FEATURES.filter((f) => draft[f.id]).length;
  const off = FEATURES.filter((f) => !draft[f.id]).map((f) => f.id);
  const put = (next: FeatureState) => {
    const now = latest().features;
    setDraft(FEATURES.every((f) => next[f.id] === now[f.id]) ? null : next);
  };
  const press = (id: FeatureId) => {
    setLead(id);
    const next = toggleFeature(draft, id, !draft[id]);
    if (draft[id])
      setTook({ ...took, [id]: dependents(id).filter((x) => draft[x]) });
    else for (const x of took[id] ?? []) next[x] = true;
    put(next);
  };
  /* The same function every time, so a press redraws the rows it changes and no others. */
  const act = useRef(press);
  useLayoutEffect(() => {
    act.current = press;
  });
  const onPress = useCallback((id: FeatureId) => act.current(id), []);
  const row = (id: FeatureId, other?: FeatureId, second?: boolean) => (
    <Row
      id={id}
      other={other}
      second={second}
      is={draft[id]}
      was={saved[id]}
      otherIs={other ? draft[other] : false}
      follows={lead === other}
      near={near === other}
      onNear={setNear}
      onPress={onPress}
    />
  );
  return (
    <div className="st-features">
      <header className="st-features-top st-in">
        <div>
          <h2>
            <Rolls>{w.features.on(on, FEATURES.length)}</Rolls>
          </h2>
          <p>{off.length ? `${w.features.offList}: ${names(off)}` : null}</p>
        </div>
        {off.length ? (
          <button
            type="button"
            className="st-btn"
            onClick={(e) => {
              land(e.currentTarget);
              setLead(null);
              put(defaultFeatureState());
            }}
          >
            <Power size={16} aria-hidden />
            {w.features.allBack}
          </button>
        ) : null}
      </header>
      <div className="st-features-grid">
        {COLUMNS.map((g) => (
          <section key={g.id} aria-labelledby={`st-fg-${g.id}`}>
            <h3 id={`st-fg-${g.id}`}>{w.features.groups[g.id]}</h3>
            <ul>
              {g.has.map((spot) =>
                typeof spot === 'string' ? (
                  <li key={spot}>{row(spot)}</li>
                ) : (
                  <li
                    key={spot[0]}
                    className="st-pair"
                    data-first={draft[spot[0]] || undefined}
                    data-second={draft[spot[1]] || undefined}
                  >
                    {row(spot[0], spot[1])}
                    {row(spot[1], spot[0], true)}
                  </li>
                ),
              )}
            </ul>
          </section>
        ))}
      </div>
      <SaveDock
        n={changed.length}
        what={changed.length < 3 ? names(changed.map((f) => f.id)) : undefined}
        onUndo={() => {
          setTheirs(false);
          setLead(null);
          setDraft(null);
        }}
        onSave={async () => {
          const got = await commit(() =>
            saveFeaturesAction(model.id, draft, saved),
          );
          setTheirs(got === 'changed');
          if (got === 'ok') setDraft(null);
          /* What was switched here stays switched; everything else is as somebody else left it. */
          if (got === 'changed')
            put({
              ...latest().features,
              ...Object.fromEntries(changed.map((f) => [f.id, draft[f.id]])),
            });
          return got;
        }}
      >
        {theirs ? <p role="alert">{w.save.theirs}</p> : null}
      </SaveDock>
    </div>
  );
}

const Row = memo(function Row({
  id,
  other,
  second,
  is,
  was,
  otherIs,
  follows,
  near,
  onNear,
  onPress,
}: {
  id: FeatureId;
  /** The other half of its pair, and whether this is the half that depends. */
  other?: FeatureId;
  second?: boolean;
  is: boolean;
  was: boolean;
  otherIs: boolean;
  /** The other half was just pressed. */
  follows: boolean;
  /** The other half is under the pointer. */
  near: boolean;
  onNear: (id: FeatureId | null) => void;
  onPress: (id: FeatureId) => void;
}) {
  const { w, locale } = useStudio();
  const m = more(locale).features;
  const f = of(id);
  const c = f.copy[locale];
  const Icon = FEATURE_ICON[id];
  const moved = is !== was;
  const mate = other ? of(other).copy[locale].name : '';
  /* Before a press: pointing at the first says the second goes too; pointing at the second says it wakes the first. */
  const pulled =
    Boolean(other) && near && is === otherIs && is === Boolean(second);
  const sub = pulled
    ? is
      ? m.pulls
      : m.brings
    : moved
      ? is
        ? w.features.turnsOn
        : w.features.turnsOff
      : second
        ? m.needs(mate)
        : null;
  /* Words stay while their line closes. */
  const [kept, setKept] = useState(sub);
  if (sub && sub !== kept) setKept(sub);
  const then = is ? w.features.backOn : c.whenOff;
  const needs = prerequisites(id);
  const carries = dependents(id);
  return (
    <div
      className="st-feature"
      data-on={is || undefined}
      data-moved={moved || undefined}
      data-pulled={pulled || undefined}
      data-follows={follows || undefined}
    >
      <span className="st-feature-icon" aria-hidden>
        <Icon size={20} />
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={is}
        aria-describedby={`st-f-${id}`}
        onPointerEnter={(e) => e.pointerType === 'mouse' && onNear(id)}
        onPointerLeave={() => onNear(null)}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && onNear(id)}
        onBlur={() => onNear(null)}
        onClick={() => onPress(id)}
      >
        <span>
          <b>{c.name}</b>
          <span className="st-sub" data-show={sub ? '' : undefined}>
            <small id={`st-f-${id}`} data-news={moved || pulled || undefined}>
              {sub ?? kept}
            </small>
          </span>
        </span>
        <Toggle on={is} />
      </button>
      <Note label={w.features.about(c.name)}>
        <h3>{c.name}</h3>
        <p>{c.body}</p>
        <div>
          <h4>{w.features.whenOff}</h4>
          <p>{c.whenOff}</p>
        </div>
        {needs.length ? (
          <div>
            <h4>{w.features.needs}</h4>
            <p>{needs.map((x) => of(x).copy[locale].name).join(', ')}</p>
          </div>
        ) : null}
        {carries.length ? (
          <div>
            <h4>{w.features.carries}</h4>
            <p>{carries.map((x) => of(x).copy[locale].name).join(', ')}</p>
          </div>
        ) : null}
      </Note>
      <div className="st-then" data-show={moved || undefined} inert={!moved}>
        <div>
          <p>{then}</p>
        </div>
      </div>
    </div>
  );
});
