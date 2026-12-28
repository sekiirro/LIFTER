/** Where a workspace's own pictures go, and how one is cut to its place in the browser before it is sent. */
import {
  ASSET_LIMITS,
  ASSET_SLOTS,
  LOGIN_COACH_SLOT,
} from '../../../lib/platform-owner/themes';
import type { Locale } from '../../../lib/design/preferences';
import { more } from './more';

export type Slot = {
  id: string;
  w: number;
  h: number;
  name: Record<Locale, string>;
  where: Record<Locale, string>;
  /** Shown when the workspace has none of its own. */
  src: string | null;
  /** The client screen it appears on. */
  screen: 'join' | 'signin' | 'wait';
  /** May stand in its place with room around it, as a logo does. */
  loose?: boolean;
  /** The page shows only the middle of it on the other kind of screen: how wide against high, and where. */
  other?: { ratio: number; on: 'phone' | 'computer' };
};
const own = (id: 'logo' | 'banner', w: number, h: number): Slot => ({
  id,
  w,
  h,
  name: { en: more('en').look.slot[id][0], ar: more('ar').look.slot[id][0] },
  where: { en: more('en').look.slot[id][1], ar: more('ar').look.slot[id][1] },
  src: null,
  screen: 'join',
  loose: id === 'logo',
  ...(id === 'banner'
    ? { other: { ratio: 0.8, on: 'computer' as const } }
    : null),
});
export const LOGO = own('logo', 512, 512);
export const BANNER = own('banner', 1600, 800);
const from = (
  s: (typeof ASSET_SLOTS)[number],
  screen: Slot['screen'],
): Slot => ({
  id: s.id,
  w: s.width,
  h: s.height,
  name: s.name,
  where: {
    en: more('en').look.where(s.id),
    ar: more('ar').look.where(s.id),
  },
  src: s.defaultSrc,
  screen,
});
export const WAITING: Slot[] = ASSET_SLOTS.map((s) => from(s, 'wait'));
export const COACH: Slot = {
  ...from(LOGIN_COACH_SLOT, 'signin'),
  name: {
    en: more('en').look.signin.picture,
    ar: more('ar').look.signin.picture,
  },
  src: null,
  other: { ratio: 2.4, on: 'phone' },
};
export const SLOTS: Slot[] = [LOGO, BANNER, ...WAITING, COACH];
export const slotOf = (id: string) => SLOTS.find((s) => s.id === id)!;

/** A picture being placed: the whole file, the point of it that sits in the middle of the frame, and how large. */
export type Crop = {
  url: string;
  w: number;
  h: number;
  x: number;
  y: number;
  /** 1 fills the frame exactly. */
  zoom: number;
};
export type Picture = string | Crop;

const cover = (c: Crop, s: Slot) => Math.max(s.w / c.w, s.h / c.h);
export const least = (c: Crop, s: Slot) =>
  s.loose ? Math.min(s.w / c.w, s.h / c.h) / cover(c, s) : 1;
/** Where the whole picture lies, in the frame's own pixels. */
export function lie(c: Crop, s: Slot) {
  const by = cover(c, s) * c.zoom;
  const w = c.w * by;
  const h = c.h * by;
  return { left: s.w / 2 - c.x * w, top: s.h / 2 - c.y * h, w, h };
}
/** Never an empty edge: a side longer than the frame stops at it, a shorter one stays in the middle. */
export function hold(c: Crop, s: Slot): Crop {
  const zoom = Math.max(least(c, s), Math.min(4, c.zoom));
  const by = cover(c, s) * zoom;
  const stop = (at: number, full: number, frame: number) => {
    const half = frame / 2 / full;
    return half >= 0.5 ? 0.5 : Math.max(half, Math.min(1 - half, at));
  };
  return {
    ...c,
    zoom,
    x: stop(c.x, c.w * by, s.w),
    y: stop(c.y, c.h * by, s.h),
  };
}
/** Fewer real pixels than the place needs. */
export const soft = (c: Crop, s: Slot) => cover(c, s) * c.zoom > 1.25;

const TAKES = ['image/jpeg', 'image/png', 'image/webp'];
export const ACCEPT = TAKES.join(',');
const MOST = 20 * 1024 * 1024;
const load = (url: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = no;
    img.src = url;
  });
/** Opens a chosen file in its place, or says why it cannot. */
export async function open(
  file: File,
  slot: Slot,
): Promise<Crop | 'type' | 'big' | 'read'> {
  if (!TAKES.includes(file.type)) return 'type';
  if (file.size > MOST) return 'big';
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    const c = {
      url,
      w: img.naturalWidth,
      h: img.naturalHeight,
      x: 0.5,
      y: 0.5,
      zoom: 1,
    };
    if (!c.w || !c.h) return 'read';
    return hold(slot.loose ? { ...c, zoom: least(c, slot) } : c, slot);
  } catch {
    URL.revokeObjectURL(url);
    return 'read';
  }
}
/** The finished picture, exactly the size of its place and inside the server's limit. */
export async function bake(c: Crop, slot: Slot): Promise<Blob> {
  const img = await load(c.url);
  const canvas = document.createElement('canvas');
  canvas.width = slot.w;
  canvas.height = slot.h;
  const draw = canvas.getContext('2d')!;
  draw.imageSmoothingQuality = 'high';
  const { left, top, w, h } = lie(c, slot);
  draw.drawImage(img, left, top, w, h);
  for (const quality of [0.9, 0.8, 0.65]) {
    const blob = await new Promise<Blob | null>((ok) =>
      canvas.toBlob(ok, 'image/webp', quality),
    );
    if (blob && blob.size <= ASSET_LIMITS.maxBytes) return blob;
  }
  throw new Error('too big');
}
