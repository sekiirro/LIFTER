'use client';

/* Inside Nutrition Lab: the client's day being filled, always in sight. A meal taken from any plan flies here and takes its place in the day. */
import { Check, X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { SLOTS } from '../../lib/plan-discovery/slots';
import { discoveryCopy, num } from './copy';
import { FoodGlyph } from './art';
import { css, Face, firstName, foodsOf } from './kit';
import { words } from './words';
import { lightOf } from './hours';
import { calm, GLIDE } from './move';
import { Roll } from './Roll';
import type { RoomState } from './Room';

export function DayTray({
  state,
  name,
  target,
}: {
  state: RoomState;
  name: string;
  target: number | null;
}) {
  const { d, held, onApply, arrive } = state;
  const c = discoveryCopy(d.locale);
  const w = words(d.locale);
  const taken = [...held.taken].sort(
    (a, b) => SLOTS.indexOf(a.plate.slot) - SLOTS.indexOf(b.plate.slot),
  );
  const sum = taken.reduce((t, x) => t + Math.round(x.plate.all.kcal), 0);
  const full = Math.max(target ?? 2000, sum) * 1.06;
  const strip = useRef<HTMLDivElement>(null);
  const places = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const was = places.current;
    const meal = arrive();
    const next = new Map<string, DOMRect>();
    for (const node of strip.current?.querySelectorAll<HTMLElement>(
      '[data-meal]',
    ) ?? []) {
      const id = node.dataset.meal!;
      const skin = node.querySelector<HTMLElement>('.d3-skin')!;
      for (const run of skin.getAnimations()) run.cancel();
      const to = skin.getBoundingClientRect();
      next.set(id, to);
      const from = was.get(id) ?? (meal?.key === id ? meal.from : null);
      if (
        !from ||
        calm() ||
        (Math.abs(from.left - to.left) < 1 &&
          Math.abs(from.width - to.width) < 1)
      )
        continue;
      const fresh = !was.has(id);
      node.style.zIndex = fresh ? '3' : '';
      skin.animate(
        [
          {
            transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`,
            width: `${from.width}px`,
            height: `${from.height}px`,
          },
          {
            transform: 'none',
            width: `${to.width}px`,
            height: `${to.height}px`,
          },
        ],
        GLIDE,
      );
    }
    places.current = next;
  });
  const left = (target ?? 0) - sum;
  return (
    <section
      className="nt-daybar d3-tray"
      data-filled={taken.length > 0 || undefined}
    >
      <Face name={name} size={40} />
      <div className="nt-daybar-says">
        <h2>
          {w.yourDay} <bdi>{firstName(name)}</bdi>
        </h2>
        <p>
          {taken.length ? (
            <>
              <b>
                <Roll value={sum} />
              </b>{' '}
              {target !== null && (
                <>
                  / <bdi>{num(target)}</bdi> {c.kcal}
                </>
              )}
            </>
          ) : (
            target !== null && (
              <>
                <bdi>{num(target)}</bdi> {c.kcal} ·{' '}
                <bdi>{num(d.target?.protein ?? 0)}</bdi> {c.g} {c.protein}
              </>
            )
          )}
        </p>
      </div>
      <div ref={strip} className="nt-daybar-track">
        {taken.length ? (
          <ol className="d3-plates" style={css({ '--len': sum / full })}>
            {taken.map((t, i) => {
              const version = t.entry.versions.find(
                (v) => v.version === t.version,
              )!;
              const { light, ...hour } = lightOf(
                taken.map((x) => x.plate),
                i,
              );
              return (
                <li
                  key={`${t.from.id}:${t.mealId}`}
                  className="d3-plate"
                  data-meal={`${t.from.id}:${t.mealId}`}
                  {...hour}
                  style={{ ...light, ...css({ '--w': t.plate.all.kcal }) }}
                >
                  <i className="d3-skin" />
                  <button
                    type="button"
                    className="d3-lid"
                    aria-label={`${w.close}: ${t.plate.name[d.locale]}`}
                    onClick={() => held.take(t)}
                  >
                    <span>
                      <FoodGlyph
                        food={foodsOf(version, t.plate)[0]}
                        size={18}
                      />
                    </span>
                    <X size={16} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <p>{w.emptyDay}</p>
        )}
        {target !== null && (
          <u
            style={{ insetInlineStart: `${(target / full) * 100}%` }}
            aria-hidden
          />
        )}
      </div>
      {taken.length > 0 && onApply && (
        <>
          {target !== null && (
            <p className="nt-daybar-left" data-over={left < -25 || undefined}>
              {Math.abs(left) <= 25
                ? w.exact
                : left > 0
                  ? w.left(num(left))
                  : w.over(num(-left))}
            </p>
          )}
          <button
            type="button"
            className="nt-go"
            onClick={() => held.applyDay()}
          >
            <Check size={17} aria-hidden />
            {w.putDay}
          </button>
        </>
      )}
    </section>
  );
}
