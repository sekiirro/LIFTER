'use client';

/**
 * C: the seam. One line runs down the page, from the month to its packages to single payments. On one side what the gym keeps,
 * on the other what LIFTER takes. Every payment is cut by the same line, so nobody has to take the share on trust.
 */
import { ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState, type CSSProperties } from 'react';
import { GYM_SETTLE } from '../../../lib/design/gym-light';
import { byPack, openTotal, sumsOf, type Money } from '../model';
import { records } from '../sample';
import { amount, percent, useWords, whole } from '../words';
import { Head } from './bits';

export function Seam({ money }: { money: Money; read?: unknown }) {
  const w = useWords();
  const { t, monthName, date } = w;
  const { month, open } = money;
  const all = useMemo(() => sumsOf(month), [month]);
  const packs = useMemo(() => byPack(month), [month]);
  const [pack, setPack] = useState<string | null>(null);
  const most = packs[0]!.sums;
  const list = useMemo(
    () =>
      pack ? records(money.gym, month.month, { pack }).slice(-6).reverse() : [],
    [pack, money.gym, month.month],
  );
  const row = (gym: number, fee: number, of = most) =>
    ({
      '--g': gym / of.gym,
      '--f': fee / of.fee,
      '--rate': of.fee / of.gym,
    }) as CSSProperties;
  return (
    <main className="mn" data-look="c">
      <Head w={w} money={money} />
      <section className="mc-field">
        <div className="mc-top">
          <p>
            <span>{t.gym}</span>
            <b dir="ltr">
              {whole(all.gym)}
              <small> EGP</small>
            </b>
            <em>{t.before}</em>
          </p>
          <p data-side="fee">
            <span>{t.fee}</span>
            <b dir="ltr">{whole(all.fee)}</b>
            <em>{t.feeOf(percent(all.fee, all.net))}</em>
          </p>
        </div>
        <ol className="mc-rows">
          {packs.map((p) => (
            <li
              key={p.id}
              data-open={pack === p.id || undefined}
              data-dim={(pack !== null && pack !== p.id) || undefined}
            >
              <button
                type="button"
                aria-expanded={pack === p.id}
                style={row(p.sums.gym, p.sums.fee)}
                onClick={() => setPack(pack === p.id ? null : p.id)}
              >
                <span className="mc-name">
                  <ChevronDown size={18} aria-hidden />
                  <bdi>{p.name}</bdi>
                </span>
                <b dir="ltr">{whole(p.sums.gym)}</b>
                <i className="mc-gym" aria-hidden />
                <i className="mc-fee" aria-hidden />
                <b dir="ltr" data-side="fee">
                  {whole(p.sums.fee)}
                </b>
              </button>
              <AnimatePresence initial={false}>
                {pack === p.id ? (
                  <motion.ul
                    initial={{ height: 0 }}
                    animate={{ height: 'auto' }}
                    exit={{ height: 0 }}
                    transition={GYM_SETTLE}
                  >
                    {list.map((x, i) => (
                      <motion.li
                        key={x.id}
                        initial={{ y: -14, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        transition={{ ...GYM_SETTLE, delay: 0.03 * i }}
                        style={row(x.minor - x.fee, x.fee, {
                          gym: 504000 * 0.9 * 2,
                          fee: 504000 * 0.1 * 2,
                        } as typeof most)}
                      >
                        <span className="mc-name">
                          <bdi>{x.client}</bdi>
                          <small>
                            {date(
                              `${month.month}-${String(x.day).padStart(2, '0')}`,
                            )}
                          </small>
                        </span>
                        <b dir="ltr">{whole(x.minor - x.fee)}</b>
                        <i className="mc-gym" aria-hidden />
                        <i className="mc-fee" aria-hidden />
                        <b dir="ltr" data-side="fee">
                          {whole(x.fee)}
                        </b>
                      </motion.li>
                    ))}
                  </motion.ul>
                ) : null}
              </AnimatePresence>
            </li>
          ))}
        </ol>
        <div className="mc-end">
          <p>
            {t.net(monthName(month.month))} <b>{amount(all.net)}</b>
          </p>
          <p>
            {t.back} <b>{amount(all.back)}</b>
          </p>
          <p>
            {t.paid} <b>{amount(all.paid)}</b>
          </p>
          <p data-out>
            {t.out} <b>{amount(openTotal(open))}</b>{' '}
            <em>
              {t.late} {amount(open.late.minor)}
            </em>
          </p>
        </div>
      </section>
    </main>
  );
}
