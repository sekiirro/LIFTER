/**
 * LIFTER canonical design tokens (S91 W0-S1). SINGLE SOURCE OF TRUTH.
 *
 * Everything else is generated from this file by `scripts/generate-design-tokens.mjs`:
 *   app/design/tokens.css           CSS variables (light + dark, type scale, motion)
 *   app/design/tailwind-theme.css   Tailwind v4 `@theme inline` mapping
 *   app/design/shadcn-theme.css     shadcn variable contract
 *   app/design/legacy-aliases.css   TRANSITIONAL names for not-yet-rebuilt pages
 *   design-system/tokens.dtcg.json  DTCG (W3C design tokens) export
 *
 * Values were derived from the Apple Human Interface Guidelines. Design
 * authority in the Lab is docs/lifter-design-v5/. Glass and shaders are allowed
 * on a named surface with a static fallback.
 */

/* ---------------------------------------------------------------- colour */

/** Apple system colours: [light, dark] graphic values, then AA text variants. */
export const system = {
  red: {
    light: '#FF3B30',
    dark: '#FF453A',
    textLight: '#C20013',
    textDark: '#FF6961',
  },
  orange: {
    light: '#FF9500',
    dark: '#FF9F0A',
    textLight: '#9C4400',
    textDark: '#FFB340',
  },
  yellow: {
    light: '#FFCC00',
    dark: '#FFD60A',
    textLight: '#8A5A00',
    textDark: '#FFD426',
  },
  green: {
    light: '#34C759',
    dark: '#30D158',
    textLight: '#16692D',
    textDark: '#30DB5B',
  },
  mint: {
    light: '#00C7BE',
    dark: '#63E6E2',
    textLight: '#0A6F6A',
    textDark: '#63E6E2',
  },
  teal: {
    light: '#30B0C7',
    dark: '#40C8E0',
    textLight: '#00707F',
    textDark: '#5DE6FF',
  },
  cyan: {
    light: '#32ADE6',
    dark: '#64D2FF',
    textLight: '#0A6A99',
    textDark: '#70D7FF',
  },
  blue: {
    light: '#007AFF',
    dark: '#0A84FF',
    textLight: '#0058C8',
    textDark: '#409CFF',
  },
  indigo: {
    light: '#5856D6',
    dark: '#5E5CE6',
    textLight: '#3634A3',
    textDark: '#9A98FF',
  },
  purple: {
    light: '#AF52DE',
    dark: '#BF5AF2',
    textLight: '#8944AB',
    textDark: '#DA8FFF',
  },
  pink: {
    light: '#FF2D55',
    dark: '#FF375F',
    textLight: '#BE0D3C',
    textDark: '#FF6482',
  },
  brown: {
    light: '#A2845E',
    dark: '#AC8E68',
    textLight: '#7F6544',
    textDark: '#B59469',
  },
};

/** Exact client-portal artwork and material values, exposed as reusable tokens. */
export const clientPortal = {
  'cp-token-000': '#000',
  'cp-token-fff': '#fff',
  'cp-token-fff7e6': '#fff7e6',
  'cp-token-f9d78b': '#f9d78b',
  'cp-token-282011': '#282011',
  'cp-token-66583d': '#66583d',
  'cp-token-ae5305': '#ae5305',
  'cp-token-eaf4df': '#eaf4df',
  'cp-token-b5d894': '#b5d894',
  'cp-token-172c1e': '#172c1e',
  'cp-token-40573e': '#40573e',
  'cp-token-2f702e': '#2f702e',
  'cp-token-eeedff': '#eeedff',
  'cp-token-c5bdf2': '#c5bdf2',
  'cp-token-292142': '#292142',
  'cp-token-56516b': '#56516b',
  'cp-token-6142ae': '#6142ae',
  'cp-token-ffefec': '#ffefec',
  'cp-token-ffbbae': '#ffbbae',
  'cp-token-361c20': '#361c20',
  'cp-token-70444a': '#70444a',
  'cp-token-a73148': '#a73148',
  'cp-token-261f16': '#261f16',
  'cp-token-694722': '#694722',
  'cp-token-fff8ef': '#fff8ef',
  'cp-token-e6d7c0': '#e6d7c0',
  'cp-token-ffc574': '#ffc574',
  'cp-token-11271e': '#11271e',
  'cp-token-2c523a': '#2c523a',
  'cp-token-f2ffeb': '#f2ffeb',
  'cp-token-c6dfca': '#c6dfca',
  'cp-token-b7f298': '#b7f298',
  'cp-token-211f36': '#211f36',
  'cp-token-493f76': '#493f76',
  'cp-token-f6f3ff': '#f6f3ff',
  'cp-token-d3cce8': '#d3cce8',
  'cp-token-ccbbff': '#ccbbff',
  'cp-token-301e24': '#301e24',
  'cp-token-6b3343': '#6b3343',
  'cp-token-fff0ef': '#fff0ef',
  'cp-token-edc8ce': '#edc8ce',
  'cp-token-ffa99a': '#ffa99a',
  'cp-token-291b1130': '#291b1130',
  'cp-token-020915': '#020915',
  'cp-token-15100a': '#15100a',
  'cp-token-0b0b0c': '#0b0b0c',
  'cp-token-17171a': '#17171a',
  'cp-token-636366': '#636366',
  'cp-token-121214': '#121214',
  'cp-token-shadow-black-004': 'rgb(0 0 0 / 0.04)',
  'cp-token-shadow-black-012': 'rgb(0 0 0 / 0.12)',
  'cp-token-shadow-black-042': 'rgb(0 0 0 / 0.42)',
  'cp-token-shadow-black-035': 'rgb(0 0 0 / 0.35)',
  'cp-token-shadow-black-052': 'rgb(0 0 0 / 0.52)',
  'cp-token-shadow-black-022': 'rgb(0 0 0 / 0.22)',
  'cp-token-shadow-meal-19': 'rgb(49 30 8 / 0.19)',
  'cp-token-shadow-meal-13': 'rgb(49 30 8 / 0.13)',
  'cp-token-shadow-white-006': 'rgb(255 255 255 / 0.06)',
  'cp-token-shadow-black-020': 'rgb(0 0 0 / 0.2)',
  'cp-token-shadow-black-060': 'rgb(0 0 0 / 0.6)',
  'cp-token-shadow-black-025': 'rgb(0 0 0 / 0.25)',
  'cp-token-shadow-black-055': 'rgb(0 0 0 / 0.55)',
  'cp-token-shadow-black-080': 'rgb(0 0 0 / 0.8)',
  'cp-token-shadow-white-085': 'rgb(255 255 255 / 0.85)',
  'cp-token-shadow-white-0': 'rgb(255 255 255 / 0)',
  'cp-token-shadow-white-095': 'rgb(255 255 255 / 0.95)',
  'cp-token-shadow-white-075': 'rgb(255 255 255 / 0.75)',
  'cp-token-shadow-white-055': 'rgb(255 255 255 / 0.55)',
  'cp-token-shadow-white-080': 'rgb(255 255 255 / 0.8)',
  'cp-token-chef-mist-0': 'rgb(230 232 238 / 0)',
  'cp-token-chef-ink-075': 'rgb(58 56 60 / 0.75)',
  'cp-token-chef-ink-0': 'rgb(58 56 60 / 0)',
  'cp-token-chef-gold': '#ffd75e',
  'cp-token-chef-gold-glow': 'rgb(255 215 94 / 0.9)',
  'cp-token-chef-orange': '#ff8a2a',
  'cp-token-chef-orange-glow': 'rgb(255 120 30 / 0.85)',
  'cp-token-chef-gold-mist-055': 'rgb(255 214 120 / 0.55)',
  'cp-token-chef-gold-mist-0': 'rgb(255 214 120 / 0)',
  'cp-token-stage-a-dark':
    'color-mix(in oklab, var(--sys-orange) 22%, #121214)',
  'cp-token-today-hero-caption': 'color-mix(in srgb, white 82%, #020915)',
  'cp-token-meal-paper-soft-0-light': 'color-mix(in srgb, #fff7e6 76%, white)',
  'cp-token-meal-paper-soft-1-light': 'color-mix(in srgb, #eaf4df 76%, white)',
  'cp-token-meal-paper-soft-2-light': 'color-mix(in srgb, #eeedff 76%, white)',
  'cp-token-meal-paper-soft-3-light': 'color-mix(in srgb, #ffefec 76%, white)',
  'cp-token-meal-paper-soft-0-dark': 'color-mix(in srgb, #261f16 76%, white)',
  'cp-token-meal-paper-soft-1-dark': 'color-mix(in srgb, #11271e 76%, white)',
  'cp-token-meal-paper-soft-2-dark': 'color-mix(in srgb, #211f36 76%, white)',
  'cp-token-meal-paper-soft-3-dark': 'color-mix(in srgb, #301e24 76%, white)',
};

/** Apple system greys 1-6 (systemGray .. systemGray6). */
export const grays = {
  gray: { light: '#8E8E93', dark: '#8E8E93' },
  gray2: { light: '#AEAEB2', dark: '#636366' },
  gray3: { light: '#C7C7CC', dark: '#48484A' },
  gray4: { light: '#D1D1D6', dark: '#3A3A3C' },
  gray5: { light: '#E5E5EA', dark: '#2C2C2E' },
  gray6: { light: '#F2F2F7', dark: '#1C1C1E' },
};

/** Semantic (HIG) colours per mode. Values are colour strings. */
export const semantic = {
  light: {
    // Scoped palette of the approved Forms Studio reference.
    'forms-studio-bg': '#f5f5f7',
    'forms-studio-surface': '#fff',
    'forms-studio-inset': '#f3f3f6',
    'forms-studio-hover': 'rgb(0 0 20 / 4%)',
    'forms-studio-line': 'rgb(0 0 30 / 8%)',
    'forms-studio-text': '#1d1d1f',
    'forms-studio-muted': '#5e5e66',
    'forms-studio-accent': '#0a6cff',
    'forms-studio-link': '#0057d9',
    'forms-studio-selection': 'rgb(10 108 255 / 9%)',
    'forms-studio-warn': '#a35a00',
    'forms-studio-warn-bg': 'rgb(242 160 0 / 14%)',
    'forms-studio-success': '#1a7f37',
    'forms-studio-success-bg': 'rgb(26 127 55 / 10%)',
    'forms-studio-preview-surface': '#fff',
    bg: '#FFFFFF',
    'bg-secondary': '#F2F2F7',
    'bg-tertiary': '#FFFFFF',
    'bg-grouped': '#F2F2F7',
    'bg-grouped-secondary': '#FFFFFF',
    'bg-grouped-tertiary': '#F2F2F7',
    label: '#000000',
    'label-2': 'rgb(60 60 67 / 0.78)',
    'label-3': 'rgb(60 60 67 / 0.3)',
    'label-4': 'rgb(60 60 67 / 0.18)',
    // Opaque equivalents used for contrast proofs (label-2 composited on bg).
    'label-2-solid': '#6C6C70',
    fill: 'rgb(120 120 128 / 0.2)',
    'fill-2': 'rgb(120 120 128 / 0.16)',
    'fill-3': 'rgb(118 118 128 / 0.12)',
    'fill-4': 'rgb(116 116 128 / 0.08)',
    separator: 'rgb(60 60 67 / 0.29)',
    'separator-opaque': '#C6C6C8',
    overlay: 'rgb(0 0 0 / 0.4)',
    'on-color': '#FFFFFF',
  },
  dark: {
    // Scoped palette of the approved Forms Studio reference.
    'forms-studio-bg': '#0e0e10',
    'forms-studio-surface': '#1b1b1e',
    'forms-studio-inset': '#242428',
    'forms-studio-hover': 'rgb(255 255 255 / 5%)',
    'forms-studio-line': 'rgb(255 255 255 / 8%)',
    'forms-studio-text': '#f2f2f4',
    'forms-studio-muted': '#a8a8b0',
    'forms-studio-accent': '#3d8bff',
    'forms-studio-link': '#6aa6ff',
    'forms-studio-selection': 'rgb(61 139 255 / 14%)',
    'forms-studio-warn': '#ffb340',
    'forms-studio-warn-bg': 'rgb(255 179 64 / 14%)',
    'forms-studio-success': '#3ccf6a',
    'forms-studio-success-bg': 'rgb(60 207 106 / 13%)',
    'forms-studio-preview-surface': '#121214',
    bg: '#000000',
    'bg-secondary': '#1C1C1E',
    'bg-tertiary': '#2C2C2E',
    'bg-grouped': '#000000',
    'bg-grouped-secondary': '#1C1C1E',
    'bg-grouped-tertiary': '#2C2C2E',
    label: '#FFFFFF',
    'label-2': 'rgb(235 235 245 / 0.6)',
    'label-3': 'rgb(235 235 245 / 0.3)',
    'label-4': 'rgb(235 235 245 / 0.18)',
    'label-2-solid': '#98989D',
    fill: 'rgb(120 120 128 / 0.36)',
    'fill-2': 'rgb(120 120 128 / 0.32)',
    'fill-3': 'rgb(118 118 128 / 0.24)',
    'fill-4': 'rgb(118 118 128 / 0.18)',
    separator: 'rgb(84 84 88 / 0.6)',
    'separator-opaque': '#38383A',
    overlay: 'rgb(0 0 0 / 0.6)',
    'on-color': '#FFFFFF',
  },
};

/**
 * Tint (systemBlue). `tint` is the graphic/large-element colour; `tint-fill`
 * is the AA-safe fill behind white label text (filled buttons); `tint-text`
 * is the AA-safe link/plain-button text colour.
 */
export const tint = {
  light: {
    tint: '#007AFF',
    'tint-fill': '#0071E3',
    'tint-fill-hover': '#0066CC',
    'on-tint': '#FFFFFF',
    'tint-text': '#0058C8',
    'destructive-fill': '#D70015',
  },
  dark: {
    tint: '#0A84FF',
    'tint-fill': '#0A6FE0',
    'tint-fill-hover': '#0A64C8',
    'on-tint': '#FFFFFF',
    'tint-text': '#409CFF',
    'destructive-fill': '#D70015',
  },
};

/**
 * How strong a light of the page's own hue is on a surface, in three steps. A strength and not a colour, so it always
 * follows the workspace's `--tint-fill`: `color-mix(in oklab, var(--tint-fill) var(--light-lit), transparent)`.
 * Starting points taken from the approved Platform Owner pages: docs/lifter-design-v5/guides/surface-and-colour.md.
 */
export const light = {
  light: {
    /** A place that is only a little warmer than the page. */
    'light-faint': '8%',
    /** A card or panel that is lit. */
    'light-lit': '13%',
    /** The one that leads, or is being looked at. */
    'light-strong': '20%',
  },
  dark: {
    'light-faint': '9%',
    'light-lit': '15%',
    'light-strong': '22%',
  },
};

/**
 * Protein, carbs and fat: one colour each, the same on every page (owner-approved 2026-12-25). Ink, wheat and ice.
 * The plain name is the colour. `-soft` and `-deep` are the two ends of its gradient, only for bars and points that show
 * an amount. `-ink` is for words and numbers. Never for actions, states or decoration; the name of the macro stands
 * beside its colour. Reasons and measures: docs in the Food Library record, `labs-shared/MACROS.md`.
 */
export const macro = {
  light: {
    'macro-protein': '#3E469A',
    'macro-protein-soft': '#838BD5',
    'macro-protein-deep': '#202A6C',
    'macro-protein-ink': '#3E469A',
    'macro-carbs': '#DFAD3C',
    'macro-carbs-soft': '#F1DA8D',
    'macro-carbs-deep': '#C08319',
    'macro-carbs-ink': '#8A5A10',
    'macro-fat': '#1EA2BF',
    'macro-fat-soft': '#7FD3E4',
    'macro-fat-deep': '#116D8A',
    'macro-fat-ink': '#0F6A86',
  },
  dark: {
    'macro-protein': '#AAA9F6',
    'macro-protein-soft': '#D8D6FE',
    'macro-protein-deep': '#656BCB',
    'macro-protein-ink': '#C4C3FB',
    'macro-carbs': '#EFD186',
    'macro-carbs-soft': '#F9EFC6',
    'macro-carbs-deep': '#CB9740',
    'macro-carbs-ink': '#F3DDA0',
    'macro-fat': '#A8EBF9',
    'macro-fat-soft': '#DCF8FC',
    'macro-fat-deep': '#4CACCB',
    'macro-fat-ink': '#A8EBF9',
  },
};

/** Focus ring: 2px tint outline, 2px offset (HIG focus ring). */
export const focus = { width: 2, offset: 2 };

/** Tinted status fill opacity (pill background = colour at this alpha over bg). */
export const tintedAlpha = { light: 0.14, dark: 0.22 };

/**
 * Product-state mapping (status table). `colour` = key of `system`.
 * Used by the status pill, sparklines and the contrast gate.
 */
export const status = {
  active: { colour: 'green', meaning: 'Subscription active (> 72h remaining)' },
  pending: { colour: 'blue', meaning: 'Pending / awaiting review' },
  expiring: { colour: 'red', meaning: 'Expiring soon (<= 72h)' },
  expired: { colour: 'red', meaning: 'Subscription expired' },
  frozen: { colour: 'blue', meaning: 'Subscription frozen' },
  awaitingActivation: {
    colour: 'gray',
    meaning: 'Awaiting activation (neutral)',
  },
  packageHighest: { colour: 'green', meaning: 'Package tier: highest' },
  packageMiddle: { colour: 'blue', meaning: 'Package tier: middle' },
  packageLowest: { colour: 'purple', meaning: 'Package tier: lowest' },
  urgencyHigh: { colour: 'red', meaning: 'Urgency HIGH: overdue or <= 1 day' },
  urgencyMid: { colour: 'yellow', meaning: 'Urgency MID: > 1 to 3 days' },
  urgencyLow: { colour: 'green', meaning: 'Urgency LOW: > 3 days' },
};

/* ----------------------------------------------------------- typography */

/**
 * HIG text styles. Two scales:
 *  - `ios`   : iOS/iPadOS Dynamic Type "Large" (default). Applies below 1024px
 *              and on any coarse pointer: touch needs the larger sizes and the
 *              44 pt targets that go with them.
 *  - `macos` : macOS text styles. Applies at >= 1024px with a fine pointer:
 *              the density Apple uses for pointer-driven desktop apps.
 * Each entry: [size px, line-height px, tracking px, weight, emphasized weight].
 */
export const typeScale = {
  ios: {
    'large-title': [34, 41, 0.4, 400, 700],
    'title-1': [28, 34, 0.38, 400, 700],
    'title-2': [22, 28, -0.26, 400, 700],
    'title-3': [20, 25, -0.45, 400, 600],
    headline: [17, 22, -0.41, 600, 600],
    body: [17, 22, -0.41, 400, 600],
    callout: [16, 21, -0.32, 400, 600],
    subheadline: [15, 20, -0.24, 400, 600],
    footnote: [13, 18, -0.08, 400, 600],
    'caption-1': [12, 16, 0, 400, 500],
    'caption-2': [11, 13, 0.07, 400, 600],
  },
  macos: {
    'large-title': [26, 32, 0.22, 400, 700],
    'title-1': [22, 26, -0.26, 400, 700],
    'title-2': [17, 22, -0.43, 400, 700],
    'title-3': [15, 20, -0.23, 400, 600],
    headline: [13, 16, -0.08, 700, 700],
    body: [13, 16, -0.08, 400, 600],
    callout: [12, 15, 0, 400, 600],
    subheadline: [11, 14, 0.06, 400, 600],
    footnote: [10, 13, 0.12, 400, 600],
    'caption-1': [10, 13, 0.12, 400, 500],
    'caption-2': [10, 13, 0.12, 500, 600],
  },
};

/**
 * Arabic has its OWN metrics (SF Arabic): larger size, taller line, no
 * tracking (never letter-space Arabic), same weights per role. Never derived
 * from the EN row at runtime; each value is set here.
 */
export const typeScaleAr = {
  ios: {
    'large-title': [36, 52, 0, 400, 700],
    'title-1': [30, 44, 0, 400, 700],
    'title-2': [24, 36, 0, 400, 700],
    'title-3': [22, 32, 0, 400, 600],
    headline: [18, 28, 0, 600, 600],
    body: [18, 28, 0, 400, 600],
    callout: [17, 26, 0, 400, 600],
    subheadline: [16, 24, 0, 400, 600],
    footnote: [14, 22, 0, 400, 600],
    'caption-1': [13, 20, 0, 400, 500],
    'caption-2': [12, 18, 0, 400, 600],
  },
  macos: {
    'large-title': [28, 40, 0, 400, 700],
    'title-1': [24, 34, 0, 400, 700],
    'title-2': [19, 28, 0, 400, 700],
    'title-3': [17, 26, 0, 400, 600],
    headline: [14, 22, 0, 700, 700],
    body: [14, 22, 0, 400, 600],
    callout: [13, 20, 0, 400, 600],
    subheadline: [12, 18, 0, 400, 600],
    footnote: [11, 17, 0, 400, 600],
    'caption-1': [11, 17, 0, 400, 500],
    'caption-2': [11, 16, 0, 500, 600],
  },
};

export const fonts = {
  // Font files are in public/fonts/apple (lossless WOFF2). Metric-matched fallback
  // faces keep builds and cold loads stable without layout shift.
  latin:
    "'SF Pro', 'SF Pro Fallback', -apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', sans-serif",
  rounded:
    "'SF Pro Rounded', ui-rounded, 'SF Pro', 'SF Pro Fallback', -apple-system, system-ui, sans-serif",
  arabic:
    "'SF Arabic', 'SF Pro', 'SF Arabic Fallback Win', 'SF Arabic Fallback Linux', 'SF Pro Fallback', -apple-system, system-ui, 'Segoe UI', sans-serif",
  arabicRounded:
    "'SF Arabic Rounded', 'SF Arabic', 'SF Pro', 'SF Arabic Fallback Win', 'SF Arabic Fallback Linux', 'SF Pro Fallback', system-ui, sans-serif",
  mono: "'SF Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
};

/* ---------------------------------------------------- spacing and shape */

/** 4 pt grid. Index = step name. */
export const space = {
  0: 0,
  0.5: 2,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  7: 28,
  8: 32,
  9: 36,
  10: 40,
  11: 44,
  12: 48,
  16: 64,
};

/** Layout margins (HIG): compact 16, regular 20; max readable content width. */
export const layout = {
  marginCompact: 16,
  marginRegular: 20,
  readable: 672,
  content: 1280,
};

/** Corner radii. `continuous` uses `corner-shape: squircle` where supported. */
export const radius = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  '2xl': 16,
  '3xl': 20,
  sheet: 24,
  capsule: 9999,
};

/** Control sizes. Pointer = macOS-style heights; touch = 44 pt minimum hit target. */
export const control = {
  pointer: { sm: 24, md: 28, lg: 32, xl: 40 },
  touch: { sm: 44, md: 44, lg: 50, xl: 56 },
  hit: 44,
  icon: { sm: 14, md: 16, lg: 20, xl: 24 },
  toggle: {
    pointer: { width: 38, height: 22, thumb: 18, travel: 16 },
    touch: { width: 51, height: 31, thumb: 27, travel: 20 },
    thumbColor: '#FFFFFF',
    thumbShadow: '0 1px 2px rgb(0 0 0 / 0.3)',
  },
  segment: {
    inset: 2,
    thumbShadowLight:
      '0 0.5px 1px rgb(0 0 0 / 0.16), 0 0 0 0.5px var(--separator)',
    thumbShadowDark:
      '0 0.5px 1px rgb(0 0 0 / 0.45), 0 0 0 0.5px var(--separator)',
  },
};

/** Elevation values currently shipped. How to group and layer is a design decision, see docs/lifter-design-v5/. */
export const shadow = {
  light: {
    none: 'none',
    popover: '0 0 0 0.5px rgb(0 0 0 / 0.08), 0 8px 24px rgb(0 0 0 / 0.12)',
    sheet: '0 0 0 0.5px rgb(0 0 0 / 0.08), 0 16px 48px rgb(0 0 0 / 0.18)',
  },
  dark: {
    none: 'none',
    popover: '0 0 0 0.5px rgb(255 255 255 / 0.12), 0 8px 24px rgb(0 0 0 / 0.5)',
    sheet: '0 0 0 0.5px rgb(255 255 255 / 0.12), 0 16px 48px rgb(0 0 0 / 0.6)',
  },
};

/* --------------------------------------------------------------- motion */

export const motion = {
  duration: { instant: 100, fast: 150, base: 250, slow: 350, page: 500 },
  skeletonPeriod: 1400,
  easing: {
    standard: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
    out: 'cubic-bezier(0.32, 0.72, 0, 1)',
    in: 'cubic-bezier(0.4, 0, 1, 1)',
    inOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
  },
  /** SwiftUI-equivalent springs (duration/bounce), consumed by the `motion` library. */
  spring: {
    smooth: { type: 'spring', duration: 0.5, bounce: 0 },
    snappy: { type: 'spring', duration: 0.35, bounce: 0.15 },
    bouncy: { type: 'spring', duration: 0.5, bounce: 0.3 },
  },
  reducedMotion:
    'durations collapse to 0.01ms; springs become opacity cross-fades; no parallax or looping motion',
};

/* ------------------------------------------------------------- legacy */

/**
 * TRANSITIONAL aliases. Existing (not yet rebuilt) pages still read these
 * names. Each maps to a canonical token; none carries Lime, glass or the old
 * palette. Deleted page by page as pages are rebuilt (later tasks).
 * Value = canonical CSS var name (without `var()`), or literal.
 */
export const legacyAliases = {
  '--color-bg': '--bg',
  '--color-card': '--bg-grouped-secondary',
  '--color-card-raised': '--bg-grouped-secondary',
  '--color-surface-secondary': '--bg-secondary',
  '--color-secondary-text': '--label',
  '--color-accent-surface': '--fill-3',
  '--color-accent-text': '--label',
  '--color-border': '--separator',
  '--color-border-strong': '--separator-opaque',
  '--color-text': '--label',
  '--color-text-muted': '--label-2-solid',
  '--color-text-disabled': '--label-3',
  '--color-overlay': '--overlay',
  '--color-glass': '--bg-grouped-secondary',
  '--color-notification-glass': '--bg-grouped-secondary',
  '--color-glass-soft': '--bg-secondary',
  '--color-glass-soft-rim': '--separator',
  '--color-glass-rim': '--separator',
  '--color-glass-highlight': 'transparent',
  '--color-glass-shadow': '--shadow-popover',
  '--color-shell-gradient': '--bg',
  '--color-danger': '--destructive-fill',
  '--color-danger-text': '--on-color',
  '--color-input-border': '--separator',
  '--color-success-fg': '--sys-green-text',
  '--color-success-bg': '--tinted-green',
  '--color-success-border': '--sys-green',
  '--color-warning-fg': '--sys-yellow-text',
  '--color-warning-bg': '--tinted-yellow',
  '--color-warning-border': '--sys-yellow',
  '--color-error-fg': '--sys-red-text',
  '--color-error-bg': '--tinted-red',
  '--color-error-border': '--sys-red',
  '--color-info-fg': '--tint-text',
  '--color-info-bg': '--tinted-blue',
  '--color-info-border': '--tint',
  '--chart-1': '--sys-blue',
  '--chart-2': '--sys-green',
  '--chart-3': '--sys-orange',
  '--chart-4': '--sys-purple',
  '--chart-5': '--sys-teal',
  '--brand-fill': '--tint-fill',
  '--brand-fill-hover': '--tint-fill-hover',
  '--brand-on-fill': '--on-tint',
  '--brand-text': '--tint-text',
  '--brand-ring': '--tint',
};

/** Print stays black on white regardless of theme. */
export const print = { bg: '#FFFFFF', text: '#000000' };

/** Fixed palette used by the document print templates; values preserve the approved PDF output. */
export const documentPalette = {
  'color-0071e3': '#0071e3',
  'color-04060b': '#04060b',
  'color-05070d': '#05070d',
  'color-0b0e18': '#0b0e18',
  'color-0b7f5a': '#0b7f5a',
  'color-0fa89a': '#0fa89a',
  'color-111111': '#111111',
  'color-121317': '#121317',
  'color-151827': '#151827',
  'color-155f96': '#155f96',
  'color-1b1d22': '#1b1d22',
  'color-1b78bc': '#1b78bc',
  'color-1e1d1b': '#1e1d1b',
  'color-1f2128': '#1f2128',
  'color-2a1a00': '#2a1a00',
  'color-2a2450': '#2a2450',
  'color-2a2d35': '#2a2d35',
  'color-2a2e38': '#2a2e38',
  'color-2e9be6': '#2e9be6',
  'color-333744': '#333744',
  'color-36e2c9': '#36e2c9',
  'color-3d6dff': '#3d6dff',
  'color-4a5165': '#4a5165',
  'color-4b5060': '#4b5060',
  'color-4c4942': '#4c4942',
  'color-4f6f6a': '#4f6f6a',
  'color-57534a': '#57534a',
  'color-5b8cff': '#5b8cff',
  'color-5e6b85': '#5e6b85',
  'color-6c7388': '#6c7388',
  'color-76726a': '#76726a',
  'color-76839a': '#76839a',
  'color-7c5cff': '#7c5cff',
  'color-7c6bff': '#7c6bff',
  'color-7e5a1c': '#7e5a1c',
  'color-7f8480': '#7f8480',
  'color-8b909c': '#8b909c',
  'color-8e3b46': '#8e3b46',
  'color-9b5cff': '#9b5cff',
  'color-aeb9cc': '#aeb9cc',
  'color-b08d57': '#b08d57',
  'color-b48cff': '#b48cff',
  'color-b8893b': '#b8893b',
  'color-b9aeff': '#b9aeff',
  'color-c9bcff': '#c9bcff',
  'color-d04bc4': '#d04bc4',
  'color-d4c29f': '#d4c29f',
  'color-d5ccff': '#d5ccff',
  'color-dfe2ea': '#dfe2ea',
  'color-e0a800': '#e0a800',
  'color-e3f2fd': '#e3f2fd',
  'color-e7e9f0': '#e7e9f0',
  'color-e8365f': '#e8365f',
  'color-e9ebef': '#e9ebef',
  'color-eef0f5': '#eef0f5',
  'color-f29a0c': '#f29a0c',
  'color-f2b705': '#f2b705',
  'color-f3f6fb': '#f3f6fb',
  'color-f5f6fa': '#f5f6fa',
  'color-f6f1e7': '#f6f1e7',
  'color-ff5fa2': '#ff5fa2',
  'color-ff7a1a': '#ff7a1a',
  'color-fff': '#fff',
  'color-ffffff': '#ffffff',
  'color-rgba-0-0-0-0-45': 'rgba(0, 0, 0, 0.45)',
  'color-rgba-180-140-255-0-5': 'rgba(180, 140, 255, 0.5)',
  'color-rgba-21-24-39-0-1': 'rgba(21, 24, 39, 0.1)',
  'color-rgba-21-24-39-0-14': 'rgba(21, 24, 39, 0.14)',
  'color-rgba-255-255-255-0-035': 'rgba(255, 255, 255, 0.035)',
  'color-rgba-255-255-255-0-05': 'rgba(255, 255, 255, 0.05)',
  'color-rgba-255-255-255-0-07': 'rgba(255, 255, 255, 0.07)',
  'color-rgba-255-255-255-0-09': 'rgba(255, 255, 255, 0.09)',
  'color-rgba-30-29-27-0-06': 'rgba(30, 29, 27, 0.06)',
  'color-rgba-30-29-27-0-1': 'rgba(30, 29, 27, 0.1)',
  'color-rgba-30-29-27-0-12': 'rgba(30, 29, 27, 0.12)',
  'color-rgba-30-29-27-0-14': 'rgba(30, 29, 27, 0.14)',
  'color-rgba-5-7-13-0-78': 'rgba(5, 7, 13, 0.78)',
  'color-rgba-5-7-13-0-82': 'rgba(5, 7, 13, 0.82)',
  'color-rgba-54-226-201-0-06': 'rgba(54, 226, 201, 0.06)',
};
