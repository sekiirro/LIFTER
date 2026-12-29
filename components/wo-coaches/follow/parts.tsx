'use client';

import { ArrowRight, MessageCircleReply } from 'lucide-react';
import type { Item } from '../data';
import { dayText, Head, useDesk } from '../kit';
import { firstOf } from '../words';
import type { useQueue } from './pick';

export function Top({ q }: { q: ReturnType<typeof useQueue> }) {
  /* The pile's own margin counts; the head does not say it again. */
  const short = q.d.look === '4';
  const { d, total, late, coach, from } = q;
  const { t } = d;
  return (
    <>
      {from === 'team' && coach ? (
        <button
          type="button"
          className="ec-link fo-back"
          onClick={() => d.go('team', { coach })}
        >
          <ArrowRight size={16} className="dk-flip fo-arrow" aria-hidden />
          {t.back(firstOf(d.coach(coach).name))}
        </button>
      ) : null}
      <Head
        mark={<MessageCircleReply size={27} strokeWidth={2.2} />}
        title={t.follow}
      >
        {short ? null : total.length ? (
          <span>{t.waitingReview(total.length)}</span>
        ) : (
          <span>{t.none}</span>
        )}
        {late && !short ? <span>{t.lateN(late)}</span> : null}
        <span>{t.unsent(d.world.unsent)}</span>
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
