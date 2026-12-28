'use client';

/** Who runs it, and the seats its team sits on. */
import {
  Hourglass,
  Infinity as Endless,
  Minus,
  Plus,
  Search,
  Send,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  isEmail,
  type Deal,
  type Known,
  type Sketch,
  type Workspace,
} from '../../../lib/platform-owner/directory';
import type { Set } from './edit';
import { Fold } from './Fold';
import { Num } from './Num';
import { useDay } from './store';
import { css, initials } from './ui';
import { num } from './words';

/** A person, or the place of one. */
export function Face({
  name,
  size = 32,
}: {
  name: string | null;
  size?: number;
}) {
  return (
    <i
      className="dl-face"
      data-none={!name || undefined}
      style={css({ '--z': `${size}px` })}
      aria-hidden
    >
      {name ? initials(name) : <UserRound size={size * 0.56} strokeWidth={2} />}
    </i>
  );
}

/** How long an invitation works: `otp_expiry` in supabase/config.toml, as on the Team page. */
const LINK_MINUTES = 60;
/** The page looks at the clock by itself, so what it says about a link stays true while it is open. */
function useMinute(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(id);
  }, [on]);
  return now;
}

/** What became of an invitation, and the one thing that can be done about it. */
function Invitation({ d, w }: { d: Deal; w: Workspace }) {
  const { n, invite, want } = useDay();
  const next = d.next;
  const wait = next?.id ? next.invite : next ? null : (d.owner?.invite ?? null);
  const on = Boolean(next || wait);
  const now = useMinute(on);
  const [state, setState] = useState<{ busy: boolean; said: string | null }>({
    busy: false,
    said: null,
  });
  const sending = next?.state === 'waiting';
  /* It leaves by itself. The page only looks when it is gone, and takes over if nobody did. */
  useEffect(() => {
    if (!sending) return;
    let turn = 0;
    const id = window.setInterval(() => {
      turn++;
      if (turn <= 8) want(w.id, true);
      if (turn === 8) void invite(w.id);
      if (turn > 10) window.clearInterval(id);
    }, 1500);
    return () => window.clearInterval(id);
  }, [sending, want, invite, w.id]);
  if (!on) return null;
  const failed =
    next?.state === 'failed' || (wait !== null && wait.sentAt === null);
  const age = wait?.sentAt ? Math.max(0, (now - wait.sentAt) / 60_000) : null;
  const left = age === null ? 0 : Math.ceil(LINK_MINUTES - age);
  const press = async () => {
    setState({ busy: true, said: null });
    const sent = await invite(w.id);
    setState({
      busy: false,
      said:
        sent === 'ok'
          ? null
          : sent === 'too_soon'
            ? n.tooSoon
            : sent === 'too_many'
              ? n.tooMany
              : sent === 'joined'
                ? n.joined
                : n.unsent,
    });
  };
  const taken = next?.problem === 'email_taken';
  return (
    <div className="dl-invite" role="status" data-bad={failed || undefined}>
      {failed ? (
        <TriangleAlert size={16} strokeWidth={2.1} aria-hidden />
      ) : (
        <Hourglass size={16} strokeWidth={2.1} aria-hidden />
      )}
      <span>
        <b>
          {sending
            ? n.sending
            : failed
              ? taken
                ? n.why.owner_email_taken
                : n.unsent
              : n.sent(Math.floor(age ?? 0))}
        </b>
        <small>
          {state.said ??
            (sending || failed ? (
              <bdi dir="ltr">{next?.email ?? d.owner?.email}</bdi>
            ) : left > 0 ? (
              n.linkLives(left)
            ) : (
              n.linkEnded
            ))}
        </small>
      </span>
      {sending || taken || w.life !== 'live' ? null : (
        <button
          type="button"
          className="dl-quiet"
          data-tint
          disabled={state.busy}
          onClick={() => void press()}
        >
          {state.busy ? (
            <i className="wx-spin" />
          ) : (
            <Send size={15} strokeWidth={2.1} aria-hidden />
          )}
          {failed ? n.sendNow : n.sendAgain}
        </button>
      )}
    </div>
  );
}

export function Owner({
  s,
  set,
  w,
  d,
}: {
  s: Sketch;
  set: Set;
  w?: Workspace;
  d?: Deal;
}) {
  const { port, locale, n } = useDay();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const term = q.trim();
  const [found, setFound] = useState<Known[]>([]);
  useEffect(() => {
    if (!open) return;
    const stop = new AbortController();
    const id = window.setTimeout(
      () =>
        void port.owners(term, stop.signal).then(
          (list) => list && setFound(list),
          () => undefined,
        ),
      term ? 160 : 0,
    );
    return () => {
      window.clearTimeout(id);
      stop.abort();
    };
  }, [open, term, port]);
  const o = s.owner?.keep ? (d?.owner ?? null) : s.owner;
  const next =
    s.owner?.keep || (s.owner && s.owner.id !== d?.owner?.id) ? null : d?.next;
  const mine = Boolean(o && (o.id ? o.id !== d?.owner?.id : true));
  const others = found
    .filter((p) => p.id !== o?.id && p.id !== next?.id)
    .slice(0, 5);
  const runs = o?.id ? found.find((p) => p.id === o.id) : undefined;
  const mail = isEmail(term);
  const close = () => {
    setQ('');
    setOpen(false);
  };
  const invite = () => {
    /* A name out of an address is a start, never the answer: it is there to be corrected. */
    const name = mail
      ? term
          .split('@')[0]!
          .replace(/[._\d]+/g, ' ')
          .trim()
          .replace(/(^|\s)\p{L}/gu, (x) => x.toUpperCase())
      : term;
    set({ owner: { name, email: mail ? term.toLowerCase() : '' } });
    close();
  };
  const still = w ? w.life === 'live' : true;
  const list = (p: Known) =>
    p.runs.length ? n.runs(p.runs[0]!, p.many - 1) : n.noRuns;
  return (
    <div className="dl-owner">
      <div className="dl-owner-top" key={o?.id ?? (o ? 'new' : 'none')}>
        <Face name={o?.name || null} size={54} />
        <div>
          {o ? (
            <bdi className="dl-owner-name">{o.name || n.owner}</bdi>
          ) : (
            <b className="dl-owner-name" data-none>
              {next ? next.name : n.noOwner}
            </b>
          )}
          <small>
            {next?.state === 'invited' && o
              ? n.until(next.name)
              : o
                ? mine && !o.id
                  ? w
                    ? n.invited
                    : n.invitedNew
                  : runs && runs.many > 1
                    ? n.alsoRuns(
                        runs.runs
                          .filter((x) => x !== w?.name)
                          .slice(0, 2)
                          .join(locale === 'ar' ? '، ' : ', '),
                      )
                    : n.owner
                : next
                  ? n.notIn
                  : n.later_}
          </small>
        </div>
        {still ? (
          <button
            type="button"
            className="dl-quiet"
            data-tint={!o || undefined}
            aria-expanded={open}
            disabled={Boolean(w && !d)}
            onClick={() => (open ? close() : setOpen(true))}
          >
            {o || next ? n.change : n.addOwner}
          </button>
        ) : null}
      </div>
      {w && d && !mine && !s.owner?.keep ? <Invitation d={d} w={w} /> : null}
      {next && d?.owner ? (
        <p className="dl-next">
          <Face name={next.name} size={28} />
          <bdi>{next.name}</bdi>
          <button
            type="button"
            className="dl-quiet"
            onClick={() =>
              set({
                owner: { id: d.owner!.id, name: d.owner!.name, keep: true },
              })
            }
          >
            {n.takeBack}
          </button>
        </p>
      ) : null}
      {o && mine && !o.id ? (
        <div className="dl-mail">
          <input
            value={o.name}
            dir="auto"
            placeholder={n.ownerName}
            aria-label={n.ownerName}
            maxLength={80}
            onChange={(e) => set({ owner: { ...o, name: e.target.value } })}
          />
          <input
            type="email"
            dir="ltr"
            value={o.email ?? ''}
            placeholder="name@example.com"
            aria-label={n.email}
            autoFocus={!o.email}
            maxLength={254}
            onChange={(e) =>
              set({ owner: { ...o, email: e.target.value.trim() } })
            }
          />
          <small>{n.emailWhy}</small>
        </div>
      ) : null}
      <Fold on={open} onClose={close}>
        <div className="dl-owner-find">
          <label>
            <Search size={16} strokeWidth={2.1} aria-hidden />
            <input
              value={q}
              placeholder={n.ownerFind}
              aria-label={n.ownerFind}
              autoComplete="off"
              autoFocus={open}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !term) return;
                e.preventDefault();
                if (others[0] && !mail) {
                  set({ owner: { id: others[0].id, name: others[0].name } });
                  close();
                } else invite();
              }}
            />
          </label>
          <div>
            {others.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  set({ owner: { id: p.id, name: p.name } });
                  close();
                }}
              >
                <Face name={p.name} size={32} />
                <span>
                  <bdi>{p.name}</bdi>
                  <small>{list(p)}</small>
                </span>
              </button>
            ))}
            {term.length > 1 &&
            !others.some((p) => p.name.toLowerCase() === term.toLowerCase()) ? (
              <button type="button" data-new onClick={invite}>
                <Send size={16} strokeWidth={2.1} aria-hidden />
                <span>{n.invite(term)}</span>
              </button>
            ) : null}
          </div>
        </div>
      </Fold>
    </div>
  );
}

/** Seats for the team. A person sits on a taken one, the free ones wait, and with no limit the row has no end. */
export function Seats({
  label,
  value,
  crew,
  onChange,
}: {
  label: string;
  value: number | null;
  crew?: { n: number; names: string[] };
  onChange: (v: number | null) => void;
}) {
  const { n } = useDay();
  const many = crew?.n ?? 0;
  const faces = crew?.names.slice(0, 8) ?? [];
  /* Looking at how it is set never sets it. */
  const [open, setOpen] = useState(false);
  /* A place is only drawn when there is an end to them. */
  const free =
    value === null
      ? 0
      : Math.min(Math.max(0, value - many), Math.max(2, 12 - faces.length));
  const rest = value === null ? 0 : value - many - free;
  const low = value !== null && value < many;
  return (
    <div className="dl-seats" role="group" aria-label={label}>
      <span className="dl-seats-name">{label}</span>
      <span
        className="dl-seats-row"
        data-endless={value === null || undefined}
        aria-hidden
      >
        {faces.map((x, i) => (
          <span key={`${x}${i}`} title={x}>
            <Face name={x} size={28} />
          </span>
        ))}
        {many > faces.length ? (
          <small>+{num(many - faces.length)}</small>
        ) : null}
        {Array.from({ length: free }, (_, i) => (
          <i key={i} style={css({ '--i': i })} />
        ))}
        {rest > 0 ? <small>+{num(rest)}</small> : null}
      </span>
      <span className="dl-seats-set">
        {value === null && !open ? (
          <button
            type="button"
            className="dl-quiet"
            aria-label={`${label}: ${n.noLimit}. ${n.setLimit}`}
            onClick={() => setOpen(true)}
          >
            <Endless size={18} strokeWidth={2.2} aria-hidden />
            {n.noLimit}
          </button>
        ) : (
          <>
            <button
              type="button"
              aria-label={`${label} −`}
              disabled={value !== null && value <= Math.max(1, many)}
              onClick={() =>
                onChange(value === null ? Math.max(1, many) : value - 1)
              }
            >
              <Minus size={15} strokeWidth={2.4} aria-hidden />
            </button>
            <Num
              value={value}
              none="∞"
              label={label}
              min={Math.max(1, many)}
              max={99_999}
              per={8}
              bad={low}
              auto={open && value === null}
              onChange={onChange}
            />
            <button
              type="button"
              aria-label={`${label} +`}
              onClick={() => onChange(value === null ? many + 1 : value + 1)}
            >
              <Plus size={15} strokeWidth={2.4} aria-hidden />
            </button>
            <button
              type="button"
              aria-label={`${label}: ${n.noLimit}`}
              title={n.noLimit}
              aria-pressed={value === null}
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              <Endless size={17} strokeWidth={2.2} aria-hidden />
            </button>
          </>
        )}
      </span>
      {low ? <small className="dl-seats-low">{n.work(many)}</small> : null}
    </div>
  );
}
