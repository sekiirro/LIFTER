/**
 * Strict, closed-key validation for LIFTER Document Engine configuration.
 * Prevents arbitrary HTML/CSS/JS injection and unknown template identifiers.
 */
import { parseHex } from '../design/color';
import type {
  DocumentColorMode,
  DocumentConfig,
  DocumentDesignId,
  DocumentEdition,
  DocumentLocaleMode,
  DocumentSlotConfig,
  DocumentTemplateId,
} from './types';

export const VALID_TEMPLATE_IDS = ['pulse', 'spectrum', 'elite'] as const;
export const VALID_COLOR_MODES = ['workspace', 'template', 'custom'] as const;
export const VALID_LOCALE_MODES = ['client', 'en', 'ar'] as const;

/**
 * LIFTER's book: what a workspace has until somebody publishes. Always the current edition (owner decision, 2026-12-25);
 * a workspace that did publish keeps its own row, and with it the edition it was published in.
 */
export const DEFAULT_DOCUMENT_CONFIG: DocumentConfig = {
  schemaVersion: 2,
  nutrition: {
    edition: 2,
    templateId: 'pulse',
    colorMode: 'workspace',
    accentColor: null,
  },
  workout: {
    edition: 2,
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

const ARTWORK = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export const isOwnDesign = (id: DocumentDesignId): id is 'own' => id === 'own';

function parseSlot(value: unknown, version: 1 | 2): DocumentSlotConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if ((value as Record<string, unknown>).templateId === 'own')
    return version === 2 ? parseOwn(value as Record<string, unknown>) : null;
  const { edition, ...rec } = value as Record<string, unknown>;
  if (version === 1 ? edition !== undefined : edition !== 1 && edition !== 2)
    return null;
  const slot = parseSlotBody(rec);
  return slot && version === 2
    ? { edition: edition as DocumentEdition, ...slot }
    : slot;
}

/** An own design names its pictures and nothing else: its colours are in them. */
function parseOwn(rec: Record<string, unknown>): DocumentSlotConfig | null {
  if (
    Object.keys(rec).sort().join(',') !==
      'accentColor,artwork,colorMode,edition,templateId' ||
    rec.edition !== 2 ||
    rec.colorMode !== 'workspace' ||
    rec.accentColor !== null ||
    typeof rec.artwork !== 'string' ||
    !ARTWORK.test(rec.artwork)
  )
    return null;
  return {
    edition: 2,
    templateId: 'own',
    colorMode: 'workspace',
    accentColor: null,
    artwork: rec.artwork,
  };
}

function parseSlotBody(
  rec: Record<string, unknown>,
): DocumentSlotConfig | null {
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
  if (rec.schemaVersion !== 1 && rec.schemaVersion !== 2) return null;
  const nutrition = parseSlot(rec.nutrition, rec.schemaVersion);
  const workout = parseSlot(rec.workout, rec.schemaVersion);
  if (!nutrition || !workout) return null;
  if (typeof rec.useWorkspaceLogo !== 'boolean') return null;
  if (typeof rec.showCover !== 'boolean') return null;
  if (!isLocaleMode(rec.localeMode)) return null;
  return {
    schemaVersion: rec.schemaVersion,
    nutrition,
    workout,
    useWorkspaceLogo: rec.useWorkspaceLogo,
    showCover: rec.showCover,
    localeMode: rec.localeMode,
  };
}

/**
 * The same choices, on the current artwork. What the studio edits and saves: publishing it is what moves a workspace's
 * books to the current edition.
 */
export function onCurrentEdition(config: DocumentConfig): DocumentConfig {
  return {
    ...config,
    schemaVersion: 2,
    nutrition: { ...config.nutrition, edition: 2 },
    workout: { ...config.workout, edition: 2 },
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
