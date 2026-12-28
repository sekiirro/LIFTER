/*
 * Pictures of an update are kept in a private place and named by it (`storage://…`). People see them through one address
 * of this app, which asks the database each time whether this person gets an update that shows the picture. No address
 * that works for anybody is ever handed out.
 */
import type { Release, Screen } from '../platform-owner/releases';

export const MEDIA_BUCKET = 'po-release-media';
const STORED = `storage://${MEDIA_BUCKET}/`;
export const MEDIA_PATH = '/api/release-media/';
const NAME = /^[\w-]{1,80}\.(?:png|jpg|webp|gif)$/;
export const mediaName = (value: string) => (NAME.test(value) ? value : null);

/** The name of a picture in the private place, however it is written; null for any other address. */
export function inPrivate(src: string): string | null {
  for (const before of [STORED, MEDIA_PATH])
    if (src.startsWith(before)) return mediaName(src.slice(before.length));
  return null;
}

const screensWith = (screens: Screen[], rewrite: (src: string) => string) =>
  screens.map((s) => ({
    ...s,
    blocks: s.blocks.map((b) =>
      b.type === 'image' || b.type === 'video'
        ? { ...b, src: rewrite(b.src) }
        : b.type === 'compare'
          ? { ...b, before: rewrite(b.before), after: rewrite(b.after) }
          : b,
    ),
  }));
function rewritten<R extends Release>(
  r: R,
  rewrite: (src: string) => string,
): R {
  return {
    ...r,
    screens: screensWith(r.screens ?? [], rewrite),
    screensByPortal: Object.fromEntries(
      Object.entries(r.screensByPortal ?? {}).flatMap(([p, screens]) =>
        screens ? [[p, screensWith(screens, rewrite)]] : [],
      ),
    ),
  };
}
const change = (to: string) => (src: string) => {
  const name = inPrivate(src);
  return name ? `${to}${name}` : src;
};
export const toShown = <R extends Release>(r: R): R =>
  rewritten(r, change(MEDIA_PATH));
export const fromShown = <R extends Release>(r: R): R =>
  rewritten(r, change(STORED));
