/**
 * Theme studio model (P6, prompt3 §15–17, policy draft PC-THEME-1).
 *
 * - Presets are either `extracted` (brand primary measured by designlang from the named site, see
 *   ~/.lifter/platform-owner-portal/research/designlang/<site>) or `original` (LIFTER-made). No
 *   preset copies a brand's identity: only one colour is taken and names are generic; the source is
 *   shown as provenance. Lime is excluded (DESIGN-WORKFLOW: no Lime), so the Fitness+ primary is not offered.
 * - Colour, corner style and background tone are saved as a draft and published together
 *   (po_theme_draft_save, po_theme_publish).
 * - Protected semantic tokens never change with a theme: status colours, label contrast, focus ring
 *   minimum contrast, destructive actions. deriveBrand() already adjusts the brand for AA contrast.
 * - The Platform Owner portal itself is never re-themed (PlatformShell has no BrandScope).
 */

export type ThemePreset = {
  id: string;
  color: string;
  source: 'extracted' | 'original' | 'default';
  /** Site the colour was measured from (extracted presets only). */
  origin?: string;
  name: { en: string; ar: string };
};

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'lifter',
    color: '#0071E3',
    source: 'default',
    name: { en: 'LIFTER Blue', ar: 'أزرق LIFTER' },
  },
  {
    id: 'indigo',
    color: '#5E6AD2',
    source: 'extracted',
    origin: 'linear.app',
    name: { en: 'Indigo', ar: 'نيلي' },
  },
  {
    id: 'violet',
    color: '#533AFD',
    source: 'extracted',
    origin: 'stripe.com',
    name: { en: 'Violet', ar: 'بنفسجي' },
  },
  {
    id: 'coral',
    color: '#FF6363',
    source: 'extracted',
    origin: 'raycast.com',
    name: { en: 'Coral', ar: 'مرجاني' },
  },
  {
    id: 'ocean',
    color: '#0075DE',
    source: 'extracted',
    origin: 'notion.com',
    name: { en: 'Ocean', ar: 'محيط' },
  },
  {
    id: 'sky',
    color: '#2A72DE',
    source: 'extracted',
    origin: 'ouraring.com',
    name: { en: 'Sky', ar: 'سما' },
  },
  {
    id: 'electric',
    color: '#0072F5',
    source: 'extracted',
    origin: 'vercel.com',
    name: { en: 'Electric', ar: 'كهربائي' },
  },
  {
    id: 'nile',
    color: '#0F766E',
    source: 'original',
    name: { en: 'Nile Teal', ar: 'تركواز النيل' },
  },
  {
    id: 'ember',
    color: '#C2410C',
    source: 'original',
    name: { en: 'Ember', ar: 'جمر' },
  },
  {
    id: 'graphite',
    color: '#3A3A3C',
    source: 'original',
    name: { en: 'Graphite', ar: 'جرافيت' },
  },
  {
    id: 'plum',
    color: '#8E3FB0',
    source: 'original',
    name: { en: 'Plum', ar: 'برقوقي' },
  },
  {
    id: 'rose',
    color: '#C2316F',
    source: 'original',
    name: { en: 'Rose', ar: 'وردي' },
  },
  {
    id: 'crimson',
    color: '#C8263A',
    source: 'original',
    name: { en: 'Crimson', ar: 'قرمزي' },
  },
  {
    id: 'brass',
    color: '#8A6A00',
    source: 'original',
    name: { en: 'Brass', ar: 'نحاسي' },
  },
  {
    id: 'forest',
    color: '#2E7D4F',
    source: 'original',
    name: { en: 'Forest', ar: 'أخضر غامق' },
  },
];

/** What is offered now. The blues above stay valid for workspaces that already use them. */
export const OFFERED_PRESETS = [
  'lifter',
  'violet',
  'plum',
  'rose',
  'crimson',
  'ember',
  'brass',
  'forest',
  'nile',
  'graphite',
] as const;

export type CornerStyle = 'compact' | 'standard' | 'rounded';
export type SurfaceTone = 'neutral' | 'warm' | 'cool';

export const CORNER_RADIUS: Record<CornerStyle, number> = {
  compact: 8,
  standard: 12,
  rounded: 18,
};

export const SURFACE_TINT: Record<
  SurfaceTone,
  { light: string; dark: string }
> = {
  neutral: { light: '#F2F2F7', dark: '#000000' },
  warm: { light: '#F6F3EE', dark: '#0D0B09' },
  cool: { light: '#EEF3F8', dark: '#070A0E' },
};

/** Mascot / illustration slots used by the Client Portal (components/cp/core/Mascot.tsx, chef scenes). */
export type AssetSlot = {
  id: string;
  group: 'mascot' | 'scenes';
  /** Default asset served today. */
  defaultSrc: string;
  width: number;
  height: number;
  /** Where the client sees it. */
  usage: { en: string; ar: string };
  name: { en: string; ar: string };
};

const scene = (
  key: string,
  name: { en: string; ar: string },
  usage: { en: string; ar: string },
): AssetSlot => ({
  id: `chef-${key}`,
  group: 'scenes',
  defaultSrc: `/client-portal/chef-${key}-960.webp`,
  width: 960,
  height: 1077,
  name,
  usage,
});

export const ASSET_SLOTS: readonly AssetSlot[] = [
  {
    id: 'mascot',
    group: 'mascot',
    defaultSrc: '/client-portal/mascot-640.webp',
    width: 640,
    height: 794,
    name: { en: 'Mascot', ar: 'الشخصية' },
    usage: {
      en: 'While the registration waits for approval.',
      ar: 'والعميل مستني الموافقة على التسجيل.',
    },
  },
  scene(
    'd1-prep',
    { en: 'Day 1 · Prep', ar: 'اليوم 1 · تجهيز' },
    { en: 'Plan countdown, first day.', ar: 'العد التنازلي للخطة، أول يوم.' },
  ),
  scene(
    'd2-start',
    { en: 'Day 2 · Start', ar: 'اليوم 2 · بداية' },
    { en: 'Plan countdown, second day.', ar: 'العد التنازلي للخطة، تاني يوم.' },
  ),
  scene(
    'd3-secret',
    { en: 'Day 3 · Secret ingredient', ar: 'اليوم 3 · السر' },
    { en: 'Plan countdown, third day.', ar: 'العد التنازلي للخطة، تالت يوم.' },
  ),
  scene(
    'd4-taste',
    { en: 'Day 4 · Taste', ar: 'اليوم 4 · تذوق' },
    { en: 'Plan countdown, fourth day.', ar: 'العد التنازلي للخطة، رابع يوم.' },
  ),
  scene(
    'd5-almost',
    { en: 'Day 5 · Almost', ar: 'اليوم 5 · قربنا' },
    { en: 'Plan countdown, last day.', ar: 'العد التنازلي للخطة، آخر يوم.' },
  ),
  scene(
    'ready',
    { en: 'Plan ready', ar: 'الخطة جاهزة' },
    { en: 'Shown when the plan is published.', ar: 'بتظهر لما الخطة تتنشر.' },
  ),
  scene(
    'burnt',
    { en: 'Delayed', ar: 'متأخرة' },
    { en: 'Shown when the plan is late.', ar: 'بتظهر لما الخطة تتأخر.' },
  ),
];

/** Separate Login-only artwork slot; it is not part of the Client Portal's eight fixed slots. */
export const LOGIN_COACH_SLOT: AssetSlot = {
  id: 'login-coach',
  group: 'mascot',
  defaultSrc: '/client-portal/mascot-640.webp',
  width: 640,
  height: 794,
  name: { en: 'Login coach image', ar: 'صورة مدرب صفحة الدخول' },
  usage: { en: 'Workspace login page only.', ar: 'صفحة دخول مساحة العمل فقط.' },
};

export const THEME_ASSET_SLOTS = [...ASSET_SLOTS, LOGIN_COACH_SLOT] as const;

export const ASSET_LIMITS = {
  types: ['image/png', 'image/webp'] as const,
  maxBytes: 2 * 1024 * 1024,
};

export type LoginStyle = 'smoke' | 'coach';

/** Persisted theme values use the product policy vocabulary, independent of preview control labels. */
export type PublishedCornerStyle = 'tight' | 'standard' | 'soft';
export type PublishedTheme = {
  presetId: string;
  color: string;
  cornerStyle: PublishedCornerStyle;
  backgroundTone: SurfaceTone;
};

export const DEFAULT_PUBLISHED_THEME: PublishedTheme = {
  presetId: 'lifter',
  color: '#0071E3',
  cornerStyle: 'standard',
  backgroundTone: 'neutral',
};

/**
 * Validate the closed public token contract before applying a stored theme.
 * Extra keys are rejected so protected design tokens can never be smuggled in.
 */
export function parsePublishedTheme(value: unknown): PublishedTheme {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return DEFAULT_PUBLISHED_THEME;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (
    keys.join(',') !== 'backgroundTone,color,cornerStyle,presetId' ||
    typeof record.presetId !== 'string' ||
    (record.presetId !== 'custom' &&
      !THEME_PRESETS.some((preset) => preset.id === record.presetId)) ||
    typeof record.color !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(record.color) ||
    (record.cornerStyle !== 'tight' &&
      record.cornerStyle !== 'standard' &&
      record.cornerStyle !== 'soft') ||
    (record.backgroundTone !== 'neutral' &&
      record.backgroundTone !== 'warm' &&
      record.backgroundTone !== 'cool')
  )
    return DEFAULT_PUBLISHED_THEME;

  return {
    presetId: record.presetId,
    color: record.color.toUpperCase(),
    cornerStyle: record.cornerStyle,
    backgroundTone: record.backgroundTone,
  };
}

export type ThemeTab = 'theme' | 'assets' | 'login' | 'documents';

/** Where each tab of the retired theme studio went. */
export function retiredThemeAddress(tab: unknown): {
  page: 'look' | 'books';
  /** What the section should open with. */
  keep?: string;
  query: string;
} {
  const to = parseThemeTab(tab);
  if (to === 'documents') return { page: 'books', query: 'section=documents' };
  const keep =
    to === 'assets'
      ? 'look=images'
      : to === 'login'
        ? 'look=signin'
        : undefined;
  return {
    page: 'look',
    keep,
    query: `section=appearance${keep ? `&${keep}` : ''}`,
  };
}

function parseThemeTab(value: unknown): ThemeTab {
  return value === 'assets' || value === 'login' || value === 'documents'
    ? value
    : 'theme';
}
