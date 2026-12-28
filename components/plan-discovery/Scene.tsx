'use client';

/*
 * The template while it is being written, as a place. The meals of the day stand on a hill, in the light of their own hours.
 * The hill is the goal: it goes down for a cut, up for a bulk, stays level to maintain, dips and comes back for a recomp.
 * Every tag brings one thing into the view. Nothing here moves unless the template changed.
 */
import { animate } from 'motion/react';
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Goal, VersionFacts } from '../../lib/plan-discovery/types';
import { TAG_WORD } from '../../lib/plan-discovery/write';
import type { Locale } from './copy';
import { FoodGlyph } from './art';
import { css, foodsOf } from './kit';
import { shownPlates } from './figures';
import { lightOf } from './hours';
import { calm } from './move';

/** Heights along the day, 0 at the top. Front hill, then the one behind it. */
const LAND: Record<Goal | 'none', [number[], number[]]> = {
  cut: [
    [0.33, 0.37, 0.52, 0.69, 0.75],
    [0.2, 0.34, 0.5, 0.5, 0.6],
  ],
  bulk: [
    [0.75, 0.69, 0.52, 0.37, 0.33],
    [0.6, 0.5, 0.5, 0.34, 0.2],
  ],
  maintain: [
    [0.53, 0.5, 0.52, 0.54, 0.51],
    [0.42, 0.34, 0.4, 0.32, 0.4],
  ],
  recomp: [
    [0.42, 0.57, 0.68, 0.57, 0.42],
    [0.5, 0.34, 0.3, 0.36, 0.52],
  ],
  none: [
    [0.62, 0.6, 0.62, 0.63, 0.61],
    [0.52, 0.5, 0.46, 0.5, 0.52],
  ],
};
const ends = (y: readonly number[]) => [
  2 * y[0]! - y[1]!,
  ...y,
  2 * y.at(-1)! - y.at(-2)!,
];
/** The height of the hill at one moment of the day: the same curve that is drawn. */
export function heightAt(y: readonly number[], t: number) {
  const p = ends(y);
  const at = Math.min(3.9999, Math.max(0, t * 4));
  const i = Math.floor(at);
  const u = at - i;
  const [a, b, c, d] = [p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!];
  return (
    0.5 *
    (2 * b +
      (c - a) * u +
      (2 * a - 5 * b + 4 * c - d) * u * u +
      (3 * b - a - 3 * c + d) * u * u * u)
  );
}
const curve = (y: readonly number[], rtl: boolean) => {
  const p = ends(y);
  const X = (n: number) => (rtl ? 100 - n * 25 : n * 25);
  let out = `M${X(0)} ${y[0]! * 100}`;
  for (let i = 0; i < 4; i++)
    out += `C${X(i + 1 / 3)} ${(p[i + 1]! + (p[i + 2]! - p[i]!) / 6) * 100} ${X(i + 2 / 3)} ${(p[i + 2]! - (p[i + 3]! - p[i + 1]!) / 6) * 100} ${X(i + 1)} ${p[i + 2]! * 100}`;
  return out;
};

export function Scene({
  version,
  goal,
  tags,
  locale,
}: {
  version: VersionFacts;
  goal: Goal | null;
  tags: readonly string[];
  locale: Locale;
}) {
  const rtl = locale === 'ar';
  const root = useRef<HTMLDivElement>(null);
  const now = useRef<[number[], number[]] | null>(null);
  const plates = useMemo(() => shownPlates(version), [version]);
  const beads = useMemo(() => {
    // As everywhere on the page, a bigger meal is drawn bigger.
    const size = plates.map((p) => 24 + Math.min(1, p.kcal / 900) * 32);
    const all = size.reduce((a, b) => a + b, 0);
    return plates.map((plate, i) => {
      const before = size.slice(0, i).reduce((a, b) => a + b, 0);
      const t = 0.09 + ((before + size[i]! / 2) / all) * 0.82;
      return {
        plate,
        t,
        /** The part of the width its name may take. */
        room: (size[i]! / all) * 0.82,
        size: Math.round(size[i]!),
        light: lightOf(plates, i),
        food: foodsOf(version, plate)[0],
      };
    });
  }, [plates, version]);
  // Leaves grow between the meals, never under one.
  const gaps = useMemo(
    () =>
      beads
        .slice(1)
        .map((b, i) => (beads[i]!.t + b.t) / 2)
        .filter((_, i, all) => all.length < 4 || i % 2 === 0)
        .slice(0, 3),
    [beads],
  );
  useLayoutEffect(() => {
    const node = root.current!;
    const to = LAND[goal ?? 'none'];
    const from = now.current ?? [to[0].map(() => 1.12), to[1].map(() => 1.05)];
    const paths = {
      front: node.querySelector('[data-land=front]')!,
      back: node.querySelector('[data-land=back]')!,
      edge: node.querySelector('[data-land=edge]')!,
    };
    const riders = [...node.querySelectorAll<HTMLElement>('[data-at]')];
    const tall = node.querySelector<HTMLElement>('.d3-land')!.offsetHeight;
    const put = (k: number) => {
      const y = to.map((line, l) =>
        line.map((v, i) => from[l]![i]! + (v - from[l]![i]!) * k),
      ) as [number[], number[]];
      now.current = y;
      const front = curve(y[0], rtl);
      paths.front.setAttribute('d', `${front}V130H${rtl ? 100 : 0}Z`);
      paths.edge.setAttribute('d', front);
      paths.back.setAttribute('d', `${curve(y[1], rtl)}V130H${rtl ? 100 : 0}Z`);
      for (const rider of riders)
        rider.style.transform = `translateY(${(heightAt(y[rider.dataset.on === 'back' ? 1 : 0], Number(rider.dataset.at)) * tall).toFixed(1)}px)`;
    };
    if (calm()) return put(1);
    put(0);
    const run = animate(0, 1, {
      type: 'spring',
      duration: 0.7,
      bounce: 0.16,
      onUpdate: put,
    });
    return () => run.stop();
  }, [goal, rtl, tags]);
  return (
    <div ref={root} className="d3-scene" data-goal={goal ?? 'none'} aria-hidden>
      <div className="d3-sky" style={css({ '--to': rtl ? 'left' : 'right' })}>
        <i />
        <i />
      </div>
      <span className="d3-sun" />
      {tags.includes('ramadan') && (
        <svg className="d3-prop" data-prop="ramadan" viewBox="0 0 34 70">
          <path d="M17 0v22" />
          <path d="M10 28a7 6 0 0 1 14 0z" />
          <path d="M10 28h14l3 9-3 13H10L7 37z" />
          <path d="M14 50v5h6v-5" />
          <circle data-glow cx="17" cy="39" r="4.500" />
        </svg>
      )}
      {tags.includes('quick') && (
        <svg className="d3-prop" data-prop="quick" viewBox="0 0 120 40">
          <path pathLength={1} d="M4 34C40 28 76 18 112 6" />
          <circle cx="112" cy="6" r="3" />
        </svg>
      )}
      <div className="d3-land">
        {tags.includes('egyptian') && (
          <span
            className="d3-rider"
            data-on="back"
            data-at="0.6"
            style={css({ '--t': 0.6 })}
          >
            <svg className="d3-prop" data-prop="egyptian" viewBox="0 0 120 60">
              <path d="M42 60 74 8l34 52z" />
              <path data-shade d="m74 8 34 52H84z" />
              <path d="M8 60 30 26l21 34z" />
              <path data-shade d="m30 26 21 34H37z" />
            </svg>
          </span>
        )}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <path data-land="back" />
          <path data-land="front" />
          <path data-land="edge" vectorEffect="non-scaling-stroke" />
        </svg>
        {tags.includes('vegetarian') &&
          gaps.map((t, i) => (
            <span
              key={t}
              className="d3-rider"
              data-at={t}
              style={css({ '--t': t, '--i': i })}
            >
              <svg
                className="d3-prop"
                data-prop="vegetarian"
                viewBox="0 0 26 30"
              >
                <path d="M13 30V14" />
                <path data-leaf d="M13 17C5 17 2 12 2 6c7 0 11 3 11 11z" />
                <path data-leaf d="M13 14c0-7 4-10 11-11 0 7-4 11-11 11z" />
              </svg>
            </span>
          ))}
        {tags.includes('budget') && (
          <span
            className="d3-rider"
            data-at="0.07"
            style={css({ '--t': 0.07 })}
          >
            <svg className="d3-prop" data-prop="budget" viewBox="0 0 34 34">
              {[26, 19, 12].map((y, i) => (
                <g key={y} style={css({ '--i': i })}>
                  <path d={`M4 ${y}v4c0 2.500 6 4 13 4s13-1.500 13-4v-4`} />
                  <ellipse cx="17" cy={y} rx="13" ry="4.200" />
                </g>
              ))}
            </svg>
          </span>
        )}
        {tags.includes('student') && (
          <span
            className="d3-rider"
            data-at="0.93"
            style={css({ '--t': 0.93 })}
          >
            <svg className="d3-prop" data-prop="student" viewBox="0 0 40 28">
              <path
                data-cover
                d="M20 28C15 24 8 23 1 24V8l19 3 19-3v16c-7-1-14 0-19 4z"
              />
              <path data-page d="M20 25C15 21 9 20 3 21V4c6-1 12 0 17 4z" />
              <path
                data-page
                data-shade
                d="M20 25c5-4 11-5 17-4V4c-6-1-12 0-17 4z"
              />
            </svg>
          </span>
        )}
        {beads.map(({ plate, t, room, size, light, food }, i) => (
          <span
            key={i}
            className="d3-rider"
            data-at={t}
            style={css({ '--t': t, '--i': i, '--room': room })}
          >
            <i
              className="d3-bead"
              data-hour={light['data-hour']}
              style={{ ...light.light, inlineSize: size, blockSize: size }}
            >
              <FoodGlyph food={food} size={Math.round(size * 0.46)} />
            </i>
            <small>{plate.name[locale]}</small>
          </span>
        ))}
        {tags
          .filter(
            (tag) =>
              ![
                'ramadan',
                'quick',
                'egyptian',
                'vegetarian',
                'budget',
                'student',
              ].includes(tag),
          )
          .slice(0, 2)
          .map((tag, i) => (
            <span
              key={tag}
              className="d3-rider"
              data-at={0.5 - i * 0.24}
              data-on="back"
              style={css({ '--t': 0.5 - i * 0.24 })}
            >
              <b className="d3-flag">{TAG_WORD[locale][tag] ?? tag}</b>
            </span>
          ))}
      </div>
    </div>
  );
}
