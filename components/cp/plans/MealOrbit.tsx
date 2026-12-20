'use client';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ArrowDown, ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import NumberFlow from '@number-flow/react';
import { cpCopy } from '../../../lib/client-portal/copy';
import type { Locale } from '../../../lib/design/preferences';
import type { DayView, MealView } from '../../../lib/client-portal/nutrition';
import { localizeUiDigits } from '../../../lib/i18n/format-digits';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import { macroShares } from '../core/macro-shares';
import type { createScene } from './plate-scene';
import styles from './MealOrbit.module.css';

const atlas = '/client-portal/plates.webp';
const captions = {
  en: {
    meal: 'Meal',
    previous: 'Previous meal',
    next: 'Next meal',
    view: 'View ingredients',
    ofDay: 'of daily calories',
    select: 'Choose a meal',
    illustration: 'Serving suggestion',
  },
  ar: {
    meal: 'وجبة',
    previous: 'الوجبة السابقة',
    next: 'الوجبة التالية',
    view: 'عرض المكونات',
    ofDay: 'من سعرات اليوم',
    select: 'اختار الوجبة',
    illustration: 'صورة توضيحية',
  },
};
const nutrients = ['protein', 'carbs', 'fat'] as const;

// Use the published names first. A photo is illustrative, never a prescription.
function artwork(meal: MealView, i: number) {
  const names = meal.items
    .map((item) => item.options[item.selected]?.name.en)
    .join(' ');
  if (/salmon|fish|tuna/i.test(names)) return 2;
  if (/chicken|poultry/i.test(names)) return 1;
  if (/\b(eggs?|oats?|oatmeal)\b/i.test(names)) return 0;
  if (/yog(h?u)rt|berr(y|ies)/i.test(names)) return 3;
  const title = meal.name.en + ' ' + meal.name.ar;
  if (/breakfast|فطار|إفطار/.test(title.toLowerCase())) return 0;
  if (/lunch|غداء/i.test(title)) return 1;
  if (/dinner|عشاء/i.test(title)) return 2;
  if (/snack|سناك/i.test(title)) return 3;
  return i % 4;
}

function Plate({ art, direction }: { art: number; direction: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createScene>>(undefined);
  const [ready, setReady] = useState(false);
  const reduced = usePrefersReducedMotion();
  const initial = useRef(art);
  useEffect(() => {
    if (reduced || !canvas.current) return;
    const surface = canvas.current;
    let cancelled = false;
    const image = new Image();
    image.src = atlas;
    Promise.all([import('./plate-scene'), image.decode()])
      .then(([module]) => {
        if (cancelled) return;
        scene.current = module.createScene(
          surface,
          image,
          initial.current,
          setReady,
        );
      })
      .catch(() => {
        if (!cancelled) setReady(false);
      });
    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = undefined;
    };
  }, [reduced]);
  useEffect(() => {
    initial.current = art;
    scene.current?.select(art, direction);
  }, [art, direction]);
  return (
    <div
      className={styles.plate}
      aria-hidden="true"
      onPointerMove={(event) => {
        if (event.pointerType !== 'mouse') return;
        const r = event.currentTarget.getBoundingClientRect();
        scene.current?.tilt(
          (2 * (event.clientX - r.x)) / r.width - 1,
          (2 * (event.clientY - r.y)) / r.height - 1,
        );
      }}
      onPointerLeave={() => scene.current?.tilt(0, 0)}
    >
      {(!ready || reduced) && (
        <span key={art} data-art={art} className={styles.photo} />
      )}
      {!reduced && (
        <canvas ref={canvas} className={styles.canvas} hidden={!ready} />
      )}
    </div>
  );
}

export function MealOrbit({
  day,
  locale,
  selection,
  onSelect,
  panel,
  onOpen,
}: {
  day: DayView;
  locale: Locale;
  selection: { index: number; sign: number };
  onSelect: (next: { index: number; sign: number }) => void;
  panel: ReactNode;
  onOpen: () => void;
}) {
  const index = Math.min(selection.index, day.meals.length - 1);
  const meal = day.meals[index];
  const reduced = usePrefersReducedMotion();
  const start = useRef<{ x: number; y: number } | null>(null);
  const thumbs = useRef<(HTMLButtonElement | null)[]>([]);
  if (!meal) return null;
  const ar = locale === 'ar',
    sign = ar ? -1 : 1;
  const copy = captions[locale],
    t = cpCopy(locale);
  const digits = (v: string) => localizeUiDigits(v, locale);
  const count = day.meals.length;
  const title = (m: MealView) => m.name[locale] || m.name[ar ? 'en' : 'ar'];
  const art = artwork(meal, index);
  const m = meal.macros;
  const split = m ? macroShares(m) : null;
  const total = Number(day.macros?.kcal);
  const portion =
    m && total > 0 ? Math.round((Number(m.kcal) * 100) / total) : 0;
  const Prev = ar ? ChevronRight : ChevronLeft,
    Next = ar ? ChevronLeft : ChevronRight;
  function select(to: number, focus = false) {
    const i = (to + count) % count;
    onSelect({ index: i, sign: Math.sign(to - index) * sign });
    const button = thumbs.current[i];
    if (focus) button?.focus({ preventScroll: true });
    const rail = button?.parentElement;
    if (button && rail && rail.scrollWidth > rail.clientWidth) {
      const a = button.getBoundingClientRect(),
        b = rail.getBoundingClientRect();
      rail.scrollBy({
        left: a.x + a.width / 2 - b.x - b.width / 2,
        behavior: reduced ? 'instant' : 'smooth',
      });
    }
  }
  function onKey(e: KeyboardEvent) {
    const to =
      e.key === 'ArrowRight'
        ? index + sign
        : e.key === 'ArrowLeft'
          ? index - sign
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? count - 1
              : null;
    if (to !== null) {
      e.preventDefault();
      select(to, true);
    }
  }
  return (
    <section
      className={styles.orbit}
      data-art={art}
      data-feature-meal={art}
      aria-label={copy.select}
      onPointerDown={(e) => {
        start.current = null;
        if (
          e.isPrimary &&
          !(e.target as HTMLElement).closest(
            'button,aside,a,input,textarea,select',
          )
        )
          start.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerCancel={() => {
        start.current = null;
      }}
      onPointerUp={(e) => {
        const from = start.current;
        start.current = null;
        if (!from || count < 2) return;
        const dx = e.clientX - from.x,
          dy = e.clientY - from.y;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4)
          select(index - Math.sign(dx) * sign);
      }}
    >
      <svg
        className={styles.ribbon}
        viewBox="0 0 1200 500"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d="M-80 340 C310 492 580 124 894 167 S1150 275 1300 81 L1300 266 C1173 472 912 213 681 310 S240 476 -80 434 Z" />
        <path
          d="M-80 316 C310 468 580 100 894 143 S1150 251 1300 57"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
      </svg>
      <div className={styles.visual}>
        <Plate art={art} direction={selection.sign} />
        {portion > 0 && portion <= 100 && (
          <div className={styles.share}>
            <strong>{digits(String(portion))}%</strong>
            <span>{copy.ofDay}</span>
          </div>
        )}
        <span className={styles.caption}>{copy.illustration}</span>
      </div>
      <div className={styles.content}>
        <div className={styles.counter}>
          <i aria-hidden="true" />
          {copy.meal}{' '}
          <bdi dir="ltr">
            {digits(String(index + 1).padStart(2, '0'))} /{' '}
            {digits(String(count).padStart(2, '0'))}
          </bdi>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <h2 className={styles.title} key={meal.id}>
            <bdi>{title(meal)}</bdi>
          </h2>
          {m && (
            <div className={styles.calories}>
              <Flame aria-hidden="true" size={23} />
              {Number.isFinite(Number(m.kcal)) ? (
                <NumberFlow
                  value={Number(m.kcal)}
                  locales="en-US"
                  format={{ useGrouping: false, maximumFractionDigits: 1 }}
                  respectMotionPreference
                />
              ) : (
                digits(m.kcal)
              )}
              <span>{t('today.macro.kcal')}</span>
            </div>
          )}
        </div>
        {m && (
          <dl className={styles.nutrients}>
            {nutrients.map((k) => (
              <div key={k} data-key={k}>
                <dt>{t(`today.macro.${k}`)}</dt>
                <dd>
                  {digits(t('today.macro.gram', { n: m[k] }))}
                  {split && (
                    <span className={styles.line} aria-hidden="true">
                      <span style={{ transform: 'scaleX(' + split[k] + ')' }} />
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <button
          type="button"
          className={styles.jump}
          aria-haspopup="dialog"
          onClick={onOpen}
        >
          {copy.view}
          <ArrowDown size={17} aria-hidden="true" />
        </button>
      </div>
      {count > 1 && (
        <div className={styles.controls} onKeyDown={onKey}>
          <button
            type="button"
            aria-label={copy.previous}
            onClick={() => select(index - 1)}
          >
            <Prev aria-hidden="true" />
          </button>
          <div className={styles.rail} role="group" aria-label={copy.select}>
            {day.meals.map((entry, i) => (
              <button
                type="button"
                key={entry.id}
                ref={(el) => {
                  thumbs.current[i] = el;
                }}
                aria-pressed={i === index}
                onClick={() => select(i)}
              >
                <span
                  aria-hidden="true"
                  className={styles.photo}
                  data-art={artwork(entry, i)}
                />
                <bdi>{title(entry)}</bdi>
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={copy.next}
            onClick={() => select(index + 1)}
          >
            <Next aria-hidden="true" />
          </button>
        </div>
      )}
      {panel && <aside className={styles.detail}>{panel}</aside>}
    </section>
  );
}
