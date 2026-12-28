import type {
  Currency,
  Kind,
  Level,
  Market,
  Pack,
  Person,
  Shop,
  Terms,
  Version,
} from '../../components/po/packages/range/model';
import { tierLabel } from '../packages/tier-label';

/** The Packages page, from what `po_packages_page` answers. Pure. Anything it does not know makes the whole read fail: half a price list is worse than none. */
type Raw = Record<string, unknown>;
const list = (v: unknown): Raw[] => {
  if (!Array.isArray(v)) throw new Error('shape');
  return v as Raw[];
};
const text = (v: unknown) => {
  if (typeof v !== 'string') throw new Error('shape');
  return v;
};
const whole = (v: unknown) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error('shape');
  return n;
};
const one = <T>(v: unknown, of: readonly T[]) => {
  if (!of.includes(v as T)) throw new Error('shape');
  return v as T;
};
const MARKETS: readonly Market[] = ['Egypt', 'International'];
const KINDS: readonly Kind[] = ['Year-round', 'Promotional'];
const MONEY: readonly Currency[] = ['EGP', 'USD', 'SAR'];
const STATES = ['link', 'waiting', 'ready', 'on', 'frozen', 'ended'] as const;

const version = (v: Raw): Version => ({
  id: text(v.id),
  n: whole(v.n),
  at: text(v.at),
  en: text(v.en),
  ar: text(v.ar),
  getsEn: text(v.gets_en),
  getsAr: text(v.gets_ar),
  minor: whole(v.minor),
  currency: one(v.currency, MONEY),
  bp: whole(v.bp),
});
const person = (p: Raw): Person => {
  const is = one(p.is, STATES);
  return {
    id: text(p.id),
    name: text(p.name),
    v: whole(p.v),
    end: p.end === null ? null : text(p.end),
    ...(is === 'frozen' ? { is: 'on', frozen: true } : { is }),
  };
};
export function shopFrom(raw: unknown): Shop | null {
  try {
    const r = raw as Raw;
    if (r?.status !== 'ok') return null;
    const periods: Shop['periods'] = {
      Egypt: { from: null, to: null },
      International: { from: null, to: null },
    };
    const groups = new Map<string, { market: Market; kind: Kind }>();
    for (const g of list(r.groups)) {
      const at = { market: one(g.market, MARKETS), kind: one(g.type, KINDS) };
      groups.set(text(g.id), at);
      if (at.kind === 'Promotional')
        periods[at.market] = {
          from: (g.from as string | null) ?? null,
          to: (g.to as string | null) ?? null,
        };
    }
    const levels = Object.fromEntries(
      ([1, 2, 3] as const).map((n) => [
        n,
        { en: tierLabel(n, 'en'), ar: tierLabel(n, 'ar') },
      ]),
    ) as Shop['levels'];
    for (const n of list(r.levels))
      if (typeof n.name === 'string')
        levels[one<Level>(n.tier, [1, 2, 3])][
          one<'en' | 'ar'>(n.locale, ['en', 'ar'])
        ] = n.name;
    const packs = list(r.offers).map((o): Pack => {
      const group = groups.get(text(o.group));
      const versions = list(o.versions).map(version);
      /* The one in force stands first, whatever its number. */
      const now = versions.findIndex((v) => v.id === o.current);
      if (!group || now < 0) throw new Error('shape');
      versions.unshift(...versions.splice(now, 1));
      return {
        id: text(o.id),
        ...group,
        level: one<Level>(o.tier, [1, 2, 3]),
        days: whole(o.days),
        months: o.months === null ? null : whole(o.months),
        onSale: o.on === true,
        versions,
        people: list(o.people).map(person),
      };
    });
    return { today: text(r.today), bp: whole(r.rate), packs, levels, periods };
  } catch {
    return null;
  }
}

/** What goes to the database, or null when it could not be a package: it is checked there again. */
export function termsTo(v: unknown): Record<string, string> | null {
  const t = v as Partial<Terms> | null;
  const words = [t?.en, t?.ar, t?.getsEn, t?.getsAr];
  if (
    !t ||
    words.some((x) => typeof x !== 'string') ||
    !Number.isSafeInteger(t.minor) ||
    t.minor! <= 0 ||
    !Number.isSafeInteger(t.bp) ||
    t.bp! < 0 ||
    t.bp! > 10_000 ||
    !MONEY.includes(t.currency!)
  )
    return null;
  const name = (s: string) =>
    s.trim().length > 0 && [...s.trim()].length <= 120;
  if (
    !name(t.en!) ||
    !name(t.ar!) ||
    [t.getsEn!, t.getsAr!].some((s) => [...s].length > 1000)
  )
    return null;
  return {
    en: t.en!.trim(),
    ar: t.ar!.trim(),
    gets_en: t.getsEn!.trim(),
    gets_ar: t.getsAr!.trim(),
    minor: String(t.minor),
    currency: t.currency!,
    bp: String(t.bp),
  };
}
