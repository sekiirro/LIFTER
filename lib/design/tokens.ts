/**
 * Typed facade over the canonical token source (design-system/tokens.source.mjs).
 * It exists for code that needs concrete hex values at runtime (brand derivation,
 * the login shader, charts/canvas). CSS consumers use the generated variables.
 */
import * as source from '../../design-system/tokens.source.mjs';
import type { Hex } from './color';

export type SemanticTokens = { fg: Hex; bg: Hex; border: Hex };
export const printTokens = {
  bg: source.print.bg as Hex,
  text: source.print.text as Hex,
} as const;

/** Runtime palette values used by document brand and contrast calculations. */
export const documentColors = {
  black: '#000000',
  brandBlue: '#0071E3',
  teal: '#00A884',
  darkPaper: '#05070D',
  green: '#0F766E',
  nearBlack: '#111111',
  darkSlate: '#111827',
  testAccent: '#123456',
  forest: '#2F4A3F',
  violet: '#5B3CFF',
  purple: '#7C5CFF',
  red: '#E5484D',
  amber: '#F5A524',
  yellow: '#F5E663',
  parchment: '#F6F1E7',
  white: '#FFFFFF',
} as const satisfies Record<string, Hex>;

const h = (value: string) => value as Hex;
const sys = () => source.system;

function modeTokens(mode: 'light' | 'dark') {
  const s = source.semantic[mode];
  const t = source.tint[mode];
  const text = mode === 'light' ? 'textLight' : 'textDark';
  // Status pill = system colour at the tinted alpha over the base surface; text = AA variant.
  const pill = (name: keyof typeof source.system) => {
    const c = sys()[name][mode];
    const base = s.bg;
    const a = source.tintedAlpha[mode];
    const out = [1, 3, 5].map((i) =>
      Math.round(
        parseInt(c.slice(i, i + 2), 16) * a +
          parseInt(base.slice(i, i + 2), 16) * (1 - a),
      )
        .toString(16)
        .padStart(2, '0'),
    );
    return h('#' + out.join('').toUpperCase());
  };
  const status = (name: keyof typeof source.system): SemanticTokens => ({
    fg: h(sys()[name][text]),
    bg: pill(name),
    border: h(sys()[name][mode]),
  });
  return {
    bg: h(s.bg),
    card: h(s['bg-grouped-secondary']),
    cardRaised: h(s['bg-grouped-secondary']),
    surfaceSecondary: h(s['bg-secondary']),
    secondaryText: h(s.label),
    accentSurface: h(source.grays.gray5[mode]),
    accentText: h(s.label),
    border: h(s['separator-opaque']),
    borderStrong: h(source.grays.gray[mode]),
    text: h(s.label),
    textMuted: h(s['label-2-solid']),
    textDisabled: h(source.grays.gray[mode]),
    chart: {
      '1': h(source.system.blue[mode]),
      '2': h(source.system.green[mode]),
      '3': h(source.system.orange[mode]),
      '4': h(source.system.purple[mode]),
      '5': h(source.system.teal[mode]),
    },
    danger: h(t['destructive-fill']),
    dangerText: h(s['on-color']),
    inputBorder: h(s['separator-opaque']),
    success: status('green'),
    warning: status('yellow'),
    error: status('red'),
    info: status('blue'),
  };
}

export type ModeTokens = ReturnType<typeof modeTokens>;

/** Accent = Apple tint. `fill` is the AA-safe fill behind white text. */
export const lifterAccent = {
  fill: h(source.tint.light['tint-fill']),
  light: h(source.tint.light['tint-text']),
  dark: h(source.tint.dark['tint-text']),
  onFill: h(source.tint.light['on-tint']),
} as const;

export const modes = {
  light: modeTokens('light'),
  dark: modeTokens('dark'),
} as const;

export const scales = {
  radius: source.radius,
  space: source.space,
  motion: source.motion,
  touchMin: source.control.hit,
} as const;

export { source as canonical };

/*
 * Priorities palette, taken verbatim from the PO-approved Priorities prototype
 * (LIFTER-Priorities-Prototype.html). Text inks are darkened (light) or lightened (dark)
 * from the prototype to meet WCAG 2.2 AA on every surface they sit on (PO, 2026-12-12). Injected as --pr-* custom properties.
 */
const priorityLight = `color-scheme:light;--pr-bg:var(--workspace-canvas);--pr-panel:#fff;--pr-raised:#fff;--pr-field:#f3f3f5;--pr-field2:#ebebee;--pr-hover:rgba(0,0,0,.04);--pr-press:rgba(0,0,0,.07);--pr-sel:rgba(0,113,227,.07);--pr-line:rgba(0,0,0,.07);--pr-line2:rgba(0,0,0,.12);--pr-text:#1d1d1f;--pr-text2:#515156;--pr-text3:#636368;--pr-accent:#0071e3;--pr-accent-fill:#0071e3;--pr-accent-ink:#0062c4;--pr-on-accent:#fff;--pr-seg-bg:rgba(0,0,0,.055);--pr-seg-pill:#fff;--pr-seg-shadow:0 1px 2px rgba(0,0,0,.1),0 0 0 .5px rgba(0,0,0,.05);--pr-shadow-pop:0 12px 32px rgba(0,0,0,.13),0 0 0 .5px rgba(0,0,0,.1);--pr-shadow-card:0 1px 2px rgba(0,0,0,.035);--pr-backdrop:rgba(0,0,0,.22);--pr-skel:#ececef;--pr-skel2:#f6f6f8;--pr-good:#0aac23;--pr-good-ink:#0b7f22;--pr-good-soft:rgba(10,172,35,.1);--pr-warn:#d28e05;--pr-warn-ink:#946200;--pr-warn-soft:rgba(242,166,0,.14);--pr-bad:#dc3c3d;--pr-bad-ink:#b3261f;--pr-bad-soft:rgba(220,60,61,.09);--pr-tile-n:#f0f0f3;--pr-new-tint:rgba(0,113,227,.1);--pr-row-hover:rgba(0,0,0,.028);--pr-ci:#00a888;--pr-ci-soft:rgba(0,168,136,.11);--pr-ci-ink:#00806a;--pr-reg:#257de0;--pr-reg-soft:rgba(37,125,224,.1);--pr-reg-ink:#1f69bd;--pr-sub:#b0569e;--pr-sub-soft:rgba(176,86,158,.1);--pr-sub-ink:#94457f;--pr-plan:#6e6e73;--pr-plan-ink:#48484d;--pr-food:#c26b1e;--pr-food-soft:rgba(194,107,30,.11);--pr-food-ink:#9c5414;`;
const priorityDark = `color-scheme:dark;--pr-bg:var(--workspace-canvas);--pr-panel:#161618;--pr-raised:#1d1d20;--pr-field:#242427;--pr-field2:#2c2c30;--pr-hover:rgba(255,255,255,.045);--pr-press:rgba(255,255,255,.08);--pr-sel:rgba(10,132,255,.12);--pr-line:rgba(255,255,255,.07);--pr-line2:rgba(255,255,255,.13);--pr-text:#f5f5f7;--pr-text2:#b8b8bd;--pr-text3:#98989d;--pr-accent:#0a84ff;--pr-accent-fill:#0a6fe0;--pr-accent-ink:#4aa3ff;--pr-on-accent:#fff;--pr-seg-bg:rgba(255,255,255,.065);--pr-seg-pill:#2e2e32;--pr-seg-shadow:0 1px 2px rgba(0,0,0,.45),0 0 0 .5px rgba(255,255,255,.08);--pr-shadow-pop:0 14px 36px rgba(0,0,0,.55),0 0 0 .5px rgba(255,255,255,.12);--pr-shadow-card:none;--pr-backdrop:rgba(0,0,0,.55);--pr-skel:#222225;--pr-skel2:#2a2a2e;--pr-good:#30c04f;--pr-good-ink:#5fd879;--pr-good-soft:rgba(48,192,79,.16);--pr-warn:#f2a600;--pr-warn-ink:#ffc14d;--pr-warn-soft:rgba(242,166,0,.16);--pr-bad:#eb6263;--pr-bad-ink:#ff8181;--pr-bad-soft:rgba(235,98,99,.17);--pr-tile-n:#26262a;--pr-new-tint:rgba(10,132,255,.16);--pr-row-hover:rgba(255,255,255,.03);--pr-ci:#00a888;--pr-ci-soft:rgba(0,168,136,.17);--pr-ci-ink:#2fd1b0;--pr-reg:#338ced;--pr-reg-soft:rgba(51,140,237,.18);--pr-reg-ink:#6aaef5;--pr-sub:#bd63ad;--pr-sub-soft:rgba(189,99,173,.18);--pr-sub-ink:#d98cca;--pr-plan:#a1a1a6;--pr-plan-ink:#c7c7cc;--pr-food:#e08a3c;--pr-food-soft:rgba(224,138,60,.17);--pr-food-ink:#f0a868;`;
export const PRIORITY_THEME_CSS = `:root{${priorityLight}color-scheme:normal}:root[data-theme='dark']{${priorityDark}color-scheme:dark}@media (prefers-color-scheme:dark){:root:not([data-theme='light']){${priorityDark}}}`;
