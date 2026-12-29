/** From the page's words for a change to the database's. null: something in it is not a change the look knows. */
import { SAVED_CORNERS } from './workspace-studio-model';
import { THEME_ASSET_SLOTS } from './themes';

const PLAIN_COLOUR = '#0071E3';
const TEXTS = new Set(['nameEn', 'nameAr', 'altEn', 'altAr']);
const PLACES = new Set([
  'logo',
  'banner',
  ...THEME_ASSET_SLOTS.map((s) => s.id),
]);
/** What the owner of a workspace may change of its look. The rest is LIFTER's, and the database checks it again. */
export const OWN_PARTS: ReadonlySet<string> = new Set([
  'colour',
  ...TEXTS,
  'img:logo',
  'img:banner',
]);
const isVersion = (v: unknown): v is number =>
  Number.isSafeInteger(v) && (v as number) >= 0;

export function changesToSend(
  list: unknown,
  seenAll: unknown,
): {
  changes: Record<string, string | null>;
  seen: Record<string, number>;
} | null {
  if (!Array.isArray(list) || !list.length || list.length > 40) return null;
  if (!seenAll || typeof seenAll !== 'object') return null;
  const seen: Record<string, number> = {};
  for (const [part, v] of Object.entries(seenAll)) {
    if (!isVersion(v)) return null;
    seen[part] = v;
  }
  const changes: Record<string, string | null> = {};
  for (const c of list as { part?: unknown; to?: unknown; seen?: unknown }[]) {
    const part = c?.part;
    const to = c?.to;
    if (typeof part !== 'string' || !isVersion(c.seen)) return null;
    if (!(to === null || typeof to === 'string')) return null;
    seen[part] = c.seen;
    if (part === 'colour') {
      const colour = (to ?? PLAIN_COLOUR).toUpperCase();
      if (!/^#[0-9A-F]{6}$/.test(colour)) return null;
      changes[part] = colour;
    } else if (part === 'corners') {
      if (to === null || !Object.hasOwn(SAVED_CORNERS, to)) return null;
      changes[part] = SAVED_CORNERS[to as keyof typeof SAVED_CORNERS];
    } else if (part === 'tone') {
      if (!['neutral', 'warm', 'cool'].includes(to ?? '')) return null;
      changes[part] = to;
    } else if (part === 'signin') {
      if (!['smoke', 'coach'].includes(to ?? '')) return null;
      changes[part] = to;
    } else if (TEXTS.has(part)) {
      if ((to ?? '').length > 1000) return null;
      changes[part] = (to ?? '').trim();
    } else if (part.startsWith('img:') && PLACES.has(part.slice(4)))
      /* The picture itself was sent before, into this person's own draft. */
      changes[part] = to === null ? null : 'put';
    else return null;
  }
  return { changes, seen };
}
