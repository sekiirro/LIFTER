'use client';

/*
 * Live theme preview (P6-2): a miniature of the client portal home rendered with the draft brand,
 * in light/dark × desktop/phone. Uses the scoped theme hook (`data-scope-theme`) so the preview
 * switches mode without touching the page, and deriveBrand() so the fill/text/ring values are the
 * same contrast-safe colours the real BrandScope would publish. Never mutates anything.
 */
import {
  Dumbbell,
  Flame,
  House,
  LineChart,
  ListChecks,
  User,
  Utensils,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { deriveBrand } from '../../../lib/design/color';
import type { PoCopy } from '../../../lib/platform-owner/copy';
import {
  CORNER_RADIUS,
  SURFACE_TINT,
  type CornerStyle,
  type SurfaceTone,
} from '../../../lib/platform-owner/themes';

export function ThemePreview({
  color,
  mode,
  device,
  corners,
  surface,
  t,
  dir,
  mascotSrc,
}: {
  color: string;
  mode: 'light' | 'dark';
  device: 'desktop' | 'phone';
  corners: CornerStyle;
  surface: SurfaceTone;
  t: PoCopy;
  dir: 'ltr' | 'rtl';
  mascotSrc: string;
}) {
  const brand = deriveBrand(color)[mode];
  const radius = CORNER_RADIUS[corners];
  const style = {
    '--pv-fill': brand.fill,
    '--pv-on-fill': brand.onFill,
    '--pv-text': brand.text,
    '--pv-ring': brand.ring,
    '--pv-bg': SURFACE_TINT[surface][mode],
    '--pv-radius': `${radius}px`,
  } as CSSProperties;
  const tabs = [
    { icon: House, label: t.pvHome, active: true },
    { icon: ListChecks, label: t.pvPlan },
    { icon: LineChart, label: t.pvProgress },
    { icon: User, label: t.pvMe },
  ];
  return (
    <div
      className="po-pv"
      data-scope-theme={mode}
      data-device={device}
      style={style}
      dir={dir}
      aria-hidden
    >
      {device === 'desktop' ? (
        <aside className="po-pv-side">
          <span className="po-pv-logo" />
          {tabs.map((tab) => (
            <span
              key={tab.label}
              className="po-pv-nav"
              data-active={tab.active || undefined}
            >
              <tab.icon size={14} />
              {tab.label}
            </span>
          ))}
        </aside>
      ) : null}
      <div className="po-pv-main">
        <div className="po-pv-hello">
          <div className="min-w-0">
            <p className="po-pv-eyebrow">{t.pvToday}</p>
            <p className="po-pv-title">{t.pvHello}</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- static public asset in a decorative mock */}
          <img src={mascotSrc} alt="" className="po-pv-mascot" />
        </div>
        <div className="po-pv-card">
          <span className="po-pv-icon">
            <Dumbbell size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="po-pv-card-title">{t.pvWorkout}</p>
            <span className="po-pv-bar">
              <span />
            </span>
          </div>
        </div>
        <button type="button" tabIndex={-1} className="po-pv-cta">
          {t.pvStart}
        </button>
        <div className="po-pv-stats">
          <div className="po-pv-stat">
            <Utensils size={14} className="po-pv-accent" />
            <span className="po-pv-num">3/4</span>
            <span className="po-pv-cap">{t.pvMeals}</span>
          </div>
          <div className="po-pv-stat">
            <Flame size={14} className="po-pv-accent" />
            <span className="po-pv-num">6</span>
            <span className="po-pv-cap">{t.pvStreak}</span>
          </div>
        </div>
        {device === 'phone' ? (
          <nav className="po-pv-tabs">
            {tabs.map((tab) => (
              <span key={tab.label} data-active={tab.active || undefined}>
                <tab.icon size={15} />
                {tab.label}
              </span>
            ))}
          </nav>
        ) : null}
      </div>
    </div>
  );
}
