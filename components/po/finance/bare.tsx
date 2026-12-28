'use client';

/** Before there is money to show: nothing yet, still on its way, or it did not come. The same stair, drawn and not filled in. */
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { ArrowRight, RotateCw } from 'lucide-react';
import { useFin } from './store';
import { Caption } from './bits';
import type { Body } from './Stage';
import { put } from './words';
import { AT, world, type Slot } from './world';

/** `none`: nothing has happened yet. `wait`: it is being read. `lost`: it could not be read. */
export type Bare = 'none' | 'wait' | 'lost';
type Tread = { x0: number; x1: number; y: number };

export function useBare({
  W,
  H,
  kind,
}: {
  W: number;
  H: number;
  kind: Bare | null;
}) {
  const { rtl, place } = useFin(),
    front = place === 'salaries' && kind !== 'none',
    phone = W < 640;
  const plan = useMemo(() => {
    if (!kind || !W || (place === 'payments' && kind !== 'none')) return null;
    const floor = H - (phone ? 46 : 60);
    if (kind === 'none') {
      const x0 = phone ? 0 : W < 1000 ? 40 : Math.max(300, W * 0.27),
        w = (W - x0) / 3,
        rise = phone ? 74 : Math.min(118, H * 0.15),
        first = phone ? floor - 96 : floor - 132;
      return {
        floor,
        front: false,
        treads: [0, 1, 2].map((i): Tread => ({
          x0: x0 + i * w,
          x1: x0 + (i + 1) * w,
          y: first - i * rise,
        })),
      };
    }
    if (front) {
      const top = phone ? 212 : 210,
        gap = (H - top - 64) / 2;
      return {
        floor: H + 60,
        front: true,
        treads: [0, 1, 2].map((i): Tread => ({
          x0: -60,
          x1: W + 60,
          y: top + i * gap,
        })),
      };
    }
    /* About where the real ones will be, so that they only have to fill in. */
    const xs = phone ? 0 : W < 1000 ? 214 : 300,
      xe = W - (phone ? 78 : Math.max(170, W * 0.15)),
      n = phone ? 8 : 12,
      w = (xe - xs) / n,
      high = phone ? 200 : Math.max(180, Math.min(400, H * 0.5));
    return {
      floor,
      front: false,
      treads: Array.from({ length: n + 1 }, (_, i): Tread => ({
        x0: xs + i * w,
        x1: i === n ? W : xs + (i + 1) * w,
        y: floor - (high * (i + 1)) / (n + 1),
      })),
    };
  }, [W, H, kind, place, front, phone]);
  const scene = useMemo(() => {
    if (!plan || !kind) return null;
    const t = plan.treads,
      steps = new Map<
        number,
        Partial<Slot> & { x0: number; x1: number; y: number }
      >(),
      last = t[t.length - 1]!,
      one = t[0]!;
    t.forEach((s, i) =>
      steps.set(
        (plan.front ? AT.tier : AT.money) + i,
        plan.front
          ? {
              x0: 0,
              x1: W,
              y: s.y,
              melt: 60,
              a: 0.6,
              l: 0,
              r: 0,
              d: 0,
              wide: 1,
            }
          : {
              x0: s.x0,
              x1: s.x1 + (i === t.length - 1 ? 40 : 0),
              y: s.y,
              melt: 900,
              a: kind === 'lost' ? 0.2 : kind === 'none' && !i ? 0.62 : 0.3,
              l: i ? 0 : 24,
              r: i === t.length - 1 ? 110 : 0,
              d: kind === 'none' ? 16 : 10,
            },
      ),
    );
    return {
      bodies: new Map<string, Body>(),
      v: world({
        W,
        H,
        floor: plan.floor,
        rtl,
        people: new Map(),
        steps,
        pool:
          kind === 'none'
            ? {
                x: (one.x0 + one.x1) / 2,
                y: one.y,
                r: (one.x1 - one.x0) * 0.72,
                a: 1,
              }
            : {
                x: W * 0.2,
                y: H * 0.6,
                r: W * 0.24,
                a: kind === 'wait' ? 1 : 0,
              },
        sun: {
          x: W * 0.62,
          y: (one.y + last.y) / 2,
          r: W * 0.56,
          a: kind === 'lost' ? 0.07 : 0.13,
          lean: plan.front ? 0 : -Math.atan2(one.y - last.y, W * 0.7),
          long: 2,
        },
      }),
    };
  }, [plan, kind, W, H, rtl]);
  /** While it is being read the light walks up and down the steps. */
  const sweep = useRef(-1);
  return { kind, plan, scene, sweep, phone, W, H };
}
export type BareState = ReturnType<typeof useBare>;

/** Draws the walking light until the numbers are there. */
export function useSweep(
  b: BareState,
  again: React.RefObject<(() => void) | null>,
) {
  const { kind, sweep } = b,
    on = kind === 'wait' && !!b.scene;
  useEffect(() => {
    if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0,
      t0 = 0;
    const step = (t: number) => {
      t0 ||= t;
      sweep.current = 0.5 - 0.5 * Math.cos((t - t0) / 1100);
      again.current?.();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      sweep.current = -1;
    };
  }, [on, sweep, again]);
}

export function BareOver({ b }: { b: BareState }) {
  const { place, rtl, base, x } = useFin(),
    p = b.plan;
  if (!p) return null;
  const list: [string, string, string | null][] =
    place === 'salaries'
      ? [
          [x.p1, x.p1Go, '/team?new=1'],
          [x.p2, '', null],
          [x.p3, '', null],
        ]
      : [
          [x.e1, x.e1Go, '/packages'],
          [x.e2, x.e2Go, '/registration-links'],
          [x.e3, x.e3Go, '/registration-approvals'],
        ];
  const d = p.treads
    .map(
      (t, i) =>
        `${i ? '' : `M${t.x0} ${p.floor}`}L${t.x0} ${i ? p.treads[i - 1]!.y : p.floor}V${t.y}H${t.x1}`,
    )
    .join('');
  return (
    <>
      {p.front ? null : (
        <svg
          className="sx-lines sx-bare-line"
          width={b.W}
          height={b.H}
          viewBox={`0 0 ${b.W} ${b.H}`}
          style={{ transform: rtl ? 'scaleX(-1)' : undefined }}
          aria-hidden
        >
          <path className="sx-dash" d={d} />
        </svg>
      )}
      {b.kind === 'none' ? (
        <ol className="sx-firsts">
          {p.treads.map((t, i) => {
            const [text, go, to] = list[i]!,
              in0: ReactNode = (
                <>
                  <b dir="ltr">{i + 1}</b>
                  <span>{text}</span>
                  {to ? (
                    <em>
                      {go}
                      <ArrowRight size={16} aria-hidden />
                    </em>
                  ) : null}
                </>
              );
            return (
              <li
                key={text}
                data-now={!i || undefined}
                style={{
                  insetInlineStart: t.x0,
                  inlineSize: t.x1 - t.x0,
                  insetBlockStart: t.y,
                }}
              >
                {to ? <a href={base + to}>{in0}</a> : <div>{in0}</div>}
              </li>
            );
          })}
        </ol>
      ) : null}
    </>
  );
}

export function BareCap({ b }: { b: BareState }) {
  const { place, mName, retry, x } = useFin();
  if (!place || !b.kind) return null;
  if (b.kind === 'wait')
    return <Caption id="wait" name={x.loading} minor={null} say={null} />;
  if (b.kind === 'lost')
    return (
      <Caption
        id="lost"
        name={put(x[place], {})}
        minor={null}
        raw={<strong data-word>{x.failed}</strong>}
        say={<span role="alert">{x.failedSay}</span>}
      >
        <button type="button" className="sx-go sx-again" onClick={retry}>
          <RotateCw size={16} aria-hidden />
          {x.retry}
        </button>
      </Caption>
    );
  return (
    <Caption
      id="none"
      name={mName()}
      minor={null}
      raw={<strong data-word>{x.zero[place]}</strong>}
      say={place === 'salaries' ? x.zeroPeople : x.emptySay}
    />
  );
}
/** Payments before its list is there: a few empty lines where the names will be. */
export const Pack = ({ lost }: { lost: boolean }) => (
  <span className="sx-pack" data-lost={lost || undefined} aria-hidden>
    {Array.from({ length: 8 }, (_, i) => (
      <i key={i} />
    ))}
  </span>
);
