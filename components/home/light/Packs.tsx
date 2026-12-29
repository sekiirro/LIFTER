'use client';

/** Every client of the gym, cut by the package they are on. Press a part, or its name: it is lit, and its clients are one press away. */
import { Package } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { memo } from 'react';
import type { Kept } from '../day/memory';
import type { Packs as Parts } from '../day/model';
import { Go, Sign } from './bits';
import { useChoice, useLight, useSeen } from './decide';

export const Packs = memo(function Packs({
  packs,
  total,
  ws: gym,
  kept,
}: {
  packs: Parts;
  total: number;
  ws: string;
  kept: Kept;
}) {
  const { t, to } = useLight();
  const [chosen, onChoose] = useChoice(kept, 'pack');
  const still = !!useReducedMotion();
  const [host, seen] = useSeen<HTMLElement>();
  const all = packs.rest
    ? [
        ...packs.list,
        { id: 'others', name: t.others(packs.others), clients: packs.rest },
      ]
    : packs.list;
  const on = all.find((p) => p.id === chosen) ?? all[0];
  const ws = `?workspace=${gym}`;
  const pct = (n: number) => {
    const x = (n / total) * 100;
    return x > 0 && x < 1 ? '<1' : String(Math.round(x));
  };
  return (
    <section
      ref={host}
      className="hm-packs"
      data-tour="wo-home-packages"
      data-seen={seen || undefined}
      aria-label={t.packs}
    >
      <header>
        <Sign icon={Package}>{t.packs}</Sign>
        <span>{t.clients(total)}</span>
      </header>
      {on ? (
        <>
          <div className="hm-band" aria-hidden>
            {all.map((p) => (
              <button
                key={p.id}
                type="button"
                tabIndex={-1}
                data-on={p === on || undefined}
                style={{ flexGrow: p.clients }}
                onClick={() => onChoose(p.id)}
              />
            ))}
          </div>
          <ul>
            {all.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={p === on}
                  aria-label={`${p.name}. ${t.clients(p.clients)}. ${t.share(pct(p.clients))}`}
                  onClick={() => onChoose(p.id)}
                >
                  {p === on ? (
                    <motion.i
                      layoutId={still ? undefined : 'hm-pack'}
                      transition={{
                        type: 'spring',
                        visualDuration: 0.3,
                        bounce: 0,
                      }}
                      aria-hidden
                    />
                  ) : null}
                  <span>
                    <bdi dir={p.id === 'others' ? 'auto' : 'ltr'}>{p.name}</bdi>
                  </span>
                  <b>{new Intl.NumberFormat('en').format(p.clients)}</b>
                  <small dir="ltr">{pct(p.clients)}%</small>
                </button>
              </li>
            ))}
          </ul>
          <Go
            href={to(
              on.id === 'others'
                ? `/packages${ws}`
                : `/clients${ws}&package=${encodeURIComponent(on.id)}`,
            )}
          >
            {on.id === 'others' ? t.packsGo : t.openThem(on.clients)}
          </Go>
        </>
      ) : (
        <p className="hm-clear">{t.noPacks}</p>
      )}
    </section>
  );
});
