'use client';

import { ArrowRight, MessageCircleReply } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Item } from '../data';
import { dayText, Head, useDesk } from '../kit';
import { firstOf } from '../words';
import type { useQueue } from './pick';

export function Top({
  q,
  children,
}: {
  q: ReturnType<typeof useQueue>;
  children?: ReactNode;
}) {
  const { d, coach, from } = q;
  const { t } = d;
  return (
    <>
      {from?.startsWith('team') && coach ? (
        <button
          type="button"
          className="ec-link fo-back"
          onClick={() => d.go('team', { coach, kind: from.split('.')[1] })}
        >
          <ArrowRight size={16} className="dk-flip fo-arrow" aria-hidden />
          {t.back(firstOf(d.coach(coach).name))}
        </button>
      ) : null}
      <Head
        mark={<MessageCircleReply size={27} strokeWidth={2.2} />}
        title={t.follow}
        side={children}
      >
        <span>{t.unsent(d.world.unsent)}</span>
        {d.done.length ? <span>{t.done(d.done.length)}</span> : null}
      </Head>
    </>
  );
}
export function Who({ i, big }: { i: Item; big?: boolean }) {
  const { t, l, coach } = useDesk();
  return (
    <div className="fo-who" data-big={big || undefined}>
      <h2>
        <bdi>{i.name}</bdi>
      </h2>
      {i.handle ? <small dir="ltr">{i.handle}</small> : null}
      <p>
        <span>{t.sent(dayText(i.hours, l))}</span>
        <span>
          <bdi>{coach(i.coach).name}</bdi>
        </span>
      </p>
    </div>
  );
}
