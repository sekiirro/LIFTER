/**
 * Extensible template registry for the LIFTER Document Engine.
 * Adding a 4th or 5th template requires registering its definition and renderer
 * without rewriting data adapters, branding, auth, or export routes.
 */
import { DEFAULT_BRAND } from '../design/color';
import type {
  DocumentConfig,
  DocumentDesignId,
  DocumentEdition,
  DocumentKind,
  DocumentLocale,
  DocumentSlotConfig,
  DocumentTemplateId,
  LocalizedText,
} from './types';

export type TemplateDefinition = {
  id: DocumentTemplateId;
  name: LocalizedText;
  description: LocalizedText;
  version: string;
  active: boolean;
  /** Whether this template has a live React implementation in this build. */
  implemented: boolean;
  supportedKinds: readonly DocumentKind[];
  supportedLocales: readonly DocumentLocale[];
  defaultAccent: string;
  paperBg: string;
  appearance: 'dark' | 'light';
  pageSizeMm: { width: number; height: number };
  capabilities: {
    supportsCustomAccent: boolean;
    supportsWorkspaceLogo: boolean;
    printFriendly: boolean;
    hasNutritionWaffle: boolean;
    hasWorkoutRose: boolean;
    hasEditorialFrame: boolean;
  };
};

export const TEMPLATE_REGISTRY: readonly TemplateDefinition[] = [
  {
    id: 'pulse',
    name: { en: 'Pulse', ar: 'Pulse' },
    description: {
      en: 'Athletic dark book with radial energy glows, pulse waves, and crisp tabular numbers.',
      ar: 'كتاب رياضي داكن بإضاءات متدرجة وموجات طاقة وأرقام واضحة.',
    },
    version: '1.0.0',
    active: true,
    implemented: true,
    supportedKinds: ['nutrition', 'workout'],
    supportedLocales: ['en', 'ar'],
    defaultAccent: '#0071E3',
    paperBg: '#05070D',
    appearance: 'dark',
    pageSizeMm: { width: 180, height: 240 },
    capabilities: {
      supportsCustomAccent: true,
      supportsWorkspaceLogo: true,
      printFriendly: false,
      hasNutritionWaffle: false,
      hasWorkoutRose: true,
      hasEditorialFrame: false,
    },
  },
  {
    id: 'spectrum',
    name: { en: 'Spectrum', ar: 'Spectrum' },
    description: {
      en: 'Bright white book with semantic macro & muscle colours and 10×10 energy waffles.',
      ar: 'كتاب أبيض واضح بألوان دلالية للماكروز والعضلات ومخططات مربعة.',
    },
    version: '1.0.0',
    active: true,
    implemented: true,
    supportedKinds: ['nutrition', 'workout'],
    supportedLocales: ['en', 'ar'],
    defaultAccent: '#5B3CFF',
    paperBg: '#FFFFFF',
    appearance: 'light',
    pageSizeMm: { width: 180, height: 240 },
    capabilities: {
      supportsCustomAccent: true,
      supportsWorkspaceLogo: true,
      printFriendly: true,
      hasNutritionWaffle: true,
      hasWorkoutRose: false,
      hasEditorialFrame: false,
    },
  },
  {
    id: 'elite',
    name: { en: 'Elite', ar: 'Elite' },
    description: {
      en: 'Ivory luxury editorial book framed in hairline gold with menu-style meals and training sheets.',
      ar: 'كتاب تحريري فاخر بلون عاجي وإطار ذهبي رفيع وتنسيق راقي.',
    },
    version: '1.0.0',
    active: true,
    implemented: true,
    supportedKinds: ['nutrition', 'workout'],
    supportedLocales: ['en', 'ar'],
    defaultAccent: '#2F4A3F',
    paperBg: '#F6F1E7',
    appearance: 'light',
    pageSizeMm: { width: 180, height: 240 },
    capabilities: {
      supportsCustomAccent: true,
      supportsWorkspaceLogo: true,
      printFriendly: true,
      hasNutritionWaffle: false,
      hasWorkoutRose: false,
      hasEditorialFrame: true,
    },
  },
];

export const DEFAULT_TEMPLATE_ID: DocumentTemplateId = 'pulse';

export const VIEWER_SWATCHES = [
  '#0071E3',
  '#00A884',
  '#7C5CFF',
  '#E5484D',
  '#F5A524',
  '#111827',
] as const;

/** An own design has no entry: what is asked here about it (a colour to begin with) is LIFTER's first. */
export function getTemplate(id: DocumentDesignId): TemplateDefinition {
  return (
    TEMPLATE_REGISTRY.find((template) => template.id === id) ??
    TEMPLATE_REGISTRY[0]!
  );
}

/**
 * Resolve the effective template for a workspace + document kind.
 * Never silently fails if a configured template is disabled or not yet implemented:
 * falls back cleanly to `pulse` and marks `fellBack: true` for auditability.
 */
export function resolveTemplateForKind(
  config: DocumentConfig,
  kind: DocumentKind,
): {
  template: TemplateDefinition;
  slot: DocumentSlotConfig;
  /** The artwork this workspace published. Nothing published, or a row from before editions, is the first. */
  edition: DocumentEdition;
  fellBack: boolean;
} {
  const slot = kind === 'nutrition' ? config.nutrition : config.workout;
  const edition = slot.edition ?? 1;
  const requested = getTemplate(slot.templateId);
  if (
    requested.active &&
    requested.implemented &&
    requested.supportedKinds.includes(kind)
  ) {
    return { template: requested, slot, edition, fellBack: false };
  }
  return {
    template: getTemplate(DEFAULT_TEMPLATE_ID),
    slot,
    edition,
    fellBack: true,
  };
}

/** Resolve effective accent hex according to slot colorMode. */
export function resolveAccentHex(
  slot: DocumentSlotConfig,
  template: TemplateDefinition,
  workspaceBrandHex?: string | null,
): string {
  if (slot.colorMode === 'custom' && slot.accentColor) return slot.accentColor;
  if (slot.colorMode === 'template') return template.defaultAccent;
  return workspaceBrandHex || DEFAULT_BRAND;
}
