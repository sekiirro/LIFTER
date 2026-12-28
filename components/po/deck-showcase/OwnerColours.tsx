'use client';

/**
 * The workspace's one colour at work (CONTRACT.md, "Colour"): the lit surface, an area, amounts that can be picked, a
 * light behind one thing, words, and a warning that keeps its own colour. Invented numbers. Copy the ways, not the page.
 */
import { TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDeckContext } from '../deck/context';

const PACKAGES = [
  ['Elite Coaching', 412],
  ['Strength 12 Weeks', 318],
  ['Fat Loss', 236],
  ['Nutrition Only', 151],
  ['Starter', 83],
] as const;
const WEEKS = [18, 26, 22, 34, 31, 45, 52, 47, 63];
const line = WEEKS.map((v, i) => `${i * 40},${84 - v}`).join(' ');

/** True once it has been seen, and from then on: a chart below the fold waits for its reader, then stays drawn. */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        setSeen(true);
        watch.disconnect();
      },
      { threshold: 0.35 },
    );
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, seen] as const;
}

export function OwnerColours() {
  const { ws, plan, key, locale, arrival } = useDeckContext()!;
  const ar = locale === 'ar';
  const [on, setOn] = useState<number | null>(null);
  const [mix, mixSeen] = useSeen<HTMLUListElement>();
  const [area, areaSeen] = useSeen<HTMLElement>();
  const all = PACKAGES.reduce((n, [, v]) => n + v, 0);
  const said = PACKAGES[on ?? 0]!;
  return (
    <main
      className="osp osp-colours"
      data-sample-ws={ws?.id}
      /* After a switch the person is already here: the page is drawn, not presented again. */
      data-arrival={arrival}
    >
      <h1>{plan.label(key, locale)}</h1>
      <p className="osp-note">
        {ar
          ? 'لون واحد من المساحة، بكل درجاته. أرقام مش حقيقية'
          : 'One workspace colour in all its strengths. Invented numbers'}
      </p>
      <section className="osp-lit">
        <span>{ar ? 'اتدفع في ديسمبر' : 'Paid in December'}</span>
        <strong>
          <bdi>1,284,500</bdi> {ar ? 'ج.م' : 'EGP'}
        </strong>
        <svg viewBox="0 0 320 90" aria-hidden preserveAspectRatio="none">
          <polyline points={line} />
        </svg>
      </section>
      <ul
        className="osp-mix"
        ref={mix}
        data-seen={mixSeen || undefined}
        data-picked={on !== null || undefined}
      >
        {PACKAGES.map(([name, n], i) => (
          <li key={name}>
            <button
              type="button"
              aria-pressed={on === i}
              onClick={() => setOn(on === i ? null : i)}
            >
              <bdi lang="en">{name}</bdi>
              <b>{n}</b>
              <i aria-hidden>
                <i
                  style={{
                    inlineSize: `${(n / PACKAGES[0][1]) * 100}%`,
                    background: `var(--gym-ramp-${5 - i})`,
                    transitionDelay: `${i * 40}ms`,
                  }}
                />
              </i>
            </button>
          </li>
        ))}
      </ul>
      <p className="osp-said" aria-live="polite">
        <bdi>{said[0]}</bdi>: <b>{Math.round((said[1] / all) * 100)}%</b>
      </p>
      <p className="osp-late">
        <TriangleAlert size={18} aria-hidden />
        {ar
          ? 'متأخر 3 أيام: اللون هنا ثابت في كل مساحة'
          : '3 days late: this colour is the same in every workspace'}
      </p>
      <button type="button" className="osp-do">
        {ar ? 'زرار بلون المساحة' : 'A button in the workspace colour'}
      </button>
      <section
        className="osp-area"
        ref={area}
        data-seen={areaSeen || undefined}
        aria-label={ar ? 'عملاء جداد كل أسبوع' : 'New clients each week'}
      >
        <h2>{ar ? 'عملاء جداد كل أسبوع' : 'New clients each week'}</h2>
        <svg viewBox="0 0 320 90" aria-hidden preserveAspectRatio="none">
          <defs>
            <linearGradient id="osp-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--gym-glow)" stopOpacity="0.5" />
              <stop offset="1" stopColor="var(--gym-glow)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={`0,90 ${line} 320,90`} fill="url(#osp-area)" />
          <polyline points={line} />
        </svg>
        <span className="osp-now">
          <b>63</b>
        </span>
      </section>
    </main>
  );
}
