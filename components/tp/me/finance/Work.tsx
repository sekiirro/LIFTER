'use client';
import { ClipboardCheck, Dumbbell, UtensilsCrossed } from 'lucide-react';
import type { CSSProperties, MouseEvent } from 'react';
import { Failed, Go, Mark } from './bits';
import { cairo, type WorkRead } from './model';
import { Flow, Num, useLang } from './parts';
import { monthName } from './words';

/** One gym at a time: what to do next, then how the month’s check-ins went. Money never changes with the gym. */
export function WorkCard({
  w,
  name,
  now,
  today,
  retry,
}: {
  w: WorkRead;
  /** The gym that is open now. */
  name: string;
  now: string;
  /** Today of this gym, on the late work when asked. */
  today: (late: boolean) => {
    href: string;
    onClick: (e: MouseEvent<HTMLAnchorElement>) => void;
  };
  retry: () => Promise<void>;
}) {
  const { l, t } = useLang();
  const month = monthName(cairo(now).month, l);
  const here = typeof w === 'object' ? w : null;
  const all = here ? here.checkin + here.food + here.plan : null;
  const late = here?.late ?? 0;
  const kinds = [
    [here?.checkin, t('متابعات', 'Check-ins'), ClipboardCheck],
    [here?.food, t('تعديلات أكل', 'Food changes'), UtensilsCrossed],
    [here?.plan, t('خطط لأول مرة', 'First plans'), Dumbbell],
  ] as const;
  const done = here?.month;
  return (
    <section
      className="fin-card fin-work"
      data-tour="tp-my-workload"
      aria-busy={w === 'loading' || undefined}
    >
      <header>
        <Mark g={{ name, left: false }} />
        <h2>
          {t('شغلك دلوقتي في', 'Your work now in')}{' '}
          <bdi key={name} className="fin-swap">
            {name}
          </bdi>
        </h2>
      </header>
      {w === 'failed' ? (
        <Failed
          what={t(
            'مقدرناش نجيب شغل الجيم ده',
            'This gym’s work could not be loaded',
          )}
          retry={retry}
        />
      ) : w === 'none' ? (
        <p className="fin-none">
          <strong>
            {t('مفيش شغل ليك في الجيم ده', 'You have no work in this gym')}
          </strong>
        </p>
      ) : (
        <>
          <div className="fin-todo">
            <div>
              <p className="fin-lead" data-late={!!late || undefined}>
                {all === null ? (
                  <span className="fin-wait" style={{ inlineSize: 150 }} />
                ) : all ? (
                  <>
                    <b>
                      <bdi dir="ltr">
                        <Flow value={late || all} />
                      </bdi>
                    </b>{' '}
                    {late
                      ? t(
                          late === 1 || late > 10
                            ? 'مهمة متأخرة'
                            : 'مهام متأخرة',
                          late === 1 ? 'late task' : 'late tasks',
                        )
                      : t(
                          all === 1 || all > 10
                            ? 'مهمة مستنياك'
                            : 'مهام مستنياك',
                          all === 1 ? 'task waiting' : 'tasks waiting',
                        )}
                  </>
                ) : (
                  t('مفيش حاجة مستنياك', 'Nothing is waiting')
                )}
              </p>
              <p className="fin-of">
                {all === null ? (
                  <span role="status">
                    {t('بنجيب شغل الجيم', 'Loading this gym’s work')}
                  </span>
                ) : late ? (
                  <>
                    {t('من', 'out of')}{' '}
                    <bdi dir="ltr">
                      <Flow value={all} />
                    </bdi>{' '}
                    {t('مستنيينك', 'waiting for you')}
                  </>
                ) : all ? (
                  t('ولا واحدة متأخرة', 'None of them late')
                ) : (
                  t('كل شغلك هنا خلص', 'All your work here is done')
                )}
              </p>
              <a
                className="fin-cta"
                data-key="today"
                data-quiet={(all !== null && !late) || undefined}
                {...today(!!late)}
              >
                <Go>
                  {late
                    ? t('راجع المتأخر', 'Review the late ones')
                    : t('افتح النهارده', 'Open Today')}
                </Go>
              </a>
            </div>
            <ul>
              {kinds.map(([n, k, Icon]) => (
                <li key={k} data-zero={n === 0 || undefined}>
                  <Icon aria-hidden />
                  <span>{k}</span>
                  <b>
                    {n === undefined ? (
                      <span className="fin-wait" style={{ inlineSize: 18 }} />
                    ) : (
                      <bdi dir="ltr">
                        <Flow value={n} />
                      </bdi>
                    )}
                  </b>
                </li>
              ))}
            </ul>
          </div>
          <div
            className="fin-done"
            data-full={
              (done && done.sent > 0 && done.done >= done.sent) || undefined
            }
          >
            <p>
              <span>
                {here && !done
                  ? t(
                      `مقدرناش نجيب متابعات ${month}`,
                      `${month} check-ins could not be loaded`,
                    )
                  : done?.sent === 0
                    ? t(
                        `لسه مفيش متابعات وصلتك في ${month}`,
                        `No check-ins have come in for ${month} yet`,
                      )
                    : t(
                        `راجعت من متابعات ${month}`,
                        `${month} check-ins reviewed`,
                      )}
              </span>
              {done?.sent ? (
                <b>
                  <bdi dir="ltr">
                    <Flow value={done.done} />
                  </bdi>{' '}
                  <small>
                    {t('من', 'of')} <Num>{done.sent}</Num>
                  </small>
                </b>
              ) : null}
            </p>
            {/* The light and the rounded track of Progressive Flux Loader (21st.dev/@ruixen.ui), on a real fraction. */}
            <div
              className="fin-flux"
              role={done?.sent ? 'progressbar' : undefined}
              aria-valuemin={done?.sent ? 0 : undefined}
              aria-valuemax={done?.sent || undefined}
              aria-valuenow={done?.sent ? done.done : undefined}
              aria-valuetext={
                done?.sent
                  ? t(
                      `${done.done} من ${done.sent}`,
                      `${done.done} of ${done.sent}`,
                    )
                  : undefined
              }
              aria-label={
                done?.sent
                  ? t(
                      `متابعات ${month} اللي راجعتها`,
                      `${month} check-ins you reviewed`,
                    )
                  : undefined
              }
              data-none={!done?.sent || undefined}
              style={
                {
                  '--v': done?.sent ? Math.min(1, done.done / done.sent) : 0,
                } as CSSProperties
              }
            >
              <i />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
