'use client';

/** The states where they really happen: what is asked, where the ways lead, who may be told what. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { activeTpDestination } from '../../lib/trainer-portal/navigation';
import { useSignOut } from '../auth/SignOutForm';
import { useDeckContext } from '../po/deck/context';
import { useShellCopy } from '../shell/wo/hooks';
import { askGyms, askHere } from './ask';
import type { Gym } from './gyms.server';
import { open, takeOpening, UP } from './open';
import { reach } from './reach';
import { StateView, type Tried } from './StateView';
import { stateWords } from './words';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/* ---- there is no such page */

/** The list the address belonged to, read from the address alone. A stranger's client and a typing mistake look the same. */
function useList(
  coach: boolean,
): { href: string; label: string; client: boolean } | null {
  const deck = useDeckContext();
  const { locale } = useShellCopy();
  const path = usePathname() ?? '/';
  const all = stateWords[locale].lost.act;
  if (!deck)
    return coach && activeTpDestination(path) === 'clients'
      ? { href: '/clients', label: all, client: false }
      : null;
  const { key } = deck.plan.placeFrom(path, new URLSearchParams());
  const listed = [true, false].some((inside) =>
    deck.plan.groups(inside).some((group) => group.items.includes(key)),
  );
  if (!listed || key === 'home' || key === 'overview') return null;
  return {
    href: deck.href({ key, ws: deck.ws?.id }),
    label: key === 'clients' ? all : deck.plan.label(key, locale),
    client: key === 'clients',
  };
}

/**
 * A 404 that came with the document sits in a frame which the app keeps while one moves on inside it, so every next
 * address would be "not found" as well. Once such a document has been left, the address is fetched as a page of its own.
 */
let landed = false;
const asked = () => location.pathname + location.search;
function useLeftBehind() {
  const [old] = useState(() => typeof window !== 'undefined' && landed);
  useEffect(() => {
    const entry = performance.getEntriesByType('navigation')[0];
    const own = entry ? new URL(entry.name) : null;
    if (own && own.pathname + own.search === asked()) landed = true;
    else if (landed) location.reload();
  }, []);
  return old;
}

export function LostPage({
  alone,
  at,
  coach = false,
}: {
  alone?: boolean;
  /** Has a list of clients, but no frame that says so. */
  coach?: boolean;
  at?: { stopped: Gym; open: Gym } | null;
}) {
  return alone ? <Outside /> : <Inside at={at ?? null} coach={coach} />;
}

function Outside() {
  const { locale } = useShellCopy();
  return (
    <StateView
      kind="lost"
      alone
      said={{ act: stateWords[locale].home, other: null }}
      actHref="/"
    />
  );
}

function Inside({
  at,
  coach,
}: {
  at: { stopped: Gym; open: Gym } | null;
  coach: boolean;
}) {
  const { locale } = useShellCopy();
  const w = stateWords[locale];
  const router = useRouter();
  const list = useList(coach);
  const gym = useSearchParams()?.get('workspace') ?? null;
  const leftBehind = useLeftBehind();
  const [later, setLater] = useState(at);
  /* The frame may be older than the stop. Only one's own gym ever answers; anything else stays the same plain page. */
  const known = later?.stopped.id === gym;
  useEffect(() => {
    if (known) return;
    let here = true;
    void askHere(gym && UUID.test(gym) ? gym : null)
      .then((found) => {
        if (!here || !found) return;
        /* The frame itself knows what to say to somebody without a gym. */
        if (found === 'nowhere') router.refresh();
        else setLater(found);
      })
      .catch(() => undefined);
    return () => {
      here = false;
    };
  }, [gym, known, router]);
  if (leftBehind) return <main className="sy" />;
  if (known && later)
    return <OneStopped stopped={later.stopped} open={later.open} />;
  return list ? (
    <StateView
      kind="lost"
      plain
      client={list.client}
      said={{ act: list.label }}
      actHref={list.href}
      otherHref="/"
    />
  ) : (
    <StateView
      kind="lost"
      plain
      said={{ act: w.home, other: null }}
      actHref="/"
    />
  );
}

/* ---- one of two gyms is stopped */

/** One goes in through that door. How long until it stands open; nothing where movement is not wanted. */
function through(door: string) {
  const page = document.querySelector<HTMLElement>('[data-state-page]');
  const going = page && takeOpening('door', page, door);
  if (!going) return 0;
  open(going, true);
  return UP;
}

function OneStopped({ stopped, open: next }: { stopped: Gym; open: Gym }) {
  const { locale } = useShellCopy();
  return (
    <StateView
      key={stopped.id}
      kind="other"
      stopped={stopped.name || undefined}
      name={next.name || undefined}
      said={next.name ? undefined : { act: stateWords[locale].home }}
      ask={async () => {
        const now = await askGyms();
        return now && now.open.includes(stopped.id);
      }}
      /* A page that was not found is only looked for again when it is fetched anew. */
      onBack={() => {
        /* The shutter that was down goes up: that is the answer, so it is seen before the page is fetched. */
        setTimeout(() => location.reload(), through('[data-shut]'));
      }}
      /* Here the way was open all along, and nobody waits for a drawing. */
      plain
      actHref={`/?workspace=${encodeURIComponent(next.id)}`}
      onAct={() => void through('[data-door]')}
    />
  );
}

/* ---- no gym opens for this account */

export function NoGym({
  kind,
  who,
  contact,
}: {
  kind: 'suspended' | 'none';
  who?: string;
  contact: { whatsapp: string } | null;
}) {
  const router = useRouter();
  const { locale } = useShellCopy();
  const out = useSignOut();
  return (
    <>
      <StateView
        key={kind}
        kind={kind}
        alone
        who={who}
        contact={contact}
        ask={async () => {
          const now = await askGyms();
          if (!now) return null;
          if (now.open.length) return true;
          /* Stopped became unconnected, or the other way round: the other page says so. */
          if (now.stopped.length > 0 !== (kind === 'suspended'))
            router.refresh();
          return false;
        }}
        renew={() => router.refresh()}
        onOther={out.leave}
        leaving={out.pending}
        note={out.failed ? stateWords[locale].notOut : undefined}
      />
      {out.question}
    </>
  );
}

/* ---- it did not load */

/** Next builds this page anew after every try. What the last one left behind waits here for it. */
let last: (Tried & { path: string; at: number }) | null = null;

export function FailedPage({
  retry,
  alone,
  title,
}: {
  retry: () => void;
  alone?: boolean;
  title?: string;
}) {
  const path = usePathname() ?? '/';
  const [tried] = useState(() =>
    last && last.path === path && Date.now() - last.at < 60_000
      ? { times: last.times, had: last.had }
      : undefined,
  );
  useEffect(() => {
    last = null;
  }, []);
  const home = path === '/';
  return (
    <StateView
      kind="failed"
      alone={alone}
      said={{ title, ...(home ? { other: null } : {}) }}
      otherHref="/"
      tried={tried}
      /* Without a way to LIFTER, asking for the page would end in the browser's own error page. */
      ask={reach}
      /* Reads the page again. Whatever was being sent before is never sent a second time. */
      renew={(now) => {
        last = { ...now, path, at: Date.now() };
        retry();
      }}
    />
  );
}

/**
 * In place of a page while LIFTER can't say who is asking. The address is the page's own, so asking again means asking
 * for that address, and a reload brings it.
 */
export function NobodyAnswers() {
  const path = usePathname() ?? '/';
  return (
    <StateView
      kind="failed"
      alone
      said={path === '/' ? { other: null } : undefined}
      otherHref="/"
      ask={async () => {
        const answer = await fetch(location.href, {
          method: 'HEAD',
          cache: 'no-store',
          redirect: 'manual',
        });
        return answer.status !== 503;
      }}
      renew={() => location.reload()}
    />
  );
}

/* ---- pressed without a net */

/**
 * Marks the place where the page stands, so that the page steps out of sight before anything is painted. One function for
 * good: a new one on every render would take the mark away and put it back. The mark goes only after the view has left,
 * or the page would push the view aside while its way out is still being measured.
 */
function alongside(view: HTMLElement | null) {
  const place = view?.parentElement;
  if (!place) return;
  place.setAttribute('data-nonet', '');
  return () =>
    queueMicrotask(() => {
      if (!place.querySelector(':scope > .sy-nonet'))
        place.removeAttribute('data-nonet');
    });
}

/**
 * A link pressed while there is no net would end in the browser's own error page and take what was typed along. The page
 * stays as it is, out of sight, and the press is repeated once there is a way again. Links only: nothing is ever sent.
 */
export function NoNet({ children }: { children: ReactNode }) {
  const [link, setLink] = useState<HTMLAnchorElement | null>(null);
  /* Pressed inside a window over the page: only something in the browser's own top layer is seen and heard above it. */
  const [over, setOver] = useState(false);
  const router = useRouter();
  const scroll = useRef(0);
  useEffect(() => {
    const press = (e: MouseEvent) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const to = (e.target as Element | null)?.closest?.<HTMLAnchorElement>(
        'a[href]',
      );
      if (!to || navigator.onLine) return;
      if ((to.target && to.target !== '_self') || to.hasAttribute('download'))
        return;
      const url = new URL(to.href, location.href);
      if (url.origin !== location.origin) return;
      const same =
        url.pathname === location.pathname && url.search === location.search;
      if (same && url.hash) return;
      e.preventDefault();
      e.stopPropagation();
      scroll.current = window.scrollY;
      setOver(!!document.querySelector('dialog:modal, [aria-modal="true"]'));
      setLink(same ? null : to);
    };
    window.addEventListener('click', press, true);
    return () => window.removeEventListener('click', press, true);
  }, []);
  const back = () => {
    setLink(null);
    requestAnimationFrame(() => window.scrollTo(0, scroll.current));
  };
  const view = link ? (
    <StateView
      kind="failed"
      ask={reach}
      onStay={back}
      onBack={() => {
        const { href, isConnected } = link;
        back();
        /* The same press once more, so that a question about unsaved work is asked as always. */
        setTimeout(() => {
          if (isConnected) link.click();
          else router.push(href.slice(location.origin.length));
        });
      }}
    />
  ) : null;
  return (
    <>
      {children}
      {!view ? null : over ? (
        <dialog
          className="sy-nonet-over"
          ref={(box) => {
            if (box && !box.open) box.showModal();
          }}
          onCancel={(e) => {
            e.preventDefault();
            back();
          }}
        >
          {view}
        </dialog>
      ) : (
        <div className="sy-nonet" ref={alongside}>
          {view}
        </div>
      )}
    </>
  );
}
