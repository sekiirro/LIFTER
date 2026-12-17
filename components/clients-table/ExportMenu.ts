import type { ClientsActionsCopy } from '../../lib/client-directory/table-actions-copy';
import {
  EXPORT_FORMATS,
  EXPORT_KINDS,
  type ExportFormat,
  type ExportKind,
} from '../../lib/client-directory/export-client';
import type { NestedMenuItem } from './NestedMenu';

/** Export -> Workout / Nutrition / Both -> PDF / Excel / Both (C05 branches). Leaf ids: `export:<kind>:<format>`. */
export function exportKindItems(copy: ClientsActionsCopy): NestedMenuItem[] {
  return EXPORT_KINDS.map((kind) => ({
    id: `export:${kind}`,
    label: copy.export.kind[kind],
    items: EXPORT_FORMATS.map((format) => ({
      id: `export:${kind}:${format}`,
      label: copy.export.format[format],
    })),
  }));
}

export function parseExportId(
  id: string | undefined,
): { kind: ExportKind; format: ExportFormat } | null {
  const match = /^export:(workout|nutrition|both):(pdf|excel|both)$/.exec(
    id ?? '',
  );
  return match
    ? { kind: match[1] as ExportKind, format: match[2] as ExportFormat }
    : null;
}
