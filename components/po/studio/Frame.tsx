'use client';

/**
 * One picture and its place. There is no separate cropping step: the frame is the place, the picture inside it can be
 * moved and sized straight away, and the client's screen beside it follows.
 */
import { ImagePlus, Replace, TriangleAlert, Undo2 } from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { more } from './more';
import {
  ACCEPT,
  hold,
  least,
  lie,
  open,
  soft,
  type Crop,
  type Picture,
  type Slot,
} from './picture-file';
import { css } from './parts';
import { useStudio } from './store';

/** A picture as it will be cut, at any size it is shown. */
export function Pic({
  value,
  slot,
  fit = 'cover',
}: {
  value: Picture;
  slot: Slot;
  fit?: 'cover' | 'contain';
}) {
  return (
    <span className="st-pic" data-fit={fit}>
      {typeof value === 'string' ? (
        // eslint-disable-next-line @next/next/no-img-element -- a local or already finished picture
        <img src={value} alt="" draggable={false} />
      ) : (
        <span style={css({ '--ratio': slot.w / slot.h })}>
          <Laid c={value} slot={slot} />
        </span>
      )}
    </span>
  );
}
function Laid({ c, slot }: { c: Crop; slot: Slot }) {
  const { left, top, w, h } = lie(c, slot);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a file on this device, not yet sent anywhere
    <img
      src={c.url}
      alt=""
      draggable={false}
      style={{
        left: `${(left / slot.w) * 100}%`,
        top: `${(top / slot.h) * 100}%`,
        width: `${(w / slot.w) * 100}%`,
        height: `${(h / slot.h) * 100}%`,
      }}
    />
  );
}

export function Frame({
  slot,
  value,
  saved,
  from,
  onChange,
  children,
}: {
  slot: Slot;
  /** null: LIFTER's own picture, or nothing. */
  value: Picture | null;
  saved: Picture | null;
  /** The small picture that was pressed, so the large one grows out of it. */
  from?: DOMRect | null;
  onChange: (v: Picture | null) => void;
  children?: ReactNode;
}) {
  const { locale } = useStudio();
  const m = more(locale).look;
  const box = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const grab = useRef<{ x: number; y: number; c: Crop } | null>(null);
  const [over, setOver] = useState(false);
  const [bad, setBad] = useState<'type' | 'big' | 'read' | null>(null);
  const crop = value && typeof value !== 'string' ? value : null;
  const shown = value ?? slot.src;
  const name = slot.name[locale];
  const where = slot.where[locale];

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !from || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    const to = el.getBoundingClientRect();
    /* One scale for both sides: a picture grows, it never stretches. */
    const s = Math.min(from.width / to.width, from.height / to.height);
    const x = from.left + (from.width - to.width * s) / 2 - to.left;
    const y = from.top + (from.height - to.height * s) / 2 - to.top;
    const run = el.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(${s})` },
        { transform: 'none' },
      ],
      { duration: 340, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
    );
    return () => run.cancel();
  }, [from, slot.id]);

  const take = async (f: File | undefined) => {
    if (!f) return;
    const got = await open(f, slot);
    if (typeof got === 'string') setBad(got);
    else {
      setBad(null);
      onChange(got);
    }
  };
  const move = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    const r = box.current!.getBoundingClientRect();
    const { w, h } = lie(g.c, slot);
    onChange(
      hold(
        {
          ...g.c,
          x: g.c.x - ((e.clientX - g.x) / r.width) * (slot.w / w),
          y: g.c.y - ((e.clientY - g.y) / r.height) * (slot.h / h),
        },
        slot,
      ),
    );
  };
  const low = crop ? least(crop, slot) : 1;
  return (
    <div className="st-frame">
      <div
        className="st-frame-room"
        data-over={over || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void take(e.dataTransfer.files[0]);
        }}
      >
        {crop ? (
          <div className="st-frame-rest" aria-hidden>
            <div style={css({ '--ratio': slot.w / slot.h })}>
              <Laid c={crop} slot={slot} />
            </div>
          </div>
        ) : null}
        <div
          ref={box}
          className="st-frame-box"
          style={css({ '--ratio': slot.w / slot.h })}
          data-crop={crop ? '' : undefined}
          data-none={shown ? undefined : ''}
          {...(crop
            ? {
                role: 'slider',
                tabIndex: 0,
                'aria-label': `${name}. ${m.frame}`,
                'aria-valuemin': 0,
                'aria-valuemax': 100,
                'aria-valuenow': Math.round(crop.x * 100),
                'aria-valuetext': `${Math.round(crop.x * 100)}% × ${Math.round(crop.y * 100)}%`,
                onPointerDown: (e: PointerEvent) => {
                  if (e.button) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  grab.current = { x: e.clientX, y: e.clientY, c: crop };
                },
                onPointerMove: move,
                onPointerUp: () => (grab.current = null),
                onPointerCancel: () => (grab.current = null),
                onKeyDown: (e: React.KeyboardEvent) => {
                  const by = e.shiftKey ? 0.1 : 0.02;
                  const d = {
                    ArrowLeft: [by, 0],
                    ArrowRight: [-by, 0],
                    ArrowUp: [0, by],
                    ArrowDown: [0, -by],
                  }[e.key];
                  if (!d) return;
                  e.preventDefault();
                  onChange(
                    hold(
                      { ...crop, x: crop.x + d[0]!, y: crop.y + d[1]! },
                      slot,
                    ),
                  );
                },
              }
            : null)}
        >
          {shown ? (
            <Pic value={shown} slot={slot} fit="contain" />
          ) : (
            <ImagePlus size={28} aria-hidden />
          )}
          {value && slot.other ? (
            <span
              className="st-frame-other"
              style={css({ '--other': slot.other.ratio })}
              data-tall={slot.other.ratio < slot.w / slot.h || undefined}
              aria-hidden
            >
              <small>{m.other[slot.other.on]}</small>
            </span>
          ) : null}
        </div>
        {over ? <p aria-hidden>{m.dropNow}</p> : null}
      </div>
      <p className="st-frame-name">
        <b>{name}</b>
        <span>{where}</span>
      </p>
      {crop ? (
        <label className="st-zoom">
          <span>{m.zoom}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(
              (Math.log(crop.zoom / low) / Math.log(4 / low)) * 100,
            )}
            onChange={(e) =>
              onChange(
                hold(
                  {
                    ...crop,
                    zoom: low * (4 / low) ** (Number(e.target.value) / 100),
                  },
                  slot,
                ),
              )
            }
          />
        </label>
      ) : null}
      <div className="st-frame-act">
        <input
          ref={file}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            void take(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="st-btn"
          data-main={value ? undefined : ''}
          onClick={() => file.current?.click()}
        >
          {value ? (
            <Replace size={16} aria-hidden />
          ) : (
            <ImagePlus size={16} aria-hidden />
          )}
          {value ? m.replace : m.choose}
        </button>
        {value !== saved ? (
          <button
            type="button"
            className="st-btn"
            data-plain
            onClick={() => {
              setBad(null);
              onChange(saved);
            }}
          >
            <Undo2 size={16} className="dk-flip" aria-hidden />
            {m.undo}
          </button>
        ) : value ? (
          <button
            type="button"
            className="st-btn"
            data-plain
            onClick={() => onChange(null)}
          >
            {slot.src ? m.remove : m.removeOwn}
          </button>
        ) : null}
      </div>
      {bad ? (
        <p className="st-frame-bad" role="alert">
          <TriangleAlert size={16} aria-hidden />
          {m.bad[bad]}
        </p>
      ) : (
        <p className="st-frame-say" role="status">
          {crop
            ? soft(crop, slot)
              ? m.small
              : m.frame
            : `${m.types}. ${m.size(slot.w, slot.h)}`}
        </p>
      )}
      {children}
    </div>
  );
}

/** The places as small pictures. Pressing one brings it to the frame. */
export function Tiles({
  slots,
  at,
  images,
  saved,
  onPick,
}: {
  slots: Slot[];
  at: string;
  images: Readonly<Record<string, Picture>>;
  saved: Readonly<Record<string, Picture>>;
  onPick: (slot: Slot, from: DOMRect) => void;
}) {
  const { locale } = useStudio();
  const m = more(locale).look;
  return (
    <div className="st-tiles">
      <ul aria-label={m.modes.images}>
        {slots.map((s) => {
          const has = images[s.id];
          const now = has ?? s.src;
          const news = has !== saved[s.id];
          return (
            <li key={s.id} data-wide={s.w > s.h || undefined}>
              <button
                type="button"
                aria-pressed={at === s.id}
                onClick={(e) =>
                  at !== s.id &&
                  onPick(
                    s,
                    e.currentTarget
                      .querySelector('.st-tile')!
                      .getBoundingClientRect(),
                  )
                }
              >
                <span className="st-tile" data-none={now ? undefined : ''}>
                  {now ? (
                    <Pic
                      value={now}
                      slot={s}
                      fit={s.w > s.h ? 'cover' : 'contain'}
                    />
                  ) : (
                    <ImagePlus size={20} aria-hidden />
                  )}
                </span>
                {/* "Day 3 · Secret ingredient": the day is enough here. */}
                <b>{s.name[locale].split(' · ')[0]}</b>
                <small data-news={news || undefined}>
                  {news ? (has ? m.changed : m.gone) : has ? m.yours : null}
                </small>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
