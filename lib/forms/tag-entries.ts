/**
 * Shared representation for Intake tag-preference entries (T07 / N09 and any
 * Studio tagInput question). Catalog picks retain their stable UUID while free
 * text is stored verbatim as plain text, with zero schema changes to FormAnswer.
 */

export type ParsedTagEntry = {
  raw: string;
  id: string | null;
  label: string;
  source: 'catalog' | 'custom';
};

const CATALOG_TAG_PREFIX = 'ref:';
const UUID_PREFIX_RE =
  /^ref:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(.+)$/iu;

export function encodeCatalogTag(id: string, label: string): string {
  const cleanLabel = label.trim().replace(/\s+/g, ' ');
  return `${CATALOG_TAG_PREFIX}${id}:${cleanLabel}`;
}

export function normalizeTagKey(value: string): string {
  const parsed = parseTagEntry(value);
  return parsed.label.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function parseTagEntry(raw: string): ParsedTagEntry {
  const match = UUID_PREFIX_RE.exec(raw);
  if (match) {
    return {
      raw,
      id: match[1]!.toLowerCase(),
      label: match[2]!.trim(),
      source: 'catalog',
    };
  }
  return {
    raw,
    id: null,
    label: raw.trim(),
    source: 'custom',
  };
}

export function formatTagEntryLabel(raw: string): string {
  return parseTagEntry(raw).label;
}

export function hasTagConflict(
  candidate: string,
  otherList: readonly string[],
): boolean {
  const candidateParsed = parseTagEntry(candidate);
  const candidateKey = normalizeTagKey(candidate);
  if (!candidateKey) return false;
  return otherList.some((item) => {
    const parsed = parseTagEntry(item);
    if (candidateParsed.id && parsed.id && candidateParsed.id === parsed.id) {
      return true;
    }
    return normalizeTagKey(item) === candidateKey;
  });
}
