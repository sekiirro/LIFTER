/** Template definitions register here as their renderer PRs land. */
import { documentColors } from '../design/tokens';
import type {
  DocumentConfig,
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

const CORE_FALLBACK: TemplateDefinition = {
  id: 'pulse',
  name: { en: 'Document', ar: 'Document' },
  description: { en: 'Document preview', ar: 'Document preview' },
  version: '1.0.0',
  active: false,
  implemented: false,
  supportedKinds: ['nutrition', 'workout'],
  supportedLocales: ['en', 'ar'],
  defaultAccent: documentColors.brandBlue,
  paperBg: documentColors.darkPaper,
  appearance: 'dark',
  pageSizeMm: { width: 180, height: 240 },
  capabilities: {
    supportsCustomAccent: true,
    supportsWorkspaceLogo: true,
    printFriendly: false,
    hasNutritionWaffle: false,
    hasWorkoutRose: false,
    hasEditorialFrame: false,
  },
};

const PULSE_TEMPLATE: TemplateDefinition = {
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
  defaultAccent: documentColors.brandBlue,
  paperBg: documentColors.darkPaper,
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
};

const SPECTRUM_TEMPLATE: TemplateDefinition = {
  id: 'spectrum',
  name: { en: 'Spectrum', ar: 'Spectrum' },
  description: {
    en: 'Bright white book with semantic macro and muscle colors and energy waffles.',
    ar: 'كتاب أبيض واضح بألوان الماكروز والعضلات ومخططات مربعة.',
  },
  version: '1.0.0',
  active: true,
  implemented: true,
  supportedKinds: ['nutrition', 'workout'],
  supportedLocales: ['en', 'ar'],
  defaultAccent: documentColors.violet,
  paperBg: documentColors.white,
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
};

const ELITE_TEMPLATE: TemplateDefinition = {
  id: 'elite',
  name: { en: 'Elite', ar: 'Elite' },
  description: {
    en: 'Ivory luxury editorial book framed in hairline gold with menu-style meals and training sheets.',
    ar: 'كتاب تحريري فاخر بلون عاجي وإطار ذهبي رفيع وتنسيق راقٍ.',
  },
  version: '1.0.0',
  active: true,
  implemented: true,
  supportedKinds: ['nutrition', 'workout'],
  supportedLocales: ['en', 'ar'],
  defaultAccent: documentColors.forest,
  paperBg: documentColors.parchment,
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
};

export const TEMPLATE_REGISTRY: readonly TemplateDefinition[] = [
  PULSE_TEMPLATE,
  SPECTRUM_TEMPLATE,
  ELITE_TEMPLATE,
];
export const DEFAULT_TEMPLATE_ID: DocumentTemplateId = 'pulse';
export const VIEWER_SWATCHES = [
  documentColors.brandBlue,
  documentColors.teal,
  documentColors.purple,
  documentColors.red,
  documentColors.amber,
  documentColors.darkSlate,
] as const;

export function getTemplate(id: DocumentTemplateId): TemplateDefinition {
  return (
    TEMPLATE_REGISTRY.find((template) => template.id === id) ?? CORE_FALLBACK
  );
}

export function resolveTemplateForKind(
  config: DocumentConfig,
  kind: DocumentKind,
): {
  template: TemplateDefinition;
  slot: DocumentSlotConfig;
  fellBack: boolean;
} {
  const slot = kind === 'nutrition' ? config.nutrition : config.workout;
  const requested = getTemplate(slot.templateId);
  if (
    requested.active &&
    requested.implemented &&
    requested.supportedKinds.includes(kind)
  ) {
    return { template: requested, slot, fellBack: false };
  }
  return { template: CORE_FALLBACK, slot, fellBack: true };
}

export function resolveAccentHex(
  slot: DocumentSlotConfig,
  template: TemplateDefinition,
  workspaceBrandHex?: string | null,
): string {
  if (slot.colorMode === 'custom' && slot.accentColor) return slot.accentColor;
  if (slot.colorMode === 'template') return template.defaultAccent;
  return workspaceBrandHex || template.defaultAccent;
}
