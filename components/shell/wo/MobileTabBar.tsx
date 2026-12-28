'use client';

/**
 * Nimbus UI · Liquid Navbar — "Waterline"
 * A pill of water. The active drop stretches toward the item you pick, splits into
 * droplets on long jumps and merges back with a ripple. The cursor lifts a meniscus,
 * every tap sends a wave along the pill, and each icon plays its own little scene.
 * S91 P01: the WebGL water shader, refraction filter and glass layer are removed (DS-09);
 * the pill is a solid Apple surface and the CSS drop, physics and icon scenes are kept.
 * by guglielmogiannattasio.it
 */

import * as React from 'react';
import Link from 'next/link';

export type NimbusFx =
  'plane' | 'drop' | 'spin' | 'glow' | 'wave' | 'pop' | 'none';

export type LiquidNavItem = {
  label: string;
  href?: string;
  /** Product-tour name (PC-TOUR-1). */
  tour?: string;
  groupStart?: boolean;
  expanded?: boolean;
  onPress?: () => void;
  icon?: React.ReactNode;
  /** the little scene the icon plays when tapped */
  fx?: NimbusFx;
};

export type LiquidNavbarProps = {
  items?: readonly LiquidNavItem[];
  label?: string;
  vertical?: boolean;
  defaultActive?: number;
  active?: number;
  onChange?: (index: number, item: LiquidNavItem) => void;
  /** "light" water for bright backgrounds, "dark" for dark ones */
  tone?: 'light' | 'dark';
  /** icons only */
  compact?: boolean;
  /** soft synthesized "plip" on tap (no audio files) */
  sound?: boolean;
  className?: string;
  style?: React.CSSProperties;
};

/* ---------- icons ---------- */
const I = (d: React.ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {d}
  </svg>
);
export const NimbusIcons = {
  home: I(
    <>
      <path d="M3.5 11.2 12 4l8.5 7.2" />
      <path d="M6 9.6V20h12V9.6" />
      <path className="nv-door" d="M10 20v-5h4v5Z" />
    </>,
  ),
  globe: I(
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.6 2.4 2.6 14.6 0 17M12 3.5c-2.6 2.4-2.6 14.6 0 17" />
    </>,
  ),
  plane: I(<path d="M21 12.2 3.6 5.4l2.7 6.8-2.7 6.4L21 12.2Zm-14.7 0H13" />),
  drop: I(
    <path d="M12 3.5s6 6.4 6 10.6a6 6 0 0 1-12 0C6 9.9 12 3.5 12 3.5Z" />,
  ),
  user: I(
    <>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.8 20c1.2-3.4 4-5 7.2-5s6 1.6 7.2 5" />
    </>,
  ),
};

const DEFAULT_ITEMS: LiquidNavItem[] = [
  { label: 'Home', icon: NimbusIcons.home, fx: 'glow' },
  { label: 'Explore', icon: NimbusIcons.globe, fx: 'spin' },
  { label: 'Flights', icon: NimbusIcons.plane, fx: 'plane' },
  { label: 'Weather', icon: NimbusIcons.drop, fx: 'drop' },
  { label: 'Profile', icon: NimbusIcons.user, fx: 'wave' },
];

const PAD = 14; // coordinate bleed kept from upstream so the physics numbers are unchanged
/* ---------- styles (solid Apple surface; Liquid Glass layers removed, DS-09) ---------- */
const NIMBUS_CSS = `
.nimbus-nav{--n-fg:var(--label);--n-fg-soft:var(--label-2);
  position:relative;display:inline-flex;align-items:center;gap:2px;padding:6px 12px;border-radius:22px;isolation:isolate;
  background:var(--bg-grouped-secondary);box-shadow:0 0 0 .5px var(--separator),0 4px 16px var(--fill-4);
  font-family:var(--font-sans);-webkit-font-smoothing:antialiased;user-select:none;-webkit-tap-highlight-color:transparent}
.nimbus-nav[data-vertical="true"]{flex-direction:column;inline-size:78px;padding-inline:4px}
.nimbus-drop{display:block;position:absolute;top:6px;bottom:6px;left:0;border-radius:999px;z-index:-1;pointer-events:none;will-change:transform,width;
  background:var(--fill-3)}
.nimbus-nav[data-vertical="true"] .nimbus-drop{inset:0 6px auto;border-radius:16px}
.nimbus-item{position:relative;z-index:1;display:inline-flex;flex:1;align-items:center;justify-content:center;gap:8px;min-width:44px;min-height:49.5px;padding:0 6px;border:0;border-radius:16px;background:none;color:var(--n-fg-soft);
  font-family:inherit;font-weight:500;font-size:var(--type-caption-2-size);line-height:var(--type-caption-2-leading);letter-spacing:0;text-decoration:none;cursor:pointer;transition:color .25s}
.nimbus-nav[data-vertical="true"] .nimbus-item{display:flex;flex:none;min-width:0;min-height:max(44px,min(57px,7dvh));align-items:center;justify-content:center;flex-direction:column;gap:3px;padding:4px 1px;border-radius:12px;text-align:center;font-size:var(--type-caption-2-size);font-weight:600;line-height:var(--type-caption-2-leading)}
@media (prefers-reduced-motion:reduce){.nimbus-item[aria-current="page"],.nimbus-item[aria-expanded="true"]{background:var(--fill-3)}.nimbus-drop{opacity:0}}
.nimbus-item:hover,.nimbus-item[aria-current="page"],.nimbus-item[aria-expanded="true"]{color:var(--n-fg)}
.nimbus-item[aria-current="page"] .nv-ico{color:var(--tint-text)}
.nimbus-item:focus-visible{outline:2px solid var(--tint);outline-offset:2px}
.nimbus-label{overflow-wrap:normal}
@media (forced-colors:active){.nimbus-item[aria-current="page"]{border:1px solid currentColor}}
.nv-ico{position:relative;display:inline-flex;flex:none}
.nv-ico svg{transition:transform .45s cubic-bezier(.3,1.6,.5,1)}
.nimbus-item[aria-current="page"] .nv-ico svg{transform:translateY(-1px) scale(1.08)}
.nv-door{fill:transparent}
.nv-ico[data-fx="pop"] svg{animation:nvPop .5s cubic-bezier(.3,1.6,.5,1) both}
@keyframes nvPop{0%{transform:scale(.72)}60%{transform:scale(1.2)}100%{transform:translateY(-1px) scale(1.08)}}
.nv-ico[data-fx="plane"] svg{animation:nvPlane 1.15s cubic-bezier(.55,0,.3,1) both}
@keyframes nvPlane{0%{transform:none}12%{transform:translate(-3px,2px) rotate(7deg)}42%{transform:translate(64px,-26px) rotate(-24deg) scale(.9);opacity:0}43%{transform:translate(-60px,16px) rotate(-12deg) scale(.9);opacity:0}58%{opacity:1}80%{transform:translate(3px,-1px) rotate(2deg)}100%{transform:translateY(-1px) scale(1.08)}}
.nv-ico[data-fx="plane"]::after{content:"";position:absolute;left:55%;top:48%;height:2px;width:46px;border-radius:2px;transform-origin:0 50%;
  background:linear-gradient(90deg,transparent,var(--bg-grouped-secondary));animation:nvTrail 1.15s ease-out both;pointer-events:none}
@keyframes nvTrail{0%,8%{opacity:0;transform:rotate(-22deg) scaleX(0)}30%{opacity:.9;transform:rotate(-22deg) scaleX(1)}55%,100%{opacity:0;transform:rotate(-22deg) translateX(30px) scaleX(.2)}}
.nv-ico[data-fx="drop"] svg{animation:nvDrop .95s cubic-bezier(.4,0,.3,1) both;transform-origin:50% 100%}
@keyframes nvDrop{0%{transform:translateY(-1px)}26%{transform:translateY(-13px) scale(.88,1.12)}46%{transform:translateY(3px) scale(1.3,.68)}62%{transform:translateY(-3px) scale(.92,1.08)}80%{transform:translateY(0) scale(1.04,.97)}100%{transform:translateY(-1px) scale(1.08)}}
.nv-ico[data-fx="drop"]::before,.nv-ico[data-fx="drop"]::after{content:"";position:absolute;bottom:0;left:50%;width:4px;height:4px;margin-left:-2px;border-radius:50%;background:currentColor;opacity:0;pointer-events:none}
.nv-ico[data-fx="drop"]::before{animation:nvSplashL .95s ease-out both}
.nv-ico[data-fx="drop"]::after{animation:nvSplashR .95s ease-out both}
@keyframes nvSplashL{0%,44%{opacity:0;transform:none}50%{opacity:.9;transform:translate(-5px,-6px)}75%,100%{opacity:0;transform:translate(-11px,1px) scale(.4)}}
@keyframes nvSplashR{0%,44%{opacity:0;transform:none}50%{opacity:.9;transform:translate(5px,-7px)}75%,100%{opacity:0;transform:translate(12px,1px) scale(.4)}}
.nv-ico[data-fx="spin"] svg{animation:nvSpin 1s cubic-bezier(.2,.75,.25,1) both}
@keyframes nvSpin{0%{transform:perspective(80px) rotateY(0)}100%{transform:perspective(80px) rotateY(360deg) translateY(-1px) scale(1.08)}}
.nv-ico[data-fx="glow"] svg{animation:nvHop .8s cubic-bezier(.3,1.4,.5,1) both;transform-origin:50% 100%}
@keyframes nvHop{0%{transform:none}30%{transform:translateY(-5px) scale(1.04,.96)}55%{transform:translateY(0) scale(1.12,.88)}75%{transform:translateY(-2px) scale(.98,1.04)}100%{transform:translateY(-1px) scale(1.08)}}
.nv-ico[data-fx="glow"] .nv-door{animation:nvDoor 1.3s ease both}
@keyframes nvDoor{0%{fill:transparent}30%{fill:var(--bg-grouped-secondary)}100%{fill:color-mix(in srgb,var(--tint) 60%,transparent)}}
.nv-ico[data-fx="wave"] svg{animation:nvWave .9s ease-in-out both;transform-origin:50% 92%}
@keyframes nvWave{0%{transform:none}20%{transform:rotate(-15deg)}40%{transform:rotate(12deg)}60%{transform:rotate(-8deg)}80%{transform:rotate(4deg)}100%{transform:translateY(-1px) scale(1.08)}}
.nimbus-nav[data-compact="true"] .nimbus-item{padding:0 13px}
.nimbus-nav[data-compact="true"] .nimbus-label{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (max-width:520px){.nimbus-nav[data-compact="true"] .nimbus-item{padding:0 13px}.nimbus-nav[data-compact="true"] .nimbus-label{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.nimbus-nav:not([data-vertical="true"]) .nimbus-item{flex-direction:column;gap:4px}.nimbus-nav:not([data-vertical="true"]) .nimbus-label{position:static;width:auto;height:auto;overflow:visible;clip:auto;white-space:nowrap}}
.nimbus-nav[data-vertical="true"] .nimbus-label{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:reduce){.nv-ico svg,.nv-ico::before,.nv-ico::after,.nv-door{animation:none!important;transition:none}}
`;

type Body = { x: number; v: number };
type Sat = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  k: number;
};
type Rip = { x: number; y: number; age: number; amp: number };

function makeState() {
  return {
    a: { x: 0, v: 0 } as Body,
    b: { x: 0, v: 0 } as Body,
    sy: { s: 1, v: 0 },
    lead: 0 as 0 | 1,
    lagFrom: 0,
    sats: [] as Sat[],
    rips: [] as Rip[],
    t: { x: 0, cy: 0, q: 0, r: 21 },
    q: 0,
    mouse: { x: 0, y: 0, s: 0, on: false },
    moving: false,
    split: false,
    ready: false,
    w: 0,
    h: 0,
    visible: true,
    reduce: false,
    raf: 0,
    last: 0,
    time: 0,
  };
}

function playPlip(
  audio: React.MutableRefObject<AudioContext | null>,
  sound: boolean,
) {
  if (!sound) return;
  try {
    const win = window as Window & {
      webkitAudioContext?: typeof AudioContext;
    };
    const AC = window.AudioContext || win.webkitAudioContext;
    if (!AC) return;
    const ctx = (audio.current ||= new AC());
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(420 + Math.random() * 80, t);
    o.frequency.exponentialRampToValueAtTime(1500, t + 0.07);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.18);
  } catch {}
}

export function LiquidNavbar({
  items = DEFAULT_ITEMS,
  label = 'Main',
  vertical = false,
  defaultActive = 0,
  active,
  onChange,
  tone = 'light',
  compact,
  sound = false,
  className,
  style,
}: LiquidNavbarProps) {
  const [inner, setInner] = React.useState(defaultActive);
  const current = active ?? inner;
  const navRef = React.useRef<HTMLElement>(null);
  const dropRef = React.useRef<HTMLSpanElement>(null);
  const itemRefs = React.useRef<(HTMLElement | null)[]>([]);
  const iconRefs = React.useRef<(HTMLSpanElement | null)[]>([]);
  const audio = React.useRef<AudioContext | null>(null);
  const st = React.useRef(makeState());
  const [fx, setFx] = React.useState({ i: -1, n: 0 });

  /* ---- drawing ---- */
  const draw = React.useCallback(() => {
    const s = st.current;
    const T = s.t;
    const sep = Math.abs(s.a.x - s.b.x);
    const thin = Math.min(sep / (2 * (s.q + T.r) || 1), 1);
    const r = T.r * (1 - 0.3 * thin);
    if (dropRef.current) {
      const left = Math.min(s.a.x, s.b.x) - s.q - r - PAD;
      const width = sep + 2 * (s.q + r);
      if (vertical) {
        dropRef.current.style.height = String(width) + 'px';
        dropRef.current.style.transform =
          'translateY(' + left + 'px) scaleX(' + s.sy.s + ')';
      } else {
        dropRef.current.style.width = `${width}px`;
        dropRef.current.style.transform = `translateX(${left}px) scaleY(${s.sy.s})`;
      }
    }
  }, [vertical]);

  /* ---- physics ---- */
  const step = React.useCallback((dt: number, now: number) => {
    const s = st.current;
    const T = s.t;
    s.time += dt;
    s.q += (T.q - s.q) * Math.min(1, dt * 12);
    const bodies = [s.a, s.b];
    let still = true;
    if (s.reduce) {
      s.a.x = s.b.x = T.x;
      s.a.v = s.b.v = 0;
      s.sy.s = 1;
      s.sats = [];
    } else {
      bodies.forEach((B, i) => {
        const lead = i === s.lead;
        const k = lead ? 210 : 72;
        const c = lead ? 25 : 13;
        const f = !lead && now < s.lagFrom ? 0.08 : 1;
        B.v += (k * (T.x - B.x) - c * B.v) * dt * f;
        B.x += B.v * dt;
        const lo = PAD + 6 + s.q + T.r - 3,
          hi = PAD + s.w - 6 - s.q - T.r + 3;
        if (B.x < lo || B.x > hi) {
          s.sy.v -= Math.min(Math.abs(B.v), 900) * 0.0016;
          B.x = Math.max(lo, Math.min(hi, B.x));
          B.v *= -0.25;
        }
        if (Math.abs(T.x - B.x) > 0.3 || Math.abs(B.v) > 3) still = false;
      });
      const L = bodies[s.lead]!;
      const syT = 1 - 0.2 * Math.min(Math.abs(L.v) / 1500, 1);
      s.sy.v += (280 * (syT - s.sy.s) - 9 * s.sy.v) * dt;
      s.sy.s += s.sy.v * dt;
      if (Math.abs(s.sy.s - 1) > 0.002 || Math.abs(s.sy.v) > 0.02)
        still = false;
      // break the neck: spawn droplets between head and tail
      const sep = Math.abs(s.a.x - s.b.x);
      const r = T.r * (1 - 0.3 * Math.min(sep / (2 * (T.q + T.r) || 1), 1));
      if (!s.split && s.moving && sep - 2 * T.q - 2 * r > -6) {
        s.split = true;
        const lo = bodies[1 - s.lead]!,
          hi = bodies[s.lead]!;
        [0.3, 0.5, 0.72].forEach((t, j) => {
          s.sats.push({
            x: lo.x + (hi.x - lo.x) * t + (Math.random() - 0.5) * 6,
            y: T.cy + (Math.random() - 0.5) * 10,
            vx: (lo.v + hi.v) * 0.45,
            vy: (Math.random() - 0.5) * 60,
            r: 5 + Math.random() * 3 - j * 0.5,
            k: 70 + Math.random() * 90,
          });
        });
      }
      s.sats = s.sats.filter((d) => {
        d.vx += (d.k * (T.x - d.x) - 9 * d.vx) * dt;
        d.vy += (90 * (T.cy - d.y) - 7 * d.vy) * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.x = Math.max(PAD + 8 + d.r, Math.min(PAD + s.w - 8 - d.r, d.x));
        d.y = Math.max(T.cy - T.r + d.r, Math.min(T.cy + T.r - d.r, d.y));
        if (Math.abs(T.x - d.x) < T.q + T.r * 0.5) d.r -= dt * 26;
        return d.r > 0.6;
      });
      if (s.sats.length) still = false;
    }
    if (s.moving && still) {
      s.moving = false;
      if (s.split || !s.reduce)
        s.rips.push({ x: T.x, y: T.cy, age: 0, amp: s.split ? 1.2 : 0.7 });
    }
    s.rips.forEach((p) => (p.age += dt));
    s.rips = s.rips.filter((p) => p.age < 2.4);
    const target = s.mouse.on ? 1 : 0;
    s.mouse.s += (target - s.mouse.s) * Math.min(1, dt * 7);
  }, []);

  const loop = React.useCallback(() => {
    const s = st.current;
    if (s.raf) return;
    s.last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - s.last) / 1000, 1 / 30);
      s.last = now;
      step(dt, now);
      draw();
      const busy =
        s.moving || s.rips.length || s.sats.length || s.mouse.s > 0.01;
      // ambient water keeps moving while visible; reduced-motion only animates on change
      if (s.visible && (!s.reduce || busy)) s.raf = requestAnimationFrame(tick);
      else s.raf = 0;
    };
    s.raf = requestAnimationFrame(tick);
  }, [draw, step]);

  /* ---- layout ---- */
  const measure = React.useCallback(() => {
    const nav = navRef.current;
    const el = itemRefs.current[current];
    if (!nav || !el) return;
    const s = st.current;
    s.w = vertical ? nav.offsetHeight : nav.offsetWidth;
    s.h = vertical ? nav.offsetWidth : nav.offsetHeight;
    const T = s.t;
    const along = vertical ? el.offsetHeight : el.offsetWidth;
    const across = vertical ? el.offsetWidth : el.offsetHeight;
    T.r = Math.min(along, across) / 2;
    T.q = along / 2 - T.r;
    T.cy = PAD + (vertical ? el.offsetLeft : el.offsetTop) + across / 2;
    const nx = PAD + (vertical ? el.offsetTop : el.offsetLeft) + along / 2;
    if (!s.ready) {
      s.a.x = s.b.x = nx;
      s.q = T.q;
      s.ready = true;
    } else if (Math.abs(nx - T.x) > 0.5) {
      s.lead = Math.abs(nx - s.a.x) <= Math.abs(nx - s.b.x) ? 0 : 1;
      s.lagFrom = performance.now() + 70;
      s.moving = true;
      s.split = false;
    }
    T.x = nx;
    loop();
  }, [current, loop, vertical]);

  React.useEffect(() => {
    const s = st.current;
    s.reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)')
      .matches;
    const io = new IntersectionObserver(([e]) => {
      if (!e) return;
      s.visible = e.isIntersecting;
      if (s.visible) loop();
    });
    if (navRef.current) io.observe(navRef.current);
    const vis = () => {
      s.visible = document.visibilityState === 'visible';
      if (s.visible) loop();
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', vis);
      cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
  }, [loop]);

  React.useLayoutEffect(() => {
    measure();
  }, [measure, items.length, compact]);
  const measureRef = React.useRef(measure);
  React.useLayoutEffect(() => {
    measureRef.current = measure;
  }, [measure]);
  React.useEffect(() => {
    let lastW = -1;
    const ro = new ResizeObserver(() => {
      const w = navRef.current?.offsetWidth ?? 0;
      if (w !== lastW) {
        lastW = w;
        st.current.ready = false;
        measureRef.current();
      }
    });
    const directionObserver = new MutationObserver(() => {
      st.current.ready = false;
      measureRef.current();
    });
    directionObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['dir'],
    });
    if (navRef.current) ro.observe(navRef.current);
    return () => {
      ro.disconnect();
      directionObserver.disconnect();
    };
  }, []);
  React.useEffect(() => {
    loop();
  }, [tone, loop]);

  /* ---- interaction ---- */
  const local = (clientX: number, clientY: number) => {
    const r = navRef.current!.getBoundingClientRect();
    const x = clientX - r.left + PAD;
    const y = clientY - r.top + PAD;
    return vertical ? { x: y, y: x } : { x, y };
  };
  const ripple = (x: number, y: number, amp: number) => {
    const s = st.current;
    if (s.reduce) return;
    s.rips.push({ x, y, age: 0, amp });
    loop();
  };
  const iconCenter = (i: number) => {
    const el = iconRefs.current[i];
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return local(b.left + b.width / 2, b.top + b.height / 2);
  };
  const plip = () => playPlip(audio, sound);

  const select = (i: number) => {
    const item = items[i];
    if (!item) return;
    const kind = item.fx ?? (item.icon ? 'pop' : 'none');
    setFx((f) => ({ i, n: f.n + 1 }));
    plip();
    const c = iconCenter(i);
    if (c && kind === 'drop')
      setTimeout(() => ripple(c.x, st.current.t.cy, 1.4), 430);
    if (c && kind === 'plane') ripple(c.x, c.y, 0.6);
    item.onPress?.();
    if (i !== current) {
      if (active === undefined) setInner(i);
      onChange?.(i, item);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const rtl = getComputedStyle(navRef.current!).direction === 'rtl';
    const forward = e.key === 'ArrowRight' ? 1 : -1;
    const n =
      (current + (rtl ? -forward : forward) + items.length) % items.length;
    select(n);
    itemRefs.current[n]?.focus();
  };

  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const p = local(e.clientX, e.clientY);
    const s = st.current;
    s.mouse.x = p.x;
    s.mouse.y = p.y;
    s.mouse.on = true;
    loop();
  };

  return (
    <nav
      ref={navRef}
      className={['nimbus-nav', className].filter(Boolean).join(' ')}
      data-tone={tone}
      data-vertical={vertical ? 'true' : undefined}
      data-compact={compact === undefined ? undefined : String(compact)}
      aria-label={label}
      onKeyDown={onKeyDown}
      onPointerMove={onMove}
      onPointerLeave={() => {
        st.current.mouse.on = false;
        loop();
      }}
      onPointerDown={(e) => {
        const p = local(e.clientX, e.clientY);
        ripple(p.x, p.y, 0.8);
      }}
      style={style}
    >
      <style dangerouslySetInnerHTML={{ __html: NIMBUS_CSS }} />
      <span className="nimbus-drop" ref={dropRef} aria-hidden="true" />
      {items.map((it, i) => {
        const kind = it.fx ?? 'pop';
        const playing = fx.i === i && kind !== 'none';
        const sharedProps = {
          className: 'nimbus-item',
          'aria-current': i === current ? ('page' as const) : undefined,
          onClick: () => select(i),
          'data-group-start': it.groupStart ? 'true' : undefined,
          'aria-expanded': it.expanded,
        };
        const content = (
          <>
            {it.icon && (
              <span
                className="nv-ico"
                key={playing ? fx.n : 0}
                data-fx={playing ? kind : undefined}
                ref={(el) => {
                  iconRefs.current[i] = el;
                }}
              >
                {it.icon}
              </span>
            )}
            <span className="nimbus-label">{it.label}</span>
          </>
        );
        return it.href ? (
          <Link
            key={it.label + i}
            {...sharedProps}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            href={it.href}
            data-tour={it.tour}
            aria-label={it.label}
          >
            {content}
          </Link>
        ) : (
          <button
            key={it.label + i}
            {...sharedProps}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            type="button"
            aria-label={it.label}
          >
            {content}
          </button>
        );
      })}
    </nav>
  );
}

/** alias for registries that import { Component } */
export { LiquidNavbar as Component };

export default LiquidNavbar;
