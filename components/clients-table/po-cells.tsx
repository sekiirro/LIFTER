'use client';
/** The Platform Owner's cells. Each one draws the one thing its column is about, and says it in words beside it. */
import {
  AlarmClock,
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CirclePause,
  CircleSlash,
  CircleX,
  Hourglass,
  Undo2,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import { Fragment, useId, useState } from 'react';
import type { ClientDirectoryRow } from '../../lib/client-directory/directory-v2';
import type { Locale } from '../../lib/design/preferences';
import { numberingLocale } from '../../lib/i18n/format';
import { Disc } from '../po/clients/Disc';
import { scaleOf } from '../po/clients/model';
import { curve } from '../po/clients/vis';
import { displayName } from '../../lib/client-directory/table-model';
import { useListLook } from './list-look';

const DAY = 86_400;
/* The day comes first, as on the client's own page. */
const both = (o: Intl.DateTimeFormatOptions) => ({
  en: new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', ...o }),
  ar: new Intl.DateTimeFormat(numberingLocale('ar'), {
    timeZone: 'Africa/Cairo',
    ...o,
  }),
});
const DATE = both({ day: 'numeric', month: 'short' }),
  DATE_YEAR = both({ day: 'numeric', month: 'short', year: 'numeric' }),
  NUMBER = {
    en: new Intl.NumberFormat('en', { maximumFractionDigits: 1 }),
    ar: new Intl.NumberFormat('ar-EG-u-nu-latn', { maximumFractionDigits: 1 }),
  };
const CAIRO = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }),
  THIS_YEAR = String(new Date().getFullYear());
const span = (secs: number, locale: Locale) => {
  const a = Math.abs(secs),
    days = a >= DAY && (a % DAY === 0 || a >= 2 * DAY);
  const v = Math.max(1, days ? Math.floor(a / DAY) : Math.floor(a / 3_600));
  if (locale !== 'ar')
    return new Intl.NumberFormat('en', {
      style: 'unit',
      unit: days ? 'day' : 'hour',
      unitDisplay: 'long',
    }).format(v);
  const [one, two, few] = days
      ? ['يوم', 'يومين', 'أيام']
      : ['ساعة', 'ساعتين', 'ساعات'],
    m = v % 100;
  return v === 1
    ? one!
    : v === 2
      ? two!
      : `${v} ${m >= 3 && m <= 10 ? few : one}`;
};
const ICON: { [k: string]: typeof CircleCheck } = {
  active: CircleCheck,
  expiring: AlarmClock,
  expired: CircleX,
  frozen: CirclePause,
  awaiting_activation: CircleDashed,
  pending_approval: Hourglass,
  refunded: Undo2,
};
export function PoStatus({ life, label }: { life: string; label: string }) {
  const I = ICON[life] ?? CircleSlash;
  return (
    <span className="chip" data-life={life}>
      <I size={14} aria-hidden />
      {label}
    </span>
  );
}
/** The person, in the colour of the state they are in. */
export function PoFace({
  row,
  name,
  own,
}: {
  row: ClientDirectoryRow;
  name: string;
  /** What the sign on one of the reader's own clients means. The row says it in words as well. */
  own?: string;
}) {
  return (
    <span
      className="tw-face"
      aria-hidden
      data-life={row.lifecycleState}
      title={own}
    >
      <i>
        {name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => [...w][0])
          .join('\u200c')}
      </i>
      {own ? (
        <u className="tw-own">
          <UserRound size={11} strokeWidth={2.75} />
        </u>
      ) : null}
    </span>
  );
}
export function PoWorkspace({
  label,
  href,
}: {
  label: string;
  href: string | null;
}) {
  const in2 = (
    <>
      <i aria-hidden>
        {label
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0])
          .join('')}
      </i>
      <bdi>{label}</bdi>
    </>
  );
  return href ? (
    <Link className="tw-ws" href={href} title={label}>
      {in2}
    </Link>
  ) : (
    <span className="tw-ws" title={label}>
      {in2}
    </span>
  );
}
/** On a phone the exact last day unfolds in the row. Whose is open outlives the list, so the way back finds every row as tall as it was. */
const unfolded = new Set<string>();
/** The term in one glance: the body above, the weeks below, what is left in words. */
export function PoTerm({
  row,
  locale,
}: {
  row: ClientDirectoryRow;
  locale: Locale;
}) {
  const ar = locale === 'ar',
    lang = ar ? 'ar' : 'en',
    lastId = useId(),
    [open, setOpen] = useState(() => unfolded.has(row.clientId)),
    { picture, airy, pack } = useListLook(),
    got = picture?.(row.clientId),
    pic = got ?? null,
    n = (v: number) => NUMBER[lang].format(v);
  const date = (iso: string) =>
    (iso.slice(0, 4) === THIS_YEAR ? DATE[lang] : DATE_YEAR[lang]).format(
      new Date(iso),
    );
  const idle =
    row.lifecycleState === 'awaiting_activation' ||
    row.lifecycleState === 'pending_approval';
  /* Whole Cairo days, today included, the same count the client's page shows. */
  const last = row.effectiveExpiry
      ? new Date(Date.parse(row.effectiveExpiry) - 3_600_000).toISOString()
      : null,
    back =
      row.lifecycleState === 'frozen' && row.resumptionDate
        ? row.resumptionDate.slice(0, 10)
        : null;
  const over = row.lifecycleState === 'expired',
    today = CAIRO.format(new Date()),
    left = last
      ? Math.round(
          (Date.parse(CAIRO.format(new Date(row.effectiveExpiry!))) -
            Date.parse(back ?? today)) /
            86_400_000,
        )
      : 0;
  const W = 252,
    H = 52,
    w = pic?.weeks ?? [],
    step = W / Math.max(1, w.length),
    /* Airy: the ring around a late one stays clear of its neighbour, up to eighteen weeks. */
    size = Math.min(17, step * (airy ? 0.68 : 0.84)),
    tr = pic?.trend,
    v = tr?.points ?? [],
    [lo, hi] = scaleOf(tr?.key ?? '', v.length ? v.map((p) => p.v) : [0]);
  const x = (p: number) => 3 + Math.max(0, Math.min(1, p)) * (W - 6),
    y = (q: number) => (hi === lo ? 14 : 5 + ((hi - q) / (hi - lo)) * 19),
    path = curve(v.map((p) => ({ x: x(p.at), y: y(p.v) }))),
    z = v[v.length - 1];
  const d = v.length > 1 ? Math.round((z!.v - v[0]!.v) * 10) / 10 : null;
  return (
    <span className="tw-term-cell" data-wait={got === undefined || undefined}>
      <svg
        className="tw-term"
        data-m={tr?.hue}
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        role={d !== null ? 'img' : undefined}
        aria-label={
          tr && d !== null
            ? `${tr.name[lang]} ${n(z!.v)} ${tr.unit[lang]} (${d > 0 ? '+' : d < 0 ? '−' : ''}${n(Math.abs(d))})`
            : undefined
        }
        aria-hidden={d === null || undefined}
      >
        <defs>
          <linearGradient id={`tw${row.clientId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--m)" stopOpacity="0.42" />
            <stop offset="1" stopColor="var(--m)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {v.length > 1 && (
          <>
            <path
              d={`${path}L${x(z!.at)} 33L${x(v[0]!.at)} 33Z`}
              fill={`url(#tw${row.clientId})`}
            />
            <path d={path} className="tw-line" />
          </>
        )}
        {z && <circle cx={x(z.at)} cy={y(z.v)} r="3" className="tw-end" />}
        {w.length > 18 ? (
          <>
            <rect y={H - 8} width={W} height="6" rx="3" className="tw-track" />
            <rect
              y={H - 8}
              width={Math.max(6, pic!.lived * W)}
              height="6"
              rx="3"
              className="tw-lived"
            />
          </>
        ) : (
          w.map((k, i) => (
            <Fragment key={i}>
              {/* Late is a ring here as on the clock beside it: a shape, since a gym's own colour can be close to red. */}
              {k.s === 'late' ? (
                <circle
                  cx={step * (i + 0.5)}
                  cy={H - 9.5}
                  r={size / 2 + 2.6}
                  className="tw-late"
                />
              ) : null}
              <Disc
                s={k.s}
                part={k.part}
                size={size}
                x={step * (i + 0.5)}
                y={H - 9.5}
              />
            </Fragment>
          ))
        )}
      </svg>
      <span className="tw-two">
        {idle ? (
          <b data-quiet>{ar ? 'لسه ما بدأش' : 'Not started'}</b>
        ) : !last ? (
          <b data-quiet>—</b>
        ) : (
          <>
            <span className="tw-lead">
              <b
                data-tone={
                  over
                    ? 'red'
                    : row.lifecycleState === 'expiring'
                      ? 'orange'
                      : undefined
                }
              >
                {over
                  ? ar
                    ? `خلص من ${span(Math.max(1, -left) * DAY, locale)}`
                    : `Ended ${span(Math.max(1, -left) * DAY, locale)} ago`
                  : !back && left <= 1
                    ? ar
                      ? 'النهارده آخر يوم'
                      : 'Last day today'
                    : ar
                      ? `فاضل ${span(left * DAY, locale)}`
                      : `${span(left * DAY, locale)} left`}
              </b>
              {!back && (
                <button
                  type="button"
                  className="tw-when"
                  aria-expanded={open}
                  aria-controls={lastId}
                  aria-label={
                    ar
                      ? `آخر يوم لـ ${displayName(row)}`
                      : `Last day, ${displayName(row)}`
                  }
                  onClick={() => {
                    if (open) unfolded.delete(row.clientId);
                    else unfolded.add(row.clientId);
                    setOpen(!open);
                  }}
                >
                  <ChevronDown size={16} aria-hidden />
                </button>
              )}
            </span>
            <small
              id={lastId}
              data-last={back ? undefined : ''}
              data-open={open || undefined}
            >
              {back
                ? ar
                  ? `يرجع ${date(back)}، آخر يوم ${date(last)}`
                  : `back ${date(back)}, last day ${date(last)}`
                : ar
                  ? `آخر يوم ${date(last)}`
                  : `last day ${date(last)}`}
            </small>
          </>
        )}
        {row.packageName &&
          (pack?.(row) ?? (
            <PoPackage name={row.packageName} tier={row.packageTierRank} />
          ))}
      </span>
    </span>
  );
}
export function PoPackage({
  name,
  tier,
}: {
  name: string;
  tier: number | null;
}) {
  return (
    <span className="tw-pack" data-tier={tier ?? 0} title={name}>
      <bdi>{name}</bdi>
    </span>
  );
}
/** What is owed, on the 24 hours it has. */
export function PoUrgency({
  row,
  locale,
}: {
  row: ClientDirectoryRow;
  locale: Locale;
}) {
  const { own } = useListLook(),
    ar = locale === 'ar',
    left = row.urgencyRemainingSeconds,
    life = row.lifecycleState,
    L = 2 * Math.PI * 12;
  if (left === null || !row.urgencyKind)
    return life === 'active' || life === 'expiring' ? (
      <span className="tw-calm">
        <CircleCheck size={16} aria-hidden />
        {ar ? 'مفيش متابعة مستنية' : 'All reviewed'}
      </span>
    ) : (
      <span className="tw-calm" data-none>
        —
      </span>
    );
  const plan = row.urgencyKind === 'plan',
    client = !plan && !row.urgencySourceSubmissionId,
    t = span(left, locale),
    late = left < 0,
    part = late
      ? 1
      : Math.max(0.02, Math.min(1, 1 - left / (client ? 4 * DAY : DAY)));
  return (
    <span
      className="tw-due"
      data-late={late || undefined}
      data-client={client || undefined}
      data-soon={(!late && !client && left < 6 * 3600) || undefined}
    >
      <svg viewBox="0 0 30 30" width="30" height="30" aria-hidden>
        <circle cx="15" cy="15" r="12" className="tw-due-t" />
        <circle
          cx="15"
          cy="15"
          r="12"
          className="tw-due-v"
          strokeDasharray={`${part * L} ${L}`}
          transform="rotate(-90 15 15)"
        />
        <g transform="translate(15 15)">
          <Disc
            s={client ? 'now' : late ? 'late' : 'waiting'}
            part={1}
            size={13}
            x={0}
            y={0}
          />
        </g>
      </svg>
      <span className="tw-two">
        <b>
          {late
            ? ar
              ? `متأخرة ${t}`
              : `${t} late`
            : ar
              ? `فاضل ${t}`
              : `${t} left`}
        </b>
        <small>
          {plan
            ? ar
              ? 'خطة مطلوبة'
              : 'Plan to deliver'
            : client
              ? ar
                ? 'العميل لسه هيبعت'
                : 'Client to send'
              : ar
                ? 'متابعة للمراجعة'
                : 'Check-in to review'}
          {client || (own && row.hasResponsibleTrainer) ? null : (
            <span className="tw-who">
              {' · '}
              <bdi>
                {row.responsibleTrainerName ??
                  (ar ? 'من غير مدرب' : 'No coach')}
              </bdi>
            </span>
          )}
        </small>
      </span>
    </span>
  );
}
