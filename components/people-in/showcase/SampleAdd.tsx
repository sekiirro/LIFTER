'use client';

/** Adding people on invented answers. 0100 000 0001 is taken elsewhere, 0100 000 0002 is in this gym. `?try=` says what goes
    wrong: lost (saved, no answer), lost-out (not saved, no answer), gone (package), cut (sheet), none (nothing on sale), slow. */
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useDeckContext } from '../../po/deck/context';
import { firstFor, OFFERS } from '../../po/links/showcase/samples';
import { answerLinks } from '../../po/links/showcase/SampleLinks';
import { AddGate } from '../add/AddGate';
import type { Many } from '../add/SheetTab';
import { digits } from '../model';
import type { Country, Port } from '../store';
import { sheetText } from './rows';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export function SampleAdd({
  countries,
  children,
}: {
  countries: Country[];
  children: ReactNode;
}) {
  const deck = useDeckContext()!;
  const router = useRouter();
  const [scene] = useState(() =>
    typeof window === 'undefined'
      ? ''
      : (new URLSearchParams(location.search).get('try') ?? ''),
  );
  const [near, setNear] = useState(false);
  const [first] = useState(() => {
    if (typeof window !== 'undefined') {
      answerLinks('full');
      answerMaking();
    }
    return Promise.resolve(firstFor('full'));
  });
  const ws = deck.ws?.id;
  const { guard } = deck;
  const links = useCallback(async () => {
    const { LinksProvider } = await import('../../po/links/store');
    return function around(tab: ReactNode) {
      return (
        <LinksProvider ws="ws-nile" first={first}>
          {tab}
        </LinksProvider>
      );
    };
  }, [first]);
  const [port, many] = useMemo(() => {
    const go = (to: string) =>
      guard(() => router.push(`${to}?workspace=${ws ?? ''}`));
    return answers(scene, go, `/registration-approvals?workspace=${ws ?? ''}`);
  }, [scene, guard, router, ws]);
  const [offers, setOffers] = useState<typeof OFFERS | null>(null);
  return (
    <AddGate
      ws={ws ?? null}
      offers={offers}
      countries={countries}
      port={port}
      many={many}
      l={deck.locale}
      onOpen={() => {
        if (near) return;
        setNear(true);
        setTimeout(
          () => setOffers(scene === 'none' ? [] : OFFERS),
          scene === 'slow' ? 4000 : 320,
        );
      }}
      links={links}
      sample={() =>
        new File(
          [sheetText(scene === 'days' ? 'never' : 'told')],
          'clients-december.csv',
        )
      }
    >
      {children}
    </AddGate>
  );
}
function answers(
  scene: string,
  go: (to: string) => void,
  approvals: string,
): [Port, Many] {
  let tries = 0,
    asked = 0;
  const inside = new Map<string, string>();
  const count = (what: '__saves' | '__twice') => {
    const w = window as unknown as Record<string, number>;
    w[what] = (w[what] ?? 0) + 1;
  };
  return [
    {
      look: async (p) => {
        await wait(380);
        const n = digits(p.phone);
        return n.endsWith('1000000001')
          ? { phone: 'taken' }
          : n.endsWith('1000000002')
            ? { phone: 'here' }
            : p.email === 'taken@example.com'
              ? { email: 'taken' }
              : {};
      },
      save: async (key, { person }) => {
        await wait(900);
        tries++;
        if (scene === 'gone' && tries === 1) return { status: 'gone' };
        if (scene === 'taken' && tries === 1)
          return { status: 'taken', taken: { email: 'taken' } };
        if (scene === 'denied') return { status: 'denied' };
        /* Not saved, and nobody answers for a while. */
        if (scene === 'lost-out' && tries <= 3) return { status: 'lost' };
        if (!inside.has(key)) {
          inside.set(key, person.email);
          count('__saves');
        } else if (inside.get(key) !== person.email)
          return { status: 'earlier' };
        if (
          (scene === 'lost' && tries === 1) ||
          (scene === 'late' && tries <= 3)
        )
          return { status: 'lost' };
        return { status: 'ok', id: 'sample', username: person.username };
      },
      came: () => undefined,
      approval: () => approvals,
      links: () => go('/registration-links'),
      packages: () => go('/packages'),
      leave: () => go('/clients'),
    },
    {
      save: async (rows) => {
        await wait(170);
        const cut = scene === 'cut' && ++asked === 12;
        for (const { key, row } of cut ? rows.slice(0, 7) : rows) {
          if (inside.has(key)) continue;
          if ([...inside.values()].includes(row.person.email)) count('__twice');
          inside.set(key, row.person.email);
        }
        return cut
          ? null
          : rows.map(({ row }) => ({
              status: 'in' as const,
              id: `s${row.i}`,
              username: row.person.username,
              kept: true,
            }));
      },
      known: async (rows) => {
        await wait(300);
        return rows.map(() => ({}));
      },
      came: () => undefined,
      waiting: approvals,
    },
  ];
}

/** The making of a link, answered in the browser with the very package that was asked for. */
function answerMaking() {
  const real = window.fetch as typeof fetch & { making?: true };
  if (real.making) return;
  window.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      if (init?.method !== 'POST' || !headers.has('next-action'))
        return real(input, init);
      let asked: {
        versionId?: string;
        note?: string;
        installments?: {
          seq: number;
          amountMinor: string;
          dueOffsetDays: number;
        }[];
      } | null = null;
      try {
        asked = JSON.parse(String(init.body))[0];
      } catch {
        /* another kind of question */
      }
      await wait(650);
      const o = OFFERS.find((x) => x.versionId === asked?.versionId);
      const now = Date.now(),
        iso = (t: number) => new Date(t).toISOString();
      const said = o
        ? {
            status: 'ok',
            address: `https://app.example.com/register/${'kV7m2Qx9'.repeat(5)}abc`,
            link: {
              id: `new-${now}`,
              package_version_id: o.versionId,
              name_en: o.nameEn,
              name_ar: o.nameAr,
              market: o.market,
              tier_rank: o.tierRank,
              duration_days: o.durationDays,
              duration_months: o.durationMonths,
              price_minor: o.priceMinor,
              currency: o.currency,
              commission_rate_bp: 1000,
              created_at: iso(now),
              expires_at: iso(now + 864e5),
              valid_until: iso(now + 864e5),
              opened_at: null,
              consumed_at: null,
              status: 'valid',
              note: asked?.note || null,
              by: 'Mona Nabil',
              client: null,
              installments: (asked?.installments ?? []).map((x) => ({
                seq: x.seq,
                amount_minor: x.amountMinor,
                due_offset_days: x.dueOffsetDays,
              })),
            },
          }
        : 'ok';
      return new Response(
        `0:{"a":"$@1","f":"","b":"development"}\n1:${JSON.stringify(said)}\n`,
        {
          headers: { 'content-type': 'text/x-component' },
        },
      );
    },
    { making: true as const },
  );
}
