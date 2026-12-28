'use client';

/**
 * The first page of one gym. Its name, two figures that lead to their work, what needs the owner beside the end of the month's
 * line, the team below it, then who ends soon and who is on what.
 */
import { useCallback, useMemo, useRef } from 'react';
import { empty as nobody, quiet, sure } from '../day/model';
import { useDay } from '../day/store';
import { LightContext, useDecide, useLight, useWords } from './decide';
import { Head } from './Head';
import { Month } from './Month';
import { Packs } from './Packs';
import { Queue } from './Queue';
import { Calm, Dead, First, Notice } from './States';
import { Team } from './Team';
import { Week } from './Week';
import './home.css';

export function Line() {
  const { day } = useDay();
  const words = useWords();
  return (
    <LightContext value={words}>
      {!day.you && !day.team && day.total === null ? <Dead /> : <Whole />}
    </LightContext>
  );
}
function Whole() {
  const root = useRef<HTMLElement>(null);
  const d = useDecide(root);
  const { locale } = useLight();
  const { day, kept } = d;
  const { asking, again } = d;
  const head = useMemo(() => ({ day, asking, again }), [day, asking, again]);
  const team = !!day.team?.list.length;
  const empty = nobody(day);
  const leave = useCallback(
    (id: string) => {
      kept.last = id;
    },
    [kept],
  );
  const calm = !d.items.length && !d.slot && !d.many && sure(day);
  return (
    <main
      ref={root}
      className="hm"
      data-home-dashboard
      data-tour="wo-home-title"
      data-quiet={quiet(day) || undefined}
      lang={locale}
    >
      <Head d={head} />
      <Notice d={d} />
      {empty ? (
        <First day={day} />
      ) : (
        <div className="hm-grid" data-solo={!team || undefined}>
          {calm ? <Calm day={day} /> : day.you ? <Queue d={d} /> : null}
          {day.money ? (
            <Month
              m={day.money}
              day={day.today}
              ws={day.gym.id}
              paid={d.paid}
              behind={d.behind}
            />
          ) : null}
          {day.ends ? (
            <Week ends={day.ends} ws={day.gym.id} kept={kept} onLeave={leave} />
          ) : null}
          {team ? (
            <Team
              team={day.team!}
              ws={day.gym.id}
              kept={kept}
              onLeave={leave}
            />
          ) : null}
          {day.packs?.list.length && day.total ? (
            <Packs
              packs={day.packs}
              total={day.total}
              ws={day.gym.id}
              kept={kept}
            />
          ) : null}
        </div>
      )}
    </main>
  );
}
