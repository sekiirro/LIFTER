'use client';

/** What happened to one link, drawn and read downwards. Only what LIFTER records is told: nothing here says the link was
    sent, because nobody can know. The words are there at once; only the drawing takes its time. */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Link } from '../../../lib/platform-owner/registration-links';
import {
  apart,
  calm,
  isOpen,
  isSoon,
  moment,
  Money,
  partsOf,
  partWhen,
  useWords,
} from './logic';
import { css, GoTo } from './parts';
import { useData, useNow } from './store';
import { Art, type Scene } from './art';
import { copyFor } from './copy';
import { Face } from './ui';

type Stop = {
  key: string;
  scene: Scene;
  done: boolean;
  /** Only a time the record really holds. */
  at: string | null;
  title: string;
  say: ReactNode;
  extra?: ReactNode;
};
/** Drawn in full the first time a link is opened, and in half the time after that. */
const seen = new Set<string>();
/** A longer wait is a longer way: minutes stay close, most of a day stands clearly apart. */
const reach = (minutes: number) =>
  Math.round(24 + Math.min(1, Math.log1p(minutes) / Math.log1p(1440)) * 46);

function useStops(link: Link): Stop[] {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const now = useNow();
  const when = (at: string) => moment(at, now, locale, true);
  const client = link.client;
  const open = isOpen(link);
  const stops: Stop[] = [
    {
      key: 'created',
      scene: 'created',
      done: true,
      at: link.created_at,
      title: c.sCreated,
      say: (
        <>
          {when(link.created_at)}
          {link.by ? (
            <span>
              {c.by} <bdi>{link.by}</bdi>
            </span>
          ) : null}
        </>
      ),
      extra: link.note ? (
        <span className="rs-said">
          <bdi>{link.note}</bdi>
        </span>
      ) : null,
    },
  ];
  if (link.opened_at)
    stops.push({
      key: 'opened',
      scene: 'opened',
      done: true,
      at: link.opened_at,
      title: c.sOpened,
      say: when(link.opened_at),
    });
  else if (open)
    stops.push({
      key: 'opened',
      scene: 'opened',
      done: false,
      at: null,
      title: c.sNotOpened,
      say: c.sNotOpenedHint,
    });
  if (link.consumed_at) {
    stops.push({
      key: 'registered',
      scene: 'registered',
      done: true,
      at: link.consumed_at,
      title: c.sRegistered,
      say: when(link.consumed_at),
      extra: client ? (
        <span className="rs-who">
          <Face name={client.name} />
          <bdi>{client.name}</bdi>
        </span>
      ) : null,
    });
    if (client?.approval === 'waiting')
      stops.push({
        key: 'waiting',
        scene: 'waiting',
        done: false,
        at: null,
        title: c.sWaiting,
        say: c.sWaitingHint,
        extra: (
          <GoTo page="approvals" className="rx-btn">
            {t.toApprovals}
          </GoTo>
        ),
      });
    else if (client)
      stops.push(
        client.approval === 'approved'
          ? {
              key: 'approved',
              scene: 'approved',
              done: true,
              at: null,
              title: c.sApproved,
              say: c.sApprovedHint,
            }
          : {
              key: 'rejected',
              scene: 'rejected',
              done: true,
              at: null,
              title: c.sRejected,
              say: c.sRejectedHint,
            },
      );
  } else if (open)
    stops.push({
      key: 'register',
      scene: 'registered',
      done: false,
      at: null,
      title: c.sRegister,
      say: c.sNotRegistered,
    });
  else
    stops.push({
      key: 'expired',
      scene: 'expired',
      done: true,
      at: link.valid_until,
      title: c.sExpired,
      say: (
        <>
          {when(link.valid_until)}
          <span>{link.opened_at ? c.sLeft : c.sNever}</span>
        </>
      ),
    });
  return stops;
}

export function Story({
  link,
  here: arrived,
}: {
  link: Link;
  /** The panel is already open: nothing to wait for. */
  here?: boolean;
}) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const now = useNow();
  const root = useRef<HTMLElement>(null);
  const [quick] = useState(() => seen.has(link.id));
  useEffect(() => {
    const id = setTimeout(() => seen.add(link.id), 900);
    return () => clearTimeout(id);
  }, [link.id]);
  const stops = useStops(link);
  const open = isOpen(link);
  const paused = useData().block === 'full' && open;
  const soon = isSoon(link, now);
  const last = stops.findLastIndex((s) => s.done);
  const left = apart(link.valid_until, now);
  /* The light stands where the story has got to, and walks there while the line is drawn. */
  const glow = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = root.current!;
    const spot = (x: Element) => {
      const a = el.getBoundingClientRect();
      const b = x.getBoundingClientRect();
      return `translate(${b.left + b.width / 2 - a.left}px, ${b.top + b.height / 2 - a.top}px)`;
    };
    const put = () => {
      const at = el.querySelector('[data-here]');
      if (at && glow.current) glow.current.style.transform = spot(at);
    };
    put();
    const first = el.querySelector('.rs-art');
    if (!calm() && glow.current && first)
      glow.current.animate(
        { transform: [spot(first), glow.current.style.transform] },
        {
          duration: (500 + 150 * last) * (quick || arrived ? 0.5 : 1),
          delay: arrived ? 0 : 260,
          fill: 'backwards',
          easing: 'cubic-bezier(0.77, 0, 0.175, 1)',
        },
      );
    const see = new ResizeObserver(put);
    see.observe(el);
    return () => see.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each story
  }, []);
  return (
    <section
      ref={root}
      className="rs"
      data-soon={soon || undefined}
      data-end={link.status === 'expired' || undefined}
      style={css({
        '--k': quick || arrived ? 0.5 : 1,
        ...(arrived ? { '--base': '0ms' } : {}),
      })}
      aria-label={c.story}
    >
      <span className="rs-amb" aria-hidden>
        <span ref={glow} />
      </span>
      <ol>
        {stops.map((s, i) => {
          const next = stops[i + 1];
          const here = open && i === last;
          const span =
            s.at && next?.at ? apart(next.at, Date.parse(s.at)) : null;
          /* Between what happened and what has not, the line goes as far as today's hours have. */
          const part = !next
            ? 0
            : next.done
              ? 1
              : here
                ? Math.min(
                    0.8,
                    Math.max(
                      0.2,
                      1 -
                        left.all /
                          Math.max(
                            1,
                            apart(link.valid_until, Date.parse(link.created_at))
                              .all,
                          ),
                    ),
                  )
                : i === last
                  ? 1
                  : 0;
          return (
            <li
              key={s.key}
              data-done={s.done || undefined}
              data-scene={s.scene}
              style={css({
                '--i': i,
                /* In a tall window the ways share the room, each by how long it took. */
                '--grow': !next ? 0 : span ? reach(span.all) : here ? 56 : 30,
              })}
            >
              <span
                className="rs-art"
                data-here={(open ? false : i === stops.length - 1) || undefined}
              >
                <Art
                  scene={s.scene}
                  ghost={!s.done && s.scene !== 'waiting'}
                  letter={[...(link.client?.name.trim() ?? '')][0]}
                />
              </span>
              <div className="rs-text">
                <b>{s.title}</b>
                <p>{s.say}</p>
                {s.extra}
              </div>
              {next ? (
                <span
                  className="rs-way"
                  data-now={here || undefined}
                  style={css({
                    '--part': part,
                    ...(span ? { '--way-h': `${reach(span.all)}px` } : {}),
                  })}
                >
                  <i aria-hidden />
                  {here ? (
                    <span className="rs-now" data-here>
                      <span>
                        <b>{paused ? c.paused : c.now}</b>{' '}
                        {t.left(left.h, left.m)}
                      </span>
                    </span>
                  ) : span && span.all > 0 ? (
                    <small>{c.later(t.span(span.h, span.m))}</small>
                  ) : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** What the client pays, in the order it is due. */
export function Money2({ link }: { link: Link }) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const parts = partsOf(link);
  const over =
    link.status === 'expired' || link.client?.approval === 'rejected';
  const title = over ? c.offered : c.pays;
  return (
    <section className="rs-pays" aria-label={title}>
      <h3>{title}</h3>
      {parts.length < 2 ? (
        <p>
          <Money minor={parts[0]!.amount} currency={link.currency} />
          {c.whole}
        </p>
      ) : (
        <ol>
          {parts.map((p, i) => (
            <li key={i} data-first={!i || undefined}>
              <Money minor={p.amount} currency={link.currency} />
              <i aria-hidden />
              <span>{i ? partWhen(p.days, t) : c.first}</span>
            </li>
          ))}
          {
            <li data-all>
              <Money minor={link.price_minor} currency={link.currency} />
              <i aria-hidden />
              <span>{c.inAll(parts.length)}</span>
            </li>
          }
        </ol>
      )}
    </section>
  );
}
/** Where its address went. */
export function Once() {
  const { locale } = useWords();
  const { host } = useData();
  return (
    <p className="rs-once">
      <span dir="ltr" lang="en">
        {host}••••••••
      </span>
      {copyFor(locale).addressOnce}
    </p>
  );
}
