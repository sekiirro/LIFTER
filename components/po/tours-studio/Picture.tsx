'use client';

/*
 * What a tour looks like: the page it explains, faded into the canvas, with the places it points at still in colour.
 * Pictures are photographs of the sample pages (known.ts), so nothing here loads a page.
 */
import { useMemo } from 'react';
import type {
  Portal,
  Tour,
  TourStep,
} from '../../../lib/platform-owner/releases';
import type { Rect } from '../../../lib/tours/engine';
import type { Device } from '../../../lib/tours/health';
import {
  FRAME,
  heightOf,
  homeDevice,
  pictureOf,
  placeRect,
  type Look,
} from './known';

const PAD = 6;
const grow = (r: Rect): Rect => ({
  x: r.x - PAD,
  y: r.y - PAD,
  width: r.width + PAD * 2,
  height: r.height + PAD * 2,
});
const clamp = (v: number, a: number, b: number) =>
  Math.min(Math.max(v, a), Math.max(a, b));
const around = (list: Rect[]): Rect => {
  const x = Math.min(...list.map((r) => r.x));
  const y = Math.min(...list.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...list.map((r) => r.x + r.width)) - x,
    height: Math.max(...list.map((r) => r.y + r.height)) - y,
  };
};

/** One faded page with some places lit, seen through a window that can move. */
export function Mist({
  portal,
  path,
  device,
  look,
  lit,
  hollow = false,
  focus,
  width,
  height,
  scale,
}: {
  portal: Portal;
  path: string;
  device: Device;
  look: Look;
  /** Places in colour. */
  lit: Rect[];
  /** A place that went missing leaves a hollow. */
  hollow?: boolean;
  /** What the window is on. */
  focus: Rect | null;
  width: number;
  height: number;
  scale: number;
}) {
  const src = pictureOf(portal, path, device, look);
  const wide = FRAME[device].width;
  const tall = heightOf(portal, path, device, look.locale);
  const at = focus ?? {
    x: wide / 2,
    y: height / scale / 2,
    width: 0,
    height: 0,
  };
  const seen =
    lit.length > 1 ? at.height : Math.min(at.height, (height * 0.8) / scale);
  const x = clamp(
    at.x + at.width / 2 - width / scale / 2,
    -28,
    wide - width / scale + 28,
  );
  const y = clamp(
    at.y + seen / 2 - height / scale / 2,
    -22,
    tall - height / scale + 22,
  );
  const move = {
    transform: `scale(${scale}) translate(${-x}px, ${-y}px)`,
    width: wide,
    height: tall,
  };
  const gap = hollow
    ? {
        left: x + (width / scale) * 0.2,
        top: y + (height / scale) * (lit.length ? 0.16 : 0.4),
        width: (width / scale) * 0.6,
        height: 46 / scale,
        borderRadius: 16 / Math.max(scale, 0.4),
      }
    : null;
  return (
    <div className="tg-pic" style={{ width, height }} aria-hidden>
      <div className="tg-win tg-ghost" style={move}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local photograph, sized by its window
          <img
            src={src}
            width={wide}
            height={tall}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
          />
        ) : null}
      </div>
      <div className="tg-fade" />
      <div className="tg-win" style={move}>
        {gap ? <div className="tg-hollow" style={gap} /> : null}
        {lit.map((r) => {
          // A place as big as the page shows its beginning, with the faded page still around it.
          const g = grow({
            ...r,
            height: Math.min(r.height, seen),
            width: Math.min(r.width, wide - r.x),
          });
          return (
            <div
              key={`${g.x}-${g.y}-${g.width}`}
              className="tg-lit"
              style={{
                left: g.x,
                top: g.y,
                width: g.width,
                height: g.height,
                borderRadius: Math.min(18, g.height / 2),
                backgroundImage: `url(${src})`,
                backgroundPosition: `${-g.x}px ${-g.y}px`,
                backgroundSize: `${wide}px ${tall}px`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

/** The face of a tour in the list. `walk` is the step being shown while the owner looks closer, or null at rest. */
export function Face({
  tour,
  look,
  lost,
  walk,
  width,
  height,
}: {
  tour: Tour;
  look: Look;
  /** Steps whose place is gone. */
  lost: readonly number[];
  walk: number | null;
  width: number;
  height: number;
}) {
  const device = homeDevice(tour.portal);
  const placed = useMemo(
    () =>
      tour.steps.map((step, i) => ({
        step,
        gone: lost.includes(i),
        rect:
          step.anchor && !lost.includes(i)
            ? placeRect(
                tour.portal,
                step.path,
                device,
                look.locale,
                step.anchor,
              )
            : null,
      })),
    [tour, lost, device, look.locale],
  );
  // Before the first measure, and on the server: the room is kept by .tg-face.
  if (width < 40) return null;
  const rest = placed.filter((p) => p.rect !== null);
  const lostOne = lost.length ? (placed[lost[0]!] ?? null) : null;
  if (device === 'phone') {
    // Two phones: the light goes from one to the other.
    const gap = 6;
    const each = Math.min(190, (width - gap) / 2);
    const scale = clamp(each / FRAME.phone.width, 0.36, 0.5);
    const sides = [0, 1].map((side) => {
      // At rest a broken tour shows what is missing first: it is also the step that opens.
      if (walk === null)
        return lostOne
          ? ([lostOne, rest[0]][side] ?? null)
          : (rest[side] ?? placed[side] ?? null);
      const i =
        walk % 2 === side ? walk : walk + (walk + 1 < placed.length ? 1 : -1);
      return placed[i] ?? null;
    });
    return (
      <div className="tg-phones" style={{ height, gap }}>
        {sides.map((p, side) =>
          p ? (
            <Mist
              key={side}
              portal={tour.portal}
              path={p.step.path}
              device="phone"
              look={look}
              lit={
                p.rect && (walk === null || walk % 2 === side) ? [p.rect] : []
              }
              hollow={p.gone}
              focus={p.rect}
              width={each}
              height={height}
              scale={scale}
            />
          ) : null,
        )}
      </div>
    );
  }
  const now = walk === null ? lostOne : placed[walk];
  const first = now ?? rest[0] ?? placed[0];
  if (!first) return <div style={{ height }} />;
  const page = first.step.path;
  const here = now
    ? now.rect
      ? [now.rect]
      : []
    : sameView(rest, page, width, height);
  const box = here.length ? around(here) : null;
  const scale = box ? fit(box, width, height) : 0.42;
  return (
    <Mist
      key={page}
      portal={tour.portal}
      path={page}
      device="desktop"
      look={look}
      lit={here}
      hollow={Boolean(now?.gone)}
      focus={box}
      width={width}
      height={height}
      scale={scale}
    />
  );
}

const fit = (box: Rect, width: number, height: number) =>
  clamp(
    Math.min(
      (width * 0.92) / (box.width + 24),
      (height * 0.76) / (Math.min(box.height, 460) + 24),
    ),
    box.width > 900 ? 0.24 : 0.33,
    0.62,
  );

/** The first place, and the ones after it that still fit beside it at a size that can be read. */
function sameView(
  list: { step: TourStep; rect: Rect | null }[],
  page: string,
  width: number,
  height: number,
): Rect[] {
  const here: Rect[] = [];
  for (const p of list) {
    if (!p.rect || p.step.path !== page) continue;
    if (here.length === 0) {
      here.push(p.rect);
      continue;
    }
    const all = around([...here, p.rect]);
    if (all.width * 0.36 <= width * 0.96 && all.height * 0.36 <= height * 0.86)
      here.push(p.rect);
  }
  return here;
}

/** The smallest picture of a place: only the thing itself. */
export function Chip({
  portal,
  path,
  anchor,
  look,
  device: asked,
  gone,
}: {
  portal: Portal;
  path: string;
  anchor: string | null;
  look: Look;
  device?: Device;
  gone?: boolean;
}) {
  if (gone) return <span className="tg-chip" data-kind="gone" aria-hidden />;
  if (anchor === null)
    return <span className="tg-chip" data-kind="middle" aria-hidden />;
  const home = asked ?? homeDevice(portal);
  const other = home === 'phone' ? 'desktop' : 'phone';
  const device = placeRect(portal, path, home, look.locale, anchor)
    ? home
    : other;
  const r = placeRect(portal, path, device, look.locale, anchor);
  // On the page, but not in its last photograph.
  if (!r) return <span className="tg-chip" data-kind="unseen" aria-hidden />;
  const W = 46;
  const H = 34;
  const scale = clamp(
    Math.max(W / r.width, H / Math.min(r.height, 900)),
    0.22,
    0.66,
  );
  // Text starts on the reading side, so a wide place shows its beginning.
  const spare = r.width - W / scale;
  const x =
    r.x + (spare > 0 && look.locale === 'en' ? 0 : spare / (spare > 0 ? 1 : 2));
  const y = r.y + Math.min(0, (r.height - H / scale) / 2);
  return (
    <span className="tg-chip" aria-hidden>
      <span
        className="tg-win"
        style={{
          transform: `scale(${scale}) translate(${-x}px, ${-y}px)`,
          width: FRAME[device].width,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a local photograph, sized by its window */}
        <img
          src={pictureOf(portal, path, device, look) ?? undefined}
          width={FRAME[device].width}
          height={heightOf(portal, path, device, look.locale)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      </span>
    </span>
  );
}
