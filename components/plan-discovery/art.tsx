/* The drawings both directions share: foods, the hours of a day, and what a goal does to a body's weight. */
import {
  Apple,
  Banana,
  Bean,
  Beef,
  Candy,
  Carrot,
  Cherry,
  Citrus,
  Cookie,
  CookingPot,
  Croissant,
  Droplets,
  Drumstick,
  Dumbbell,
  EggFried,
  Fish,
  LeafyGreen,
  Milk,
  MoonStar,
  Nut,
  Salad,
  Sandwich,
  Shrimp,
  Soup,
  Sun,
  Sunrise,
  Sunset,
  UtensilsCrossed,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import type { FoodFact, Goal, Plate } from '../../lib/plan-discovery/types';

const FOODS: [RegExp, LucideIcon][] = [
  [/(^|\s)بيض(?!\p{L})|egg/iu, EggFried],
  [/فراخ|دجاج|chicken|ديك|تركي|turkey/i, Drumstick],
  [/جمبري|shrimp/i, Shrimp],
  [/تونة|بلطي|سمك|tuna|tilapia|fish/i, Fish],
  [/لحم|كفتة|كبدة|ستيك|beef|steak|kofta|liver|mince/i, Beef],
  [/زبدة فول|سوداني|لوز|مكسرات|peanut|almond|nut/i, Nut],
  [/فول|عدس|foul|lentil|bean/i, Bean],
  [/رايس كيك|rice cake/i, Cookie],
  [/رز|أرز|كشري|rice|koshari/i, CookingPot],
  [/مكرون|باستا|pasta/i, Soup],
  [/شوفان|oat/i, Wheat],
  [/توست|toast/i, Sandwich],
  [/عيش|bread|baladi/i, Croissant],
  [/لبن|زبادي|واي|جبن|قريش|milk|yogurt|whey|cheese|quraish|feta/i, Milk],
  [/موز|banana/i, Banana],
  [/تفاح|apple/i, Apple],
  [/برتقا[لن]|orange/i, Citrus],
  [/فراولة|تمر|بلح|strawberry|date/i, Cherry],
  [/بطاط|potato/i, Carrot],
  [/ملوخية|فاصوليا|molokhia|green/i, LeafyGreen],
  [/سلطة|خضار|خيار|طماطم|salad|vegetable|cucumber|tomato/i, Salad],
  [/زيت|oil/i, Droplets],
  [/عسل|honey/i, Candy],
];
export function FoodGlyph({
  food,
  size = 18,
}: {
  food: Pick<FoodFact, 'ar' | 'en'> | string | undefined;
  size?: number;
}) {
  const text =
    typeof food === 'string' ? food : food ? `${food.ar} ${food.en}` : '';
  const Icon = FOODS.find(([test]) => test.test(text))?.[1] ?? UtensilsCrossed;
  return <Icon size={size} strokeWidth={1.8} aria-hidden />;
}

export type Hour = 'dawn' | 'light' | 'noon' | 'train' | 'dusk' | 'night';
/** A meal's place in the day. A snack after dinner belongs to the night, not to the morning. */
export function hourOf(
  plates: readonly Pick<Plate, 'slot'>[],
  index: number,
): Hour {
  const { slot } = plates[index]!;
  if (slot === 'breakfast') return 'dawn';
  if (slot === 'lunch') return 'noon';
  if (slot === 'training') return 'train';
  if (slot === 'dinner') return 'dusk';
  if (slot === 'suhoor') return 'night';
  return plates.slice(0, index).some((p) => p.slot === 'dinner')
    ? 'night'
    : 'light';
}
const HOURS: Record<Hour, LucideIcon> = {
  dawn: Sunrise,
  light: Apple,
  noon: Sun,
  train: Dumbbell,
  dusk: Sunset,
  night: MoonStar,
};
export function HourGlyph({ hour, size = 18 }: { hour: Hour; size?: number }) {
  const Icon = HOURS[hour];
  return <Icon size={size} strokeWidth={1.9} aria-hidden />;
}

/** Weight over time: down, up, level, or level while the inside changes. Reads the same in both directions. */
export function GoalGlyph({
  goal,
  size = 18,
}: {
  goal: Goal | null;
  size?: number;
}) {
  return (
    <svg
      className="nt-goal"
      data-goal={goal ?? 'none'}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {goal === 'cut' && (
        <>
          <path pathLength={1} d="M3 6c5 0 6 11 13.5 11.6" />
          <circle cx="19.5" cy="17.7" r="2" fill="currentColor" stroke="none" />
        </>
      )}
      {goal === 'bulk' && (
        <>
          <path pathLength={1} d="M3 18C8 18 9 7 16.5 6.4" />
          <circle cx="19.5" cy="6.3" r="2" fill="currentColor" stroke="none" />
        </>
      )}
      {goal === 'maintain' && (
        <>
          <path pathLength={1} d="M3 12h13" />
          <circle cx="19.5" cy="12" r="2" fill="currentColor" stroke="none" />
        </>
      )}
      {goal === 'recomp' && (
        <>
          <path pathLength={1} d="M3 7c6 0 7 10 14 10" />
          <path pathLength={1} d="M3 17C9 17 10 7 17 7" opacity={0.5} />
          <circle cx="19.5" cy="17" r="2" fill="currentColor" stroke="none" />
        </>
      )}
      {!goal && <circle cx="12" cy="12" r="6.5" strokeDasharray="1.5 4.3" />}
    </svg>
  );
}

/** The page's own sign in each direction, drawn from the page itself. */
export function DaySign() {
  return (
    <span className="nt-sign" data-sign="day" aria-hidden>
      <svg viewBox="0 0 56 56" width="56" height="56">
        <path
          d="M13 26a15 15 0 0 1 30 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          opacity=".42"
        />
        <circle
          className="nt-sign-sun"
          cx="28"
          cy="11"
          r="4.2"
          fill="currentColor"
        />
        <rect
          x="12"
          y="32"
          width="8"
          height="12"
          rx="3"
          fill="currentColor"
          opacity=".72"
        />
        <rect x="22" y="32" width="13" height="12" rx="3" fill="currentColor" />
        <rect
          x="37"
          y="32"
          width="7"
          height="12"
          rx="3"
          fill="currentColor"
          opacity=".5"
        />
      </svg>
    </span>
  );
}
export function MapSign() {
  return (
    <span className="nt-sign" data-sign="map" aria-hidden>
      <svg viewBox="0 0 56 56" width="56" height="56">
        <circle cx="17" cy="37" r="3.6" fill="currentColor" opacity=".45" />
        <circle cx="18" cy="21" r="2.8" fill="currentColor" opacity=".45" />
        <circle cx="40" cy="39" r="4.4" fill="currentColor" opacity=".45" />
        <circle
          cx="32"
          cy="24"
          r="10.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
        />
        <circle
          className="nt-sign-sun"
          cx="32"
          cy="24"
          r="4.4"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}
