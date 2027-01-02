/** What a row of the list draws, from the same facts and the same weeks as the client's own page. */
import { parseLook, type Look } from '../../../lib/platform-owner/look';
import type { DiscState } from './Disc';
import { list, rec, str, termFrom, weeksFrom, type Raw } from './live';
import {
  between,
  weeksOfTerm,
  KNOWN,
  named,
  type Bi,
  type Cell,
} from './model';

export type RowPicture = {
  weeks: { s: DiscState; part: number }[];
  /** How much of the subscription has gone by, 0 to 1. */
  lived: number;
  trend: {
    key: string;
    hue: string;
    name: Bi;
    unit: Bi;
    /** Where in the subscription it was measured, 0 to 1, and what it said. */
    points: { at: number; v: number }[];
  } | null;
};
export type RowFacts = {
  today: string;
  now: number;
  rows: Record<
    string,
    {
      picture: RowPicture | null;
      coach: { name: string; look: Look | null } | null;
    }
  >;
};
export const picture = (cells: Cell[]): RowPicture['weeks'] =>
  cells.map((k) => ({
    s: k.type === 'ice' ? 'ice' : k.state,
    part: k.type === 'week' ? k.part : 1,
  }));

export function rowsFrom(raw: Raw): RowFacts | null {
  try {
    if (raw.status !== 'ok') return null;
    const today = str(raw.today)!,
      now = Date.parse(str(raw.now)!);
    const rows: RowFacts['rows'] = {};
    for (const r of list(raw.rows)) {
      const coach = rec(r.coach),
        line = rec(r.line),
        type = str(line.type);
      let pic: RowPicture | null = null;
      if (r.term) {
        /* A gym's owner is sent no prices with the list, and the drawing needs none. */
        const t = termFrom({ price: 0, cur: '-', ...rec(r.term) }),
          ice = (Array.isArray(r.ice) ? r.ice : []).map(
            (i): [string, number] => [
              String((i as unknown[])[0]),
              Number((i as unknown[])[1]),
            ],
          );
        const { cells } = weeksOfTerm(
          t,
          str(r.from),
          ice,
          weeksFrom(r.weeks),
          today,
          now,
        );
        const span =
          t.start && t.end ? Math.max(1, between(t.start, t.end)) : 1;
        const said = type ? named([type])[type]! : null,
          points = (Array.isArray(line.points) ? line.points : []).map((p) => ({
            at: between(t.start!, String((p as unknown[])[0])) / span,
            v: Number((p as unknown[])[1]),
          }));
        pic = {
          weeks: picture(cells),
          lived: t.start
            ? Math.max(0, Math.min(1, between(t.start, today) / span))
            : 0,
          trend:
            said && points.length
              ? {
                  key: said.key,
                  hue: said.hue,
                  name: KNOWN[type!]?.name ?? { en: type!, ar: type! },
                  unit: {
                    en: str(line.unit_en) ?? str(line.unit_ar) ?? '',
                    ar: str(line.unit_ar) ?? str(line.unit_en) ?? '',
                  },
                  points,
                }
              : null,
        };
      }
      rows[String(r.id)] = {
        picture: pic,
        coach: str(coach.name)
          ? { name: coach.name as string, look: parseLook(coach.look) }
          : null,
      };
    }
    return { today, now, rows };
  } catch {
    return null;
  }
}
