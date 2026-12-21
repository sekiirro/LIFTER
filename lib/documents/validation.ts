/**
 * Strict, closed-key validation for LIFTER Document Engine configuration.
 * Prevents arbitrary HTML/CSS/JS injection and unknown template identifiers.
 */
import { parseHex } from '../design/color';
import type {
  DocumentColorMode,
  DocumentConfig,
  DocumentLocaleMode,
  DocumentSlotConfig,
  DocumentTemplateId,
} from './types';

export const VALID_TEMPLATE_IDS = ['pulse', 'spectrum', 'elite'] as const;
export const VALID_COLOR_MODES = ['workspace', 'template', 'custom'] as const;
export const VALID_LOCALE_MODES = ['client', 'en', 'ar'] as const;

export const DEFAULT_DOCUMENT_CONFIG: DocumentConfig = {
  schemaVersion: 1,
  nutrition: {
    templateId: 'pulse',
    colorMode: 'workspace',
    accentColor: null,
  },
  workout: {
    templateId: 'pulse',
    colorMode: 'workspace',
    accentColor: null,
  },
  useWorkspaceLogo: true,
  showCover: true,
  localeMode: 'client',
};

export function isValidTemplateId(value: unknown): value is DocumentTemplateId {
  return (
    typeof value === 'string' &&
    (VALID_TEMPLATE_IDS as readonly string[]).includes(value)
  );
}

function isColorMode(value: unknown): value is DocumentColorMode {
  return (
    typeof value === 'string' &&
    (VALID_COLOR_MODES as readonly string[]).includes(value)
  );
}

function isLocaleMode(value: unknown): value is DocumentLocaleMode {
  return (
    typeof value === 'string' &&
    (VALID_LOCALE_MODES as readonly string[]).includes(value)
  );
}

function parseSlot(value: unknown): DocumentSlotConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  if (keys.join(',') !== 'accentColor,colorMode,templateId') return null;
  if (!isValidTemplateId(rec.templateId) || !isColorMode(rec.colorMode))
    return null;
  if (rec.colorMode === 'custom') {
    if (typeof rec.accentColor !== 'string') return null;
    const normalized = parseHex(rec.accentColor);
    if (!normalized) return null;
    return {
      templateId: rec.templateId,
      colorMode: rec.colorMode,
      accentColor: normalized,
    };
  }
  if (rec.accentColor !== null) return null;
  return {
    templateId: rec.templateId,
    colorMode: rec.colorMode,
    accentColor: null,
  };
}

/** Validate raw persisted/input config strictly; returns null on any invalid key or value. */
export function validateDocumentConfig(value: unknown): DocumentConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  if (
    keys.join(',') !==
    'localeMode,nutrition,schemaVersion,showCover,useWorkspaceLogo,workout'
  ) {
    return null;
  }
  if (rec.schemaVersion !== 1) return null;
  const nutrition = parseSlot(rec.nutrition);
  const workout = parseSlot(rec.workout);
  if (!nutrition || !workout) return null;
  if (typeof rec.useWorkspaceLogo !== 'boolean') return null;
  if (typeof rec.showCover !== 'boolean') return null;
  if (!isLocaleMode(rec.localeMode)) return null;
  return {
    schemaVersion: 1,
    nutrition,
    workout,
    useWorkspaceLogo: rec.useWorkspaceLogo,
    showCover: rec.showCover,
    localeMode: rec.localeMode,
  };
}

/** Safe runtime parse falling back to `DEFAULT_DOCUMENT_CONFIG` for missing/corrupt data. */
export function parseDocumentConfigOrDefault(value: unknown): DocumentConfig {
  return validateDocumentConfig(value) ?? DEFAULT_DOCUMENT_CONFIG;
}

/** Validate external URL links allowed inside PDFs/books (http/https only). */
export function sanitizeDocumentUrl(
  url: string | null | undefined,
): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
