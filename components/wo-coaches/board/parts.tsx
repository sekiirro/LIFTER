'use client';

import { Trophy } from 'lucide-react';
import type { Month } from '../data';
import { Head, useDesk } from '../kit';
import { monthName } from '../words';

export function Top({ m, children }: { m: Month; children?: React.ReactNode }) {
  const { t, l, world } = useDesk();
  return (
    <Head mark={<Trophy size={27} strokeWidth={2.2} />} title={t.board} side={children}>
      <span>
        {monthName(m.month, l)} {m.month.slice(0, 4)}
      </span>
      <span>{world.months.length === 1 ? t.alone : m === world.months[0] ? t.seen : t.past}</span>
    </Head>
  );
}
export function Out({ m }: { m: Month }) {
  const { t } = useDesk();
  const n = m.out.reduce((a, x) => a + x.count, 0);
  return (
    <section className="lo-out">
      <h2>
        {t.outT} <span className="ec-num">{n}</span>
      </h2>
      <ul>
        {m.out.map((x) => (
          <li key={x.why}>
            <span>{t.outWhy[x.why]}</span>
            <b className="ec-num">{x.count}</b>
          </li>
        ))}
      </ul>
      {m.hidden ? <p>{t.hidden(m.hidden)}</p> : null}
    </section>
  );
}
