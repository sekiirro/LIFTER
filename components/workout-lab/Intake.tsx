'use client';

/* What the client said, beside what the plan does with it. Nothing here is judged: the two are only put next to each other. */
import { HeartPulse, X } from 'lucide-react';
import { working } from '../../lib/workout-lab/types';
import { dayName, notFor, openDay } from './actions';
import { exercise, useLab, useLabStore, useShown } from './store';
import { EQUIP, minutes } from './words';

export function Intake({ wide }: { wide?: boolean }) {
  const lab = useLabStore();
  const t = lab.t;
  const { client, locale } = lab.get();
  const shown = useShown();
  useLab((s) => s.settings);
  const mine = useLab((s) => s.mine);
  const a = lab.analysis(shown);
  const trains = a.cycle
    ? Math.round(((a.trainingDays * 7) / a.cycle) * 10) / 10
    : 0;
  const sessions = shown.days.filter(
    (d) => d.kind === 'session' && d.items.some((i) => working(i)),
  );
  const longest = sessions.reduce<{ m: number; id: string | null }>(
    (best, d) => {
      const m = minutes(lab.clock(d).total[1]);
      return m > best.m ? { m, id: d.id } : best;
    },
    { m: 0, id: null },
  );
  const longDay = shown.days.find((d) => d.id === longest.id);
  const missing = client.equipment
    ? shown.days.flatMap((d) =>
        d.items
          .filter(
            (i) =>
              !exercise(i.ex).equipment.some((q) =>
                client.equipment!.includes(q),
              ),
          )
          .map((i) => ({ day: d, item: i })),
      )
    : [];
  const no = (mine.notFor[client.id] ?? []).map(exercise);
  const go = (dayId: string, itemId?: string) => {
    openDay(lab, dayId);
    if (itemId)
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`.ec-page [data-name="${itemId}"]`)
          ?.focus(),
      );
  };
  return (
    <div className="ec-intake" data-wide={wide ? '' : undefined}>
      <div>
        {client.goal[locale] && <h3>{client.goal[locale]}</h3>}
        {(client.level[locale] || client.place[locale]) && (
          <p>
            {[client.level[locale], client.place[locale]]
              .filter(Boolean)
              .join(t('، ', ', '))}
          </p>
        )}
        {client.care && (
          <p className="ec-intake-care">
            <HeartPulse size={17} aria-hidden />
            {client.care[locale]}
          </p>
        )}
        <dl className="ec-intake-both">
          <div>
            <dt />
            <dd>{t('طلب', 'Asked for')}</dd>
            <dd>{t('في الخطة', 'In the plan')}</dd>
          </div>
          <div
            data-off={
              client.days && trains && Math.abs(trains - client.days) >= 0.5
                ? ''
                : undefined
            }
          >
            <dt>{t('أيام في الأسبوع', 'Days a week')}</dt>
            <dd>{client.days ?? '–'}</dd>
            <dd>{trains || '–'}</dd>
          </div>
          <div
            data-off={
              client.minutes && longest.m > client.minutes ? '' : undefined
            }
          >
            <dt>{t('دقايق في المرة', 'Minutes each time')}</dt>
            <dd>{client.minutes ?? '–'}</dd>
            <dd>
              {longDay ? (
                <button
                  type="button"
                  title={t(
                    `أطول يوم: ${dayName(lab, longDay)}`,
                    `Longest day: ${dayName(lab, longDay)}`,
                  )}
                  onClick={() => go(longDay.id)}
                >
                  {longest.m}
                </button>
              ) : (
                '–'
              )}
            </dd>
          </div>
          {client.equipment && (
            <div data-off={missing.length ? '' : undefined}>
              <dt>{t('أدوات مش عنده', 'Equipment they lack')}</dt>
              <dd>–</dd>
              <dd>{missing.length || '–'}</dd>
            </div>
          )}
        </dl>
        {missing.length > 0 && (
          <ul className="ec-intake-list">
            {missing.slice(0, 6).map(({ day, item }) => (
              <li key={item.id}>
                <button type="button" onClick={() => go(day.id, item.id)}>
                  <span dir="auto">{exercise(item.ex)[locale]}</span>
                  <small>{EQUIP[exercise(item.ex).equip]![locale]}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {no.length > 0 && (
          <>
            <h4>
              {t(
                `مش مناسب لـ ${client.first.ar}`,
                `Not for ${client.first.en}`,
              )}
            </h4>
            <ul className="ec-intake-list">
              {no.map((e) => (
                <li key={e.id}>
                  <p>
                    <span dir="auto">{e[locale]}</span>
                    <button
                      type="button"
                      className="ec-icon"
                      aria-label={t(
                        `رجّع ${e.ar} للاقتراحات`,
                        `Suggest ${e.en} again`,
                      )}
                      onClick={() => notFor(lab, e.id, false)}
                    >
                      <X size={14} aria-hidden />
                    </button>
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div>
        {client.answers.length > 0 ? (
          <dl className="ec-intake-say">
            {client.answers.map((x) => (
              <div key={x.ask.en}>
                <dt>{x.ask[locale]}</dt>
                <dd>{x.say[locale]}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <small>{client.answered[locale]}</small>
      </div>
    </div>
  );
}
