'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import {
  Body,
  calm,
  drawPlaces,
  drop,
  keep,
  onTheme,
  readTones,
  Spring,
  ZONES,
  type Grams,
  type Tones,
  type Zone,
} from './grain';
import type { Arranged } from './arrange';

export type Drawn = {
  id: string;
  /** Grams or millilitres. */
  basis: number;
  /** In a hundred. */
  per100: Grams;
  hollow: boolean;
  /** Still being written: empty places up to a hundred, and what does not fit stands outside. */
  writing?: boolean;
};
type Props = {
  foods: readonly Drawn[];
  layout: Arranged;
  width: number;
  height: number;
  lit: Zone | null;
  /** The next change follows the hand and does not wait for a spring. */
  direct?: boolean;
  onPull?: (basis: number, done: boolean) => void;
  onHold?: (held: boolean) => void;
};

const BLOOM = 1 / 9;
const NEAR = 30;

/** Up to four foods on one canvas and one scale, so a gram is the same size in all of them. */
export function Grains({
  foods,
  layout,
  width,
  height,
  lit,
  direct,
  onPull,
  onHold,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bodiesRef = useRef(new Map<string, Body>());
  const pitch = useRef(new Spring(layout.pitch, layout.pitch, 0.42));
  const ghost = useRef(new Spring(0, 0, 0.3));
  const edge = useRef({ show: new Spring(0, 0, 0.18), angle: 0 });
  const held = useRef<{ from: number; root: number; pitch: number } | null>(
    null,
  );
  const tick = useRef<((dt: number) => boolean) | null>(null);
  const paint = useRef<(() => void) | null>(null);
  const size = useRef({ width, height });
  const latest = useRef({ foods, layout, onPull, onHold });
  useLayoutEffect(() => {
    latest.current = { foods, layout, onPull, onHold };
  });

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    let tones: Tones = readTones(el);
    const soft = document.createElement('canvas');
    const shine = soft.getContext('2d');
    paint.current = () => {
      const { width: w, height: h } = size.current;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const [W, H] = [Math.round(w * ratio), Math.round(h * ratio)];
      if (el.width !== W || el.height !== H) {
        el.width = W;
        el.height = H;
        soft.width = Math.max(1, Math.ceil(w * BLOOM));
        soft.height = Math.max(1, Math.ceil(h * BLOOM));
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const p = pitch.current.now;
      const look = {
        pitch: p,
        counted: Math.max(1.6, p * 0.84),
        rest: Math.max(1.6, p * 0.44),
        water: true,
      };
      const glows = tones.bloom > 0 && shine;
      if (glows) {
        shine.setTransform(1, 0, 0, 1, 0, 0);
        shine.clearRect(0, 0, soft.width, soft.height);
      }
      for (const body of bodiesRef.current.values()) {
        const [x, y] = [body.x.now, body.y.now];
        if (body.writing && ghost.current.now > 0.01)
          drawPlaces(
            ctx,
            x,
            y,
            p,
            body.front.now,
            tones,
            0.55 * ghost.current.now,
          );
        body.draw(
          ctx,
          x,
          y,
          { ...look, water: !body.writing, places: body.writing },
          tones,
          glows ? { ctx: shine, scale: BLOOM } : undefined,
        );
      }
      if (glows) {
        // Light belongs to the food: the same points, out of focus, behind themselves.
        ctx.globalCompositeOperation = 'destination-over';
        // Close together their light adds up, so each gives less of it.
        ctx.globalAlpha = tones.bloom * Math.min(1, Math.max(0.35, p / 13));
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(soft, 0, 0, soft.width / BLOOM, soft.height / BLOOM);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
      const grip = edge.current;
      const only = bodiesRef.current.values().next().value;
      if (grip.show.now > 0.01 && only) {
        const r = only.radius(p) + p * 0.9;
        ctx.globalAlpha = grip.show.now;
        ctx.strokeStyle = tones.edge;
        ctx.lineCap = 'round';
        ctx.lineWidth = 3;
        const half = Math.min(0.5, 26 / r) * (0.6 + 0.4 * grip.show.now);
        ctx.beginPath();
        ctx.arc(
          only.x.now,
          only.y.now,
          r,
          grip.angle - half,
          grip.angle + half,
        );
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    };
    tick.current = (dt) => {
      let busy = pitch.current.step(dt, 0.004);
      busy = ghost.current.step(dt, 0.004) || busy;
      busy = edge.current.show.step(dt, 0.01) || busy;
      for (const [id, body] of bodiesRef.current) {
        const moving = body.step(dt);
        if (!moving && body.leaving) bodiesRef.current.delete(id);
        busy = moving || busy;
      }
      paint.current?.();
      return busy;
    };
    const off = onTheme(() => {
      tones = readTones(el);
      paint.current?.();
    });
    paint.current();
    return () => {
      off();
      if (tick.current) drop(tick.current);
      tick.current = paint.current = null;
    };
  }, []);

  const wasDirect = direct ?? false;
  useLayoutEffect(() => {
    const all = bodiesRef.current;
    const quiet = calm();
    const opening = all.size === 0;
    const sized =
      size.current.width !== width || size.current.height !== height;
    size.current = { width, height };
    if (!held.current) pitch.current.to = layout.pitch;
    if (opening || quiet) pitch.current.jump(layout.pitch);
    ghost.current.to = foods.some((food) => food.writing) ? 1 : 0;
    const wanted = new Set(foods.map((food) => food.id));
    // One food giving way to another is the same place in new tones; it never leaves and arrives.
    const gone = [...all].filter(
      ([id, body]) => !body.leaving && !wanted.has(id),
    );
    const come = foods.filter((food) => !all.has(food.id));
    if (gone.length === 1 && come.length === 1) {
      all.delete(gone[0]![0]);
      all.set(come[0]!.id, gone[0]![1]);
    }
    for (const [id, body] of all)
      if (!wanted.has(id) && !body.leaving) body.leave();
    foods.forEach((food, i) => {
      const place = layout.places[i];
      if (!place) return;
      let body = all.get(food.id);
      const isNew = !body;
      if (!body) all.set(food.id, (body = new Body()));
      body.leaving = false;
      body.writing = food.writing === true;
      if (isNew || body.leaving || sized) {
        body.x.jump(place.x);
        body.y.jump(place.y);
      }
      body.x.to = place.x;
      body.y.to = place.y;
      body.hollow.to = food.hollow ? 1 : 0;
      const per = food.basis / 100;
      const { fat, protein, carbs } = food.per100;
      body.aim(
        food.writing ? fat + protein + carbs : food.basis,
        { fat: fat * per, protein: protein * per, carbs: carbs * per },
        { still: quiet, direct: wasDirect },
      );
    });
    if (quiet) {
      for (const [id, body] of all) if (body.leaving) all.delete(id);
      ghost.current.jump(ghost.current.to);
      paint.current?.();
    }
    if (tick.current) keep(tick.current);
  });

  useEffect(() => {
    for (const body of bodiesRef.current.values())
      body.light.forEach((spring, i) => {
        spring.to =
          lit === null ? 1 : ZONES[i] === lit ? 1 : i === 3 ? 0.35 : 0.22;
        if (calm()) spring.jump(spring.to);
      });
    if (tick.current) keep(tick.current);
  }, [lit, foods]);

  const pullable = Boolean(onPull) && foods.length === 1;
  useEffect(() => {
    const el = host.current;
    if (!el || !pullable) return;
    const where = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      const body = bodiesRef.current.values().next().value;
      if (!body) return null;
      const dx = event.clientX - box.left - body.x.now;
      const dy = event.clientY - box.top - body.y.now;
      return {
        far: Math.hypot(dx, dy),
        angle: Math.atan2(dy, dx),
        radius: body.radius(pitch.current.now),
      };
    };
    const show = (on: boolean) => {
      const to = on ? 1 : 0;
      if (edge.current.show.to !== to) edge.current.show.to = to;
      el.style.cursor = on ? (held.current ? 'grabbing' : 'grab') : '';
      if (tick.current) keep(tick.current);
    };
    const move = (event: PointerEvent) => {
      const at = where(event);
      if (!at) return;
      const pull = held.current;
      if (pull) {
        edge.current.angle = at.angle;
        const root = Math.max(1, pull.root + (at.far - pull.from) / pull.pitch);
        latest.current.onPull?.(root * root, false);
        show(true);
        return;
      }
      if (event.pointerType === 'touch') return;
      const near = Math.abs(at.far - at.radius) < NEAR;
      if (near) edge.current.angle = at.angle;
      show(near);
    };
    const down = (event: PointerEvent) => {
      const at = where(event);
      const food = latest.current.foods[0];
      // A finger scrolls. The edge is for a pointer that can see it before it holds it.
      if (!at || !food || event.button !== 0 || event.pointerType === 'touch')
        return;
      if (Math.abs(at.far - at.radius) > NEAR) return;
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      held.current = {
        from: at.far,
        root: Math.sqrt(food.basis),
        pitch: pitch.current.now,
      };
      pitch.current.jump(pitch.current.now);
      edge.current.angle = at.angle;
      latest.current.onHold?.(true);
      show(true);
    };
    const up = (event: PointerEvent) => {
      if (!held.current) return;
      const at = where(event);
      const pull = held.current;
      held.current = null;
      if (at) {
        const root = Math.max(1, pull.root + (at.far - pull.from) / pull.pitch);
        latest.current.onPull?.(root * root, true);
      }
      latest.current.onHold?.(false);
      pitch.current.to = latest.current.layout.pitch;
      show(event.pointerType !== 'touch');
    };
    const leave = () => !held.current && show(false);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
      el.style.cursor = '';
    };
  }, [pullable]);

  return (
    <div ref={host} className="gm-grains" style={{ width, height }} aria-hidden>
      <canvas ref={canvas} style={{ width, height }} />
    </div>
  );
}
