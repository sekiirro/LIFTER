'use client';
/** Two clocks drawn on one scale of time. One present for all rows: what lies before it has passed, what lies after it is left. */
import { memo } from 'react';
import type { Row } from './port';
import { css } from './ui';
import type { Say } from './say';

/* Minutes: two days and a quarter back, a day ahead. Equal lengths are equal times. */
const FROM = -54 * 60,
  TO = 24 * 60;
export const at = (m: number) =>
  ((Math.min(TO, Math.max(FROM, m)) - FROM) / (TO - FROM)) * 100;
const seg = (a: number, b: number) => ({
  insetInlineStart: `${at(a)}%`,
  inlineSize: `${Math.max(0, at(b) - at(a))}%`,
});

export const Ticks = ({ s }: { s: Say }) => (
  <div className="tdk-ticks" aria-hidden>
    {(
      [
        [-2880, s.t('من يومين', '2 days ago')],
        [-1440, s.t('امبارح', 'yesterday')],
        [0, s.t(`دلوقتي ${s.clock}`, `now ${s.clock}`)],
        [s.ahead, s.moment(s.ahead).toLocaleLowerCase('en')],
      ] as const
    ).map(([m, say]) => (
      <span
        key={m}
        data-now={m === 0 || undefined}
        style={{ insetInlineStart: `${at(m)}%` }}
      >
        {say}
      </span>
    ))}
  </div>
);
/** Said once, above the first two lines, where nothing else stands. */
export const Key = ({ s: { t } }: { s: Say }) => (
  <p className="tdk-key" aria-hidden>
    <span>
      <i data-k="wait" />
      {t('العميل مستني', 'client waiting')}
    </span>
    <span>
      <i data-k="light" />
      {t('وقت المدرب', 'coach’s time')}
    </span>
    <span>
      <i data-k="over" />
      {t('تأخير', 'late')}
    </span>
  </p>
);
export const Grid = ({ s }: { s: Say }) => (
  <div className="tdk-grid" aria-hidden>
    {[-2880, -1440, 0, s.ahead].map((m) => (
      <i
        key={m}
        data-now={m === 0 || undefined}
        style={{ insetInlineStart: `${at(m)}%` }}
      />
    ))}
  </div>
);
/** The client's wait on the upper line, the coach's own time on the lower one: they may begin at different moments. */
export const Thread = memo(function Thread({
  r,
  s,
  i = 0,
}: {
  r: Row;
  s: Say;
  i?: number;
}) {
  const moved = r.began > r.sent + 1,
    due = r.due,
    late = due !== null && due < 0,
    lit = due === null ? 0 : Math.min(0, due);
  return (
    <span
      className="tdk-thread"
      data-moved={moved || undefined}
      data-due={due !== null || undefined}
      data-late={late || undefined}
      style={css({ '--i': Math.min(i, 9) })}
      aria-hidden
    >
      {/* the client: since they sent it */}
      <i
        className="tdk-wait"
        data-cut={r.sent < FROM || undefined}
        style={seg(r.sent, 0)}
      />
      {r.sent >= FROM && (
        <i
          className="tdk-sent"
          style={{ insetInlineStart: `${at(r.sent)}%` }}
        />
      )}
      {/* the coach: from the start of their time to its end */}
      {due !== null && (
        <>
          {due > FROM && (
            <span className="tdk-light" style={seg(r.began, lit)}>
              <i />
              <b />
            </span>
          )}
          {moved && r.began >= FROM && (
            <i
              className="tdk-began"
              style={{ insetInlineStart: `${at(r.began)}%` }}
            />
          )}
          {late ? (
            <i
              className="tdk-over"
              data-cut={due < FROM || undefined}
              style={seg(due, 0)}
            />
          ) : (
            <i className="tdk-left" style={seg(0, due)} />
          )}
          {due > FROM ? (
            <i
              className="tdk-due"
              style={{ insetInlineStart: `${at(due)}%` }}
            />
          ) : (
            <i className="tdk-cut" data-late style={{ insetInlineStart: 0 }} />
          )}
        </>
      )}
      <span className="tdk-when">
        {r.sent >= FROM && (
          <small style={{ insetInlineStart: `${at(r.sent)}%` }}>
            {s.t('اتبعتت', 'sent')} <bdi>{s.moment(r.sent)}</bdi>
          </small>
        )}
        {moved && r.began >= FROM && (
          <small style={{ insetInlineStart: `${at(r.began)}%` }}>
            {r.mine
              ? s.t('وصلت لك', 'came to you')
              : s.t('بدأ وقت المدرب', 'coach’s time began')}{' '}
            <bdi>{s.moment(r.began)}</bdi>
          </small>
        )}
        {due !== null && due > FROM && (
          <small data-due style={{ insetInlineStart: `${at(due)}%` }}>
            {s.t('الميعاد', 'due')} <bdi>{s.moment(due)}</bdi>
          </small>
        )}
      </span>
    </span>
  );
});
/** The one time that matters, and the wait under it. */
export function times(r: Row, s: Say) {
  const { t, span } = s;
  return {
    main:
      r.due === null
        ? t('مفيش ميعاد', 'No deadline')
        : r.due < 0
          ? t(`متأخر ${span(r.due)}`, `${span(r.due)} late`)
          : t(`فاضل ${span(r.due)}`, `${span(r.due)} left`),
    sub:
      r.began > r.sent + 1
        ? t(`العميل مستني من ${span(r.sent)}`, `client waiting ${span(r.sent)}`)
        : t(`اتبعتت من ${span(r.sent)}`, `sent ${span(r.sent)} ago`),
    heat:
      r.due === null
        ? undefined
        : r.due < 0
          ? 'late'
          : r.due <= 60
            ? 'soon'
            : undefined,
  };
}
/** Which one it is: its week in the subscription, or its day where it has none. */
export const which = (r: Row, { t, date }: Say) =>
  r.week === null
    ? r.on
      ? t(`متابعة ${date(r.on)}`, `Check-in of ${date(r.on)}`)
      : t('متابعة', 'Check-in')
    : t(`أسبوع ${r.week}`, `Week ${r.week}`);
/** What is worth knowing before opening. Never anything from the answers. */
export const context = (r: Row, { t, weeks, span }: Say) =>
  r.refused
    ? r.refused.mine
      ? t('مراجعتك اترفضت', 'Your review was refused')
      : t('المراجعة اترفضت', 'The review was refused')
    : r.due === null
      ? t('مفيش مدرب مسؤول دلوقتي', 'Nobody is responsible right now')
      : r.left
        ? t(
            'العميل اتنقل، ودي لسه عليك',
            'The client moved, this one stays yours',
          )
        : r.mine && r.began > r.sent + 1
          ? t(
              `اتنقل لك من ${span(r.began)}`,
              `Moved to you ${span(r.began)} ago`,
            )
          : r.first
            ? t('أول متابعة', 'First check-in')
            : r.silent
              ? t(
                  `فات ${weeks(r.silent)} من غير متابعة`,
                  `${weeks(r.silent)} missed before this`,
                )
              : null;
/** The same answer a while later: nothing is asked again, the clocks have only gone on. */
export const later = (r: Row, by: number): Row => {
  if (!by) return r;
  const due = r.due === null ? null : r.due - by;
  return {
    ...r,
    sent: r.sent - by,
    began: r.began - by,
    due,
    band: due !== null && due < 0 ? 'late' : r.band,
  };
};
