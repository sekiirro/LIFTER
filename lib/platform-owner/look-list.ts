/** One page of the workspace looks, read defensively from `po_workspace_look_list`. */
import type { CornerStyle } from './themes';

type Mark = {
  colour: string | null;
  corners: CornerStyle;
  logo: string | null;
};
type RowOf<Last> = { id: string; label: string; mark: Mark; last: Last | null };
export type LooksPage = {
  rows: RowOf<{ part: string; name: string | null; at: string }>[];
  total: number;
  all: number;
};
type Raw = {
  /** `by` null: the reader did it, or nobody recorded who did. */
  rows: RowOf<{ part: string; by: string | null; at: string }>[];
  total: number;
  all: number;
};
const CORNERS: Record<string, CornerStyle> = {
  tight: 'compact',
  standard: 'standard',
  soft: 'rounded',
};
type Json = Record<string, unknown>;
const isJson = (v: unknown): v is Json =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
const count = (v: unknown): v is number =>
  Number.isSafeInteger(v) && (v as number) >= 0;

export function looksPageFrom(
  value: unknown,
  pictureOf: (id: string) => (slot: string, stamp: string) => string,
): Raw | null {
  if (
    !isJson(value) ||
    value.status !== 'ok' ||
    !Array.isArray(value.rows) ||
    !count(value.total) ||
    !count(value.everything)
  )
    return null;
  const rows = value.rows.flatMap((r: unknown): Raw['rows'] => {
    if (!isJson(r)) return [];
    const id = text(r.id);
    const label = text(r.name);
    if (!id || !label) return [];
    const mark = isJson(r.mark) ? r.mark : {};
    const colour = text(mark.color);
    const logo = text(mark.logo);
    const last = isJson(r.last) ? r.last : null;
    const part = text(last?.part);
    const at = text(last?.at);
    return [
      {
        id,
        label,
        mark: {
          colour:
            colour && /^#[0-9a-f]{6}$/i.test(colour)
              ? colour.toUpperCase()
              : null,
          corners: CORNERS[String(mark.corner)] ?? 'standard',
          logo: logo && pictureOf(id)('logo', logo),
        },
        last:
          part && at
            ? { part, at, by: last?.mine === true ? null : text(last?.by) }
            : null,
      },
    ];
  });
  return { rows, total: value.total, all: value.everything };
}
