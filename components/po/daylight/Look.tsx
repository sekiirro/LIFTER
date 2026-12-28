'use client';

/** What its clients see first, drawn in its own colour, corners and paper, and the few things that change it. */
import { Check, ImagePlus, Pipette, X } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  contrastRatio,
  deriveBrand,
  parseHex,
  type Hex,
} from '../../../lib/design/color';
import {
  CORNER_RADIUS,
  SURFACE_TINT,
  type CornerStyle,
  type SurfaceTone,
} from '../../../lib/platform-owner/themes';
import { PALETTE } from '../studio/palette';
import type { Sketch } from '../../../lib/platform-owner/directory';
import { coloursOf, toHex, toHsv } from './colour';
import type { Set } from './edit';
import { Fold } from './Fold';
import { ACCEPT, prepare } from './picture';
import { useDay } from './store';
import { css, Logo, Seg } from './ui';

type Eye = { open: () => Promise<{ sRGBHex: string }> };
export function Look({ s, set }: { s: Sketch; set: Set }) {
  const { locale, n } = useDay();
  const own =
    s.colour !== null &&
    !PALETTE.some((p) => p.color.toUpperCase() === s.colour!.toUpperCase());
  const [any, setAny] = useState(false);
  const hex = (parseHex(s.colour ?? '#0071E3') ?? '#0071E3') as Hex;
  const [hsv, setHsv] = useState(() => toHsv(hex));
  const [mine, setMine] = useState<string>(hex);
  if (hex !== mine && hex !== toHex(hsv)) {
    setMine(hex);
    setHsv(toHsv(hex));
  }
  const [typed, setTyped] = useState<string | null>(null);
  const [found, setFound] = useState<Hex[]>([]);
  const [over, setOver] = useState(false);
  const pad = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const turn = (now: Partial<typeof hsv>) => {
    const next = { ...hsv, ...now };
    setHsv(next);
    setMine(toHex(next));
    set({ colour: toHex(next) });
  };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown')
      e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = pad.current!.getBoundingClientRect();
    turn({
      s: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      v: 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    });
  };
  const keys = (e: KeyboardEvent) => {
    const by = e.shiftKey ? 0.1 : 0.02;
    const to = {
      ArrowLeft: { s: hsv.s - by },
      ArrowRight: { s: hsv.s + by },
      ArrowUp: { v: hsv.v + by },
      ArrowDown: { v: hsv.v - by },
    }[e.key];
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    turn(
      Object.fromEntries(
        Object.entries(to).map(([k, v]) => [k, Math.min(1, Math.max(0, v))]),
      ),
    );
  };
  const [bad, setBad] = useState<string | null>(null);
  const read = async (f: File | undefined) => {
    if (!f) return;
    setBad(null);
    const got = await prepare(f);
    if ('bad' in got) return setBad(n.logoBad[got.bad]);
    const all = await coloursOf(got.url).catch(() => []);
    setFound(all);
    set({ logo: got.url, ...(all[0] ? { colour: all[0] } : {}) });
  };
  const brand = deriveBrand(s.colour).light;
  const white = brand.onFill === '#FFFFFF';
  const night = deriveBrand(s.colour).dark;
  const r = CORNER_RADIUS[s.corners];
  const swatch = (c: string | null, name: string) => (
    <button
      key={c ?? 'own'}
      type="button"
      role="radio"
      aria-checked={
        (s.colour ?? null) === c ||
        (!!c && !!s.colour && c.toUpperCase() === s.colour.toUpperCase())
      }
      aria-label={name}
      title={name}
      style={css({ '--c': c ?? '#0071E3' })}
      onClick={() => set({ colour: c })}
    >
      <Check size={14} strokeWidth={3.2} aria-hidden />
    </button>
  );
  const eye = typeof window !== 'undefined' && 'EyeDropper' in window;
  const name = s.name.trim() || n.makeName;
  return (
    <div className="dl-look">
      <div
        className="dl-mini"
        aria-hidden
        style={{
          borderRadius: Math.min(30, 16 + r),
          ...css({
            '--paper-l': SURFACE_TINT[s.tone].light,
            '--paper-d': SURFACE_TINT[s.tone].dark,
            '--go-l': brand.fill,
            '--on-l': brand.onFill,
            '--go-d': night.fill,
            '--on-d': night.onFill,
          }),
        }}
      >
        <span className="dl-mini-mark">
          <Logo name={name} mark={s} size={44} />
        </span>
        <bdi>{name}</bdi>
        <small>{n.hello}</small>
        <i style={{ borderRadius: r }} />
        <i style={{ borderRadius: r }} />
        <em style={{ borderRadius: r }}>{n.signIn}</em>
      </div>
      <div className="dl-look-set">
        <div className="dl-dots" role="radiogroup" aria-label={n.colour}>
          {PALETTE.map((p) =>
            swatch(p.id === 'lifter' ? null : p.color, p.name[locale]),
          )}
          <button
            type="button"
            className="dl-any"
            aria-expanded={any}
            data-own={own || undefined}
            style={css({ '--c': hex })}
            aria-label={n.anyColour}
            title={n.anyColour}
            onClick={() => setAny(!any)}
          >
            <Pipette size={15} strokeWidth={2.2} aria-hidden />
          </button>
        </div>
        <Fold on={any} onClose={() => setAny(false)}>
          <div className="dl-paint">
            <div
              ref={pad}
              className="dl-pad"
              role="slider"
              tabIndex={0}
              dir="ltr"
              aria-label={n.shade}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(hsv.s * 100)}
              aria-valuetext={hex}
              style={css({
                '--h': hsv.h,
                '--x': `${hsv.s * 100}%`,
                '--y': `${(1 - hsv.v) * 100}%`,
                '--c': hex,
              })}
              onPointerDown={drag}
              onPointerMove={drag}
              onKeyDown={keys}
            >
              <i />
            </div>
            <input
              className="dl-hue"
              type="range"
              min={0}
              max={359}
              dir="ltr"
              value={Math.round(hsv.h)}
              aria-label={n.hue}
              style={css({
                '--c': toHex({ h: hsv.h, s: 0.85, v: 0.9 }),
                '--strip': [0, 60, 120, 180, 240, 300, 359]
                  .map((h) => toHex({ h, s: 0.7, v: 0.86 }))
                  .join(),
              })}
              onChange={(e) =>
                turn({
                  h: Number(e.target.value),
                  ...(hsv.s < 0.08 ? { s: 0.7 } : {}),
                })
              }
            />
            <span className="dl-hex">
              <i style={css({ '--c': hex })} aria-hidden />
              <input
                dir="ltr"
                value={typed ?? hex}
                aria-label={n.code}
                maxLength={7}
                spellCheck={false}
                onChange={(e) => {
                  const t =
                    `#${e.target.value.replace(/[^\da-f]/gi, '').slice(0, 6)}`.toUpperCase();
                  setTyped(t);
                  if (t.length === 7) set({ colour: t });
                }}
                onBlur={() => setTyped(null)}
              />
              {eye ? (
                <button
                  type="button"
                  aria-label={n.eye}
                  title={n.eye}
                  onClick={() =>
                    void new (
                      window as unknown as { EyeDropper: new () => Eye }
                    ).EyeDropper()
                      .open()
                      .then(
                        (x) => set({ colour: x.sRGBHex.toUpperCase() }),
                        () => undefined,
                      )
                  }
                >
                  <Pipette size={16} aria-hidden />
                </button>
              ) : null}
            </span>
          </div>
        </Fold>
        <p className="dl-reads">
          <em style={{ background: brand.fill, color: brand.onFill }}>
            {locale === 'ar' ? 'أب' : 'Aa'}
          </em>
          {(white ? n.reads : n.readsDark)(
            contrastRatio(brand.fill, brand.onFill).toFixed(1),
          )}
        </p>
        <div className="dl-look-two">
          <Seg<CornerStyle>
            label={n.corners}
            calm
            value={s.corners}
            onChange={(corners) => set({ corners })}
            options={(['compact', 'standard', 'rounded'] as const).map(
              (key) => ({
                key,
                text: n.corner[key],
                glyph: <Corner r={CORNER_RADIUS[key]} />,
              }),
            )}
          />
          <Seg<SurfaceTone>
            label={n.tone}
            calm
            value={s.tone}
            onChange={(tone) => set({ tone })}
            options={(['neutral', 'warm', 'cool'] as const).map((key) => ({
              key,
              text: n.tones[key],
              glyph: (
                <i
                  className="dl-tone"
                  style={css({ '--c': SURFACE_TINT[key].light })}
                />
              ),
            }))}
          />
        </div>
        <div
          className="dl-logo"
          data-over={over || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void read(e.dataTransfer.files[0]);
          }}
        >
          <button
            type="button"
            className="dl-quiet"
            onClick={() => file.current?.click()}
          >
            <ImagePlus size={17} strokeWidth={2} aria-hidden />
            {s.logo ? n.logo : n.logoAdd}
          </button>
          {found.length ? (
            <span className="dl-dots" role="radiogroup" aria-label={n.logo}>
              {found.map((c) => swatch(c, c))}
            </span>
          ) : (
            <small
              role={bad ? 'alert' : undefined}
              data-bad={bad ? '' : undefined}
            >
              {bad ?? n.logoWhy}
            </small>
          )}
          {s.logo ? (
            <button
              type="button"
              className="wx-x"
              aria-label={`${n.remove}: ${n.logo}`}
              onClick={() => {
                set({ logo: null });
                setFound([]);
              }}
            >
              <X size={15} aria-hidden />
            </button>
          ) : null}
          <input
            ref={file}
            type="file"
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              void read(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </div>
  );
}
const Corner = ({ r }: { r: number }) => (
  <svg viewBox="0 0 18 18" width="17" height="17" aria-hidden>
    <path
      d={`M3 16V${3 + r * 0.6}Q3 3 ${3 + r * 0.6} 3H16`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.200"
      strokeLinecap="round"
    />
  </svg>
);
