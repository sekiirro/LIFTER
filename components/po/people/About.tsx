'use client';

/** One person: who they are, how the month is going, where they work, their account, and the way out. Everything opens where it stands. */
import { Check, ChevronRight, Copy, Info } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { agoText, count, dateText, firstName, moneyText, put } from './copy';
import {
  clientsOf,
  LINK_MINUTES,
  movesFor,
  onlyOwnerOf,
  standing,
  type Person,
} from '../../../lib/platform-owner/people';
import { useTeam } from './store';
import { minutesLeft, Pop, Segments, SendAgain, WsTile } from './ui';
import type { Figure, Grounds } from './figure';
import { Glyph, type GlyphName } from './Glyph';
import { Hold } from './Hold';
import { Name } from './Name';
import { hueOf, Peep } from './Peep';
import { Places } from './Places';
import { PointsCard } from './Points';
import { Roles } from './Roles';
import { moreFor, tenure } from './words';

type Draws = { figure: (id: string) => Figure; grounds: Grounds };
type Props = Draws & {
  p: Person;
  /** Came from a link to one month's points. */ start: string | null;
  onLeave: (p: Person, keep: boolean) => Promise<boolean>;
  onSink: (n: number) => void;
  onSent: () => void;
  onAddOwner: (ws: string) => void;
};

export function About({
  p,
  start,
  onLeave,
  onSink,
  onSent,
  onAddOwner,
  figure,
  grounds,
}: Props) {
  const [leaving, setLeaving] = useState(false),
    [turned, setTurned] = useState(false);
  const way = useRef<HTMLButtonElement>(null),
    page = useRef<HTMLDivElement>(null),
    from = useRef<DOMRect | null>(null);
  /* The red button that was pressed is the one that is held: it travels to its new place, and back again when they stay. */
  const turn = (to: boolean, pressed?: Element | null) => {
    from.current = pressed?.getBoundingClientRect() ?? null;
    setTurned(true);
    setLeaving(to);
  };
  useLayoutEffect(() => {
    const was = from.current,
      el = leaving
        ? page.current?.querySelector('.ptr-pa-leave .ptr-ho-btn')
        : way.current;
    from.current = null;
    if (!was || !el || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    const b = el.getBoundingClientRect(),
      rtl = getComputedStyle(el).direction === 'rtl';
    el.animate(
      [
        {
          translate: `${rtl ? was.right - b.right : was.left - b.left}px ${was.top - b.top}px`,
        },
        { translate: '0 0' },
      ],
      { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [leaving]);
  useEffect(() => () => onSink(0), []); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => {
    onSink(0);
    turn(false, page.current?.querySelector('.ptr-pa-leave .ptr-ho-btn'));
    requestAnimationFrame(() => way.current?.focus({ preventScroll: true }));
  };
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        ref={(el) => {
          if (el) page.current = el;
        }}
        key={leaving ? 'leave' : 'view'}
        exit={{ opacity: 0, transition: { duration: 0.12 } }}
        data-turned={turned || undefined}
        className="ptr-pk-vars ptr-pf"
        style={{ '--h': hueOf(figure(p.id), grounds) } as CSSProperties}
      >
        {leaving ? (
          <Leave
            p={p}
            onBack={back}
            onLeave={onLeave}
            onSink={onSink}
            onAddOwner={onAddOwner}
            figure={figure}
            grounds={grounds}
          />
        ) : (
          <div className="ptr-pa">
            <Name p={p}>
              <Role p={p} f={figure(p.id)} grounds={grounds} />
            </Name>
            {p.invite ? (
              <Door p={p} onSent={onSent} />
            ) : p.role === 'owner' ? null : (
              <PointsCard
                key={p.id}
                p={p}
                figure={figure}
                grounds={grounds}
                start={start}
              />
            )}
            <Places p={p} onLeave={(e) => turn(true, e)} />
            <Account p={p} />
            <Way
              p={p}
              ref={way}
              back={turned}
              onGo={() => turn(true, way.current)}
            />
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

/** What they are here, and when they were last here. The role opens into what it can do. */
function Role({ p, f, grounds }: { p: Person; f: Figure; grounds: Grounds }) {
  const { t, locale, now } = useTeam();
  const m = moreFor(locale),
    [sheet, setSheet] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        className="ptr-pf-role"
        aria-haspopup="dialog"
        aria-expanded={!!sheet}
        aria-label={put(m.roleOf, { role: t[p.role] })}
        onClick={(e) => setSheet(e.currentTarget)}
      >
        <Glyph is={p.role} size={18} />
        {t[p.role]}
        <Info size={14} aria-hidden />
      </button>
      {p.invite ? null : (
        <span
          className="ptr-pf-seen"
          data-fresh={(p.seen && now - p.seen < 3_600_000) || undefined}
        >
          {p.seen
            ? put(m.here, { ago: agoText(p.seen, locale, now) })
            : t.never}
        </span>
      )}
      {sheet ? (
        <Pop
          anchor={sheet}
          from="start"
          onClose={() => setSheet(null)}
          label={m.roles}
        >
          <div
            className="ptr-pk-vars"
            style={{ '--h': hueOf(f, grounds) } as CSSProperties}
          >
            <Roles p={p} f={f} grounds={grounds} />
          </div>
        </Pop>
      ) : null}
    </>
  );
}

/** Not here yet: how far their invitation has come, and the one thing to do about it. */
function Door({ p, onSent }: { p: Person; onSent: () => void }) {
  const { t, locale, now } = useTeam();
  const m = moreFor(locale),
    left = minutesLeft(p, now),
    ok = standing(p, now) === 'waiting',
    invite = p.invite!,
    never = !invite.times;
  return (
    <section className="ptr-do" data-ok={ok || undefined}>
      <div className="ptr-do-top">
        <span className="ptr-do-mail" aria-hidden>
          <Glyph is="mail" size={30} />
        </span>
        <div>
          <h3>{put(t.notYet, { name: firstName(p.name) })}</h3>
          <p key={String(ok)}>
            {never
              ? m.linkNever
              : ok
                ? left === 1
                  ? m.linkOk1
                  : put(m.linkOk, { n: left })
                : put(m.linkGone, {
                    ago: agoText(
                      invite.sentAt + LINK_MINUTES * 60_000,
                      locale,
                      now,
                    ),
                  })}
          </p>
        </div>
        <SendAgain
          key={p.id}
          ids={[p.id]}
          main={!ok}
          label={ok ? t.again : t.send}
          onSent={onSent}
        />
      </div>
      <ol className="ptr-do-way">
        <li data-done>
          <b>{m.madeOn}</b>
          <span>{dateText(p.added, locale, now)}</span>
        </li>
        <li
          data-done={ok || undefined}
          data-ended={!ok || undefined}
          style={
            {
              '--left': ok
                ? Math.max(
                    0,
                    Math.min(
                      1,
                      (now - invite.sentAt) / (LINK_MINUTES * 60_000),
                    ),
                  )
                : 0,
            } as CSSProperties
          }
        >
          <b>
            {invite.times > 1
              ? put(m.linkSentN, { n: invite.times })
              : m.linkSent}
          </b>
          <span>{never ? '' : agoText(invite.sentAt, locale, now)}</span>
        </li>
        <li>
          <b>{m.firstIn}</b>
          <span>{put(m.waitingFor, { name: firstName(p.name) })}</span>
        </li>
      </ol>
    </section>
  );
}

/** Three facts, each with what can be done to it: copied, opened, or only read. */
function Account({ p }: { p: Person }) {
  const { t, locale, now, wsOf } = useTeam();
  const m = moreFor(locale),
    [done, setDone] = useState(false);
  const money = p.pay ? moneyText(p.pay.minor, p.pay.currency, locale) : null;
  const old = p.places.length ? p.left : p.left.slice(0, -1);
  return (
    <section className="ptr-ac">
      <h3>{m.account}</h3>
      <div className="ptr-ac-facts">
        <button
          type="button"
          className="ptr-ac-one"
          data-done={done || undefined}
          title={p.email}
          onClick={() => {
            void navigator.clipboard?.writeText(p.email).catch(() => {});
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          }}
        >
          <Fact is="mail" name={t.email}>
            <bdi dir="ltr">{p.email}</bdi>
          </Fact>
          <span className="ptr-ac-act ptr-tm-swap" aria-hidden>
            <Copy size={16} data-off={done ? 'up' : undefined} />
            <Check
              size={16}
              strokeWidth={2.8}
              data-off={done ? undefined : 'down'}
            />
          </span>
          <span className="ptr-ro-sr" role="status">
            {done ? t.copied : t.copy}
          </span>
        </button>
        {money ? (
          <Link
            className="ptr-ac-one"
            href={`/payroll?person=${p.id}&from=team`}
            title={t.openPayroll}
          >
            <Fact is="wallet" name={t.pay}>
              <b className="ptr-tm-num">{money.n}</b> {money.currency}{' '}
              {t.perMonth}
            </Fact>
            <span className="ptr-ac-act" aria-hidden>
              <ChevronRight size={16} className="ptr-pp-flip" />
            </span>
          </Link>
        ) : (
          <div className="ptr-ac-one">
            <Fact is="wallet" name={t.pay}>
              <span className="ptr-ac-soft">{t.noPay}</span>
            </Fact>
          </div>
        )}
        <div className="ptr-ac-one">
          <Fact is="calendar" name={p.invite ? t.evAdded : m.start}>
            {dateText(p.added, locale, now)}
            {p.invite ? null : <small>{tenure(p.added, now, locale)}</small>}
          </Fact>
        </div>
      </div>
      {old.length ? (
        <p className="ptr-ac-was">
          {old
            .map((x) =>
              put(m.was, {
                ws: wsOf(x.ws).name,
                d: dateText(x.until, locale, now),
              }),
            )
            .join('  ')}
        </p>
      ) : null}
    </section>
  );
}
const Fact = ({
  is,
  name,
  children,
}: {
  is: GlyphName;
  name: string;
  children: ReactNode;
}) => (
  <>
    <span className="ptr-ac-ico" aria-hidden>
      <Glyph is={is} size={21} />
    </span>
    <span className="ptr-ac-says">
      <small>{name}</small>
      <span>{children}</span>
    </span>
  </>
);

/** The way out says what it does before it is pressed. */
function Way({
  p,
  ref,
  back,
  onGo,
}: {
  p: Person;
  ref: React.Ref<HTMLButtonElement>;
  back: boolean;
  onGo: () => void;
}) {
  const { t, locale } = useTeam();
  const m = moreFor(locale),
    n = clientsOf(p);
  return (
    <div className="ptr-pa-way">
      <button
        ref={ref}
        type="button"
        className="ptr-ho-ask"
        data-big
        data-back={back || undefined}
        onClick={onGo}
      >
        <Glyph is="door" size={21} />
        {put(t.remove, { name: firstName(p.name) })}
      </button>
      <p>
        {p.invite ? m.endLink : p.places.length ? m.endAll : m.endNone}
        {n && p.role === 'coach'
          ? ` ${put(m.endMoves, { n: count(locale, n, 'client') })}`
          : ''}
      </p>
    </div>
  );
}

/** Before somebody goes: where their clients would land, person by person, by the rule the backend really uses. */
function Leave({
  p,
  onBack,
  onLeave,
  onSink,
  onAddOwner,
  figure,
  grounds,
}: Draws & {
  p: Person;
  onBack: () => void;
  onLeave: (p: Person, keep: boolean) => Promise<boolean>;
  onSink: (n: number) => void;
  onAddOwner: (ws: string) => void;
}) {
  const { t, locale, people, wsOf, personOf } = useTeam();
  const m = moreFor(locale),
    [keep, setKeep] = useState(false),
    [busy, setBusy] = useState(false);
  const only = onlyOwnerOf(p, people),
    moves = movesFor(p, people),
    first = firstName(p.name);
  if (only.length)
    return (
      <div className="ptr-pa ptr-pa-leave">
        <h2>{put(t.onlyOwner, { ws: wsOf(only[0]!).name })}</h2>
        <p className="ptr-pa-lead">{t.onlyOwnerHelp}</p>
        <div className="ptr-pa-leave-end">
          <button
            type="button"
            className="ptr-tm-btn"
            data-big
            data-main
            onClick={() => onAddOwner(only[0]!)}
          >
            {t.addOwner}
          </button>
          <button
            type="button"
            className="ptr-tm-btn"
            data-quiet
            onClick={onBack}
          >
            {t.cancel}
          </button>
        </div>
      </div>
    );
  return (
    <div className="ptr-pa ptr-pa-leave">
      <h2>{put(t.removeQ, { name: first })}</h2>
      {p.places.length ? (
        <Segments
          plain
          label={put(t.removeQ, { name: first })}
          value={keep ? 'keep' : 'gone'}
          items={[
            { id: 'gone', label: t.removeAcc },
            { id: 'keep', label: t.closeAcc },
          ]}
          onChange={(v) => setKeep(v === 'keep')}
        />
      ) : null}
      <p className="ptr-pa-lead" key={String(keep)}>
        {keep ? t.closeLead : t.removeLead}
      </p>
      {moves.length ? (
        <section className="ptr-pa-moves">
          <h3>{t.goTo}</h3>
          <ul>
            {moves.map((x) => (
              <li key={x.ws}>
                <WsTile ws={wsOf(x.ws)} />
                <span className="ptr-pa-from">
                  <b className="ptr-tm-num">
                    {count(locale, x.from, 'client')}
                  </b>
                  <bdi title={wsOf(x.ws).name}>{wsOf(x.ws).name}</bdi>
                </span>
                {keep || x.alone ? (
                  <span className="ptr-pa-none">{t.withoutCoach}</span>
                ) : (
                  <span className="ptr-pa-to">
                    {x.to.map((y, i) => {
                      const to = personOf(y.id)!;
                      return (
                        <span key={y.id} style={{ '--i': i } as CSSProperties}>
                          <Peep
                            f={figure(y.id)}
                            tone={to.invite ? 'line' : 'full'}
                            grounds={grounds}
                          />
                          <span>
                            <bdi title={to.name}>{firstName(to.name)}</bdi>
                            {to.invite ? <em>{t.notJoinedCoach}</em> : null}
                          </span>
                          <b className="ptr-tm-num" dir="ltr">
                            +{y.n}
                          </b>
                        </span>
                      );
                    })}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {!keep && moves.some((x) => !x.alone) ? (
            <p className="ptr-tm-help">{t.goNote}</p>
          ) : null}
        </section>
      ) : null}
      <Hold
        key={`hold-${keep}`}
        label={keep ? t.holdClose : t.hold}
        twiceLabel={keep ? m.closeTwice : m.goneTwice}
        busyLabel={t.working}
        busy={busy}
        cancel={t.cancel}
        onCancel={onBack}
        onProgress={onSink}
        onDone={() => {
          setBusy(true);
          void onLeave(p, keep).then((ok) => {
            if (!ok) {
              setBusy(false);
              onSink(0);
            } else if (keep) {
              onSink(0);
              onBack();
            }
          });
        }}
      />
    </div>
  );
}
