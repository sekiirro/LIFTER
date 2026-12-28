'use client';

/** What is switched on in it. A feature that needs another hangs from it, so what goes together is seen before it is pressed. */
import {
  Bell,
  CalendarSync,
  ClipboardList,
  Compass,
  Dumbbell,
  HandCoins,
  Link2,
  Salad,
  Snowflake,
  TrendingUp,
  Trophy,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { Fragment, useState } from 'react';
import { FEATURES, type FeatureId } from '../../../lib/platform-owner/features';
import type { Sketch } from '../../../lib/platform-owner/directory';
import type { Set } from './edit';
import { useDay } from './store';

const ICON: Record<FeatureId, LucideIcon> = {
  registration_links: Link2,
  installments: HandCoins,
  freezes: Snowflake,
  refunds: Undo2,
  intake_forms: ClipboardList,
  nutrition_planner: Salad,
  workout_planner: Dumbbell,
  check_ins: CalendarSync,
  progress_tracking: TrendingUp,
  leaderboard: Trophy,
  client_tours: Compass,
};
const roots = FEATURES.filter(
  (f) =>
    !f.requires.length ||
    !f.requires.some((r) => FEATURES.some((x) => x.id === r)),
);
const kids = (id: FeatureId) => FEATURES.filter((f) => f.requires[0] === id);

export function Uses({ s, set }: { s: Sketch; set: Set }) {
  const { locale, n } = useDay();
  const [why, setWhy] = useState('');
  const flip = (id: FeatureId) => {
    const on = s.off.includes(id);
    const f = FEATURES.find((x) => x.id === id)!;
    const along = on
      ? FEATURES.filter(
          (x) => f.requires.includes(x.id) && s.off.includes(x.id),
        )
      : FEATURES.filter(
          (x) => x.requires.includes(id) && !s.off.includes(x.id),
        );
    const ids = [id, ...along.map((x) => x.id)];
    set({
      off: on ? s.off.filter((x) => !ids.includes(x)) : [...s.off, ...ids],
    });
    setWhy(
      along.length
        ? on
          ? n.with(f.copy[locale].name, along[0]!.copy[locale].name)
          : n.with(along[0]!.copy[locale].name, f.copy[locale].name)
        : '',
    );
  };
  const one = (id: FeatureId) => {
    const I = ICON[id] ?? Bell;
    return (
      <button
        type="button"
        role="switch"
        aria-checked={!s.off.includes(id)}
        title={FEATURES.find((f) => f.id === id)!.copy[locale].body}
        onClick={() => flip(id)}
      >
        <I size={18} strokeWidth={2} aria-hidden />
        <span>{FEATURES.find((f) => f.id === id)!.copy[locale].name}</span>
      </button>
    );
  };
  return (
    <>
      <div className="dl-uses">
        {roots
          .filter((f) => kids(f.id).length)
          .map((f) => (
            <div key={f.id}>
              {one(f.id)}
              {kids(f.id).map((k) => (
                <span key={k.id} data-off={s.off.includes(k.id) || undefined}>
                  <svg width="22" height="30" viewBox="0 0 22 30" aria-hidden>
                    <path d="M3 0v12q0 8 8 8h11" />
                  </svg>
                  {one(k.id)}
                </span>
              ))}
            </div>
          ))}
        <div data-alone>
          {roots
            .filter((f) => !kids(f.id).length)
            .map((f) => (
              <Fragment key={f.id}>{one(f.id)}</Fragment>
            ))}
        </div>
      </div>
      <p className="dl-hint" role="status">
        {why}
      </p>
    </>
  );
}
