'use client';

/**
 * Who carries what, on request: the team's clients as one strip, cut at every coach, in the order of the lanes. Its width is work,
 * never merit, and nothing else is on it: what waits is said by the lanes alone.
 */
import { ChevronDown } from 'lucide-react';
import type { CSSProperties, Ref } from 'react';
import { firstName, put } from '../copy';
import { useTeam } from '../store';
import type { Lane } from './Performance';
import { own, say } from './words';

const idAt = (el: EventTarget) =>
  (el as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id ?? null;
/** `now`: the clients they have today. Otherwise the check-ins that came in that month. */
export const loadOf = (lanes: readonly Lane[], now: boolean) =>
  lanes
    .filter((x) => x.p)
    .map((x) => ({ x, n: now ? x.clients : x.n.due + x.n.on }))
    .filter((p) => p.n > 0);
type Parts = ReturnType<typeof loadOf>;
const sum = (parts: Parts) => parts.reduce((n, p) => n + p.n, 0);

export function LoadToggle({
  parts,
  now,
  open,
  onOpen,
  ref,
}: {
  parts: Parts;
  now: boolean;
  open: boolean;
  onOpen: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const { locale } = useTeam(),
    w = say(locale);
  return (
    <button
      ref={ref}
      type="button"
      className="wk-loads"
      aria-expanded={open}
      aria-controls="wk-load"
      aria-keyshortcuts="L"
      title={`${w.kbLoad} · L`}
      onClick={onOpen}
    >
      {put(now ? w.loadNow : w.loadThen, { n: sum(parts) })}
      <ChevronDown size={15} aria-hidden />
    </button>
  );
}
export function Load({
  parts,
  lit,
  onLit,
  onShow,
}: {
  parts: Parts;
  lit: string | null;
  onLit: (id: string | null) => void;
  onShow: (id: string) => void;
}) {
  const { locale } = useTeam(),
    w = say(locale),
    all = sum(parts);
  return (
    <section id="wk-load" className="wk-load" aria-label={w.kbLoad}>
      {/* One picture, not a row of buttons: the narrowest parts are too small to aim at, and every lane below opens the same coach. */}
      <div
        className="wk-river"
        role="img"
        aria-label={parts
          .map(({ x, n }) =>
            put(w.loadOne, {
              name: own(x.p!.name),
              n,
              of: all,
              p: `${Math.round((n / all) * 100)}%`,
            }),
          )
          .join('. ')}
        onPointerMove={(e) =>
          e.pointerType === 'mouse' && onLit(idAt(e.target))
        }
        onPointerLeave={() => onLit(null)}
        onClick={(e) => {
          const id = idAt(e.target);
          if (id) onShow(id);
        }}
      >
        {parts.map(({ x, n }) => (
          <span
            key={x.id}
            className="wk-reach"
            data-id={x.id}
            data-on={lit === x.id || undefined}
            title={`${x.p!.name}: ${n}`}
            style={{ '--share': n } as CSSProperties}
          >
            <i />
            <span>
              <bdi>{firstName(x.p!.name)}</bdi>
              <b>{n}</b>
            </span>
          </span>
        ))}
      </div>
    </section>
  );
}
