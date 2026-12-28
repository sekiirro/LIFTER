'use client';

/** Any colour at all, by eye, by code, or from anywhere on the screen. */
import { Pipette } from 'lucide-react';
import {
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
} from 'react';
import { parseHex, type Hex } from '../../../lib/design/color';
import { css } from './parts';
import { useStudio } from './store';

type Hsv = [h: number, s: number, v: number];
function toHsv(hex: Hex): Hsv {
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
  ) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = !d
    ? 0
    : max === r
      ? ((g - b) / d + 6) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return [h * 60, max ? d / max : 0, max];
}
function toHex([h, s, v]: Hsv): Hex {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    const c = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(5)}${f(3)}${f(1)}`.toUpperCase() as Hex;
}
const clamp = (n: number) => Math.max(0, Math.min(1, n));
/** The field shows its own #, so a code counts with or without one. */
const codeOf = (raw: string) => parseHex(`#${raw.replace('#', '')}`);
type Dropper = { open: () => Promise<{ sRGBHex: string }> };

export function Picker({
  value,
  onChange,
}: {
  value: Hex;
  onChange: (v: Hex) => void;
}) {
  const { w } = useStudio();
  /* The hue is kept while the colour passes through grey or black, where it has none. */
  const [hsv, setHsv] = useState<Hsv>(() => toHsv(value));
  const [typed, setTyped] = useState<string | null>(null);
  if (toHex(hsv) !== value) setHsv(toHsv(value));
  const [h, s, v] = hsv;
  const set = (next: Hsv) => {
    setHsv(next);
    setTyped(null);
    onChange(toHex(next));
  };
  const area = useRef<HTMLDivElement>(null);
  const read = (e: PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    set([
      h,
      clamp((e.clientX - r.left) / r.width),
      1 - clamp((e.clientY - r.top) / r.height),
    ]);
  };
  const eye = useSyncExternalStore(
    () => () => {},
    () => 'EyeDropper' in window,
    () => false,
  );
  const good = typed === null || codeOf(typed) !== null;
  return (
    <div className="st-picker" dir="ltr">
      <div
        ref={area}
        className="st-picker-area"
        style={css({ '--h': h })}
        role="slider"
        tabIndex={0}
        aria-label={w.look.area}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(s * 100)}
        aria-valuetext={`${value}, ${Math.round(s * 100)}%, ${Math.round(v * 100)}%`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          read(e);
        }}
        onPointerMove={(e) =>
          e.currentTarget.hasPointerCapture(e.pointerId) && read(e)
        }
        onKeyDown={(e) => {
          const by = e.shiftKey ? 0.1 : 0.02;
          const d = {
            ArrowRight: [by, 0],
            ArrowLeft: [-by, 0],
            ArrowUp: [0, by],
            ArrowDown: [0, -by],
          }[e.key];
          if (!d) return;
          e.preventDefault();
          set([h, clamp(s + d[0]!), clamp(v + d[1]!)]);
        }}
      >
        <i
          style={{
            insetInlineStart: `${s * 100}%`,
            insetBlockStart: `${(1 - v) * 100}%`,
            background: value,
          }}
        />
      </div>
      <input
        type="range"
        className="st-picker-hue"
        aria-label={w.look.hue}
        min={0}
        max={359}
        value={Math.round(h)}
        style={css({ '--h': h })}
        onChange={(e) => set([Number(e.target.value), s || 0.7, v || 0.7])}
      />
      <div className="st-picker-row">
        <label data-bad={!good || undefined}>
          <span aria-hidden>#</span>
          <input
            aria-label={w.look.hex}
            aria-invalid={!good || undefined}
            spellCheck={false}
            autoComplete="off"
            maxLength={7}
            value={typed ?? value.slice(1)}
            onChange={(e) => {
              const raw = e.target.value.replace('#', '');
              setTyped(raw);
              const hex = raw.length === 6 ? codeOf(raw) : null;
              if (hex) {
                const up = hex.toUpperCase() as Hex;
                setHsv(toHsv(up));
                onChange(up);
              }
            }}
            onBlur={() => {
              const hex = typed === null ? null : codeOf(typed);
              if (hex) onChange(hex.toUpperCase() as Hex);
              setTyped(null);
            }}
          />
        </label>
        {eye ? (
          <button
            type="button"
            className="dk-icon"
            aria-label={w.look.pick}
            data-tip={w.look.pick}
            onClick={async () => {
              const Tool = (
                window as unknown as { EyeDropper: new () => Dropper }
              ).EyeDropper;
              const got = await new Tool().open().catch(() => null);
              const hex = got && parseHex(got.sRGBHex);
              if (hex) onChange(hex.toUpperCase() as Hex);
            }}
          >
            <Pipette size={18} aria-hidden />
          </button>
        ) : null}
      </div>
      {good ? null : (
        <p role="status" dir="auto">
          {w.look.badHex}
        </p>
      )}
    </div>
  );
}
