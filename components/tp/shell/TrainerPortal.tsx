'use client';

import { useMemo, type ReactNode } from 'react';
import {
  markTrainerNoticeReadAction,
  searchTrainerClientsAction,
} from '../../../app/(app)/trainer-actions';
import {
  findOwnWorkspacesAction,
  resolveOwnWorkspaceAction,
} from '../../../app/(app)/wo-deck-actions';
import { getMessages } from '../../../lib/i18n';
import { noticesIn } from '../../../lib/trainer-portal/notices';
import { leave } from '../../po/deck/leave';
import { OwnerDeck } from '../../po/deck/OwnerDeck';
import type { DeckBoot, DeckPort } from '../../po/deck/port';
import { toUpdate } from '../../po/deck/tpItems';
import { TP_STAGE } from '../../../lib/trainer-portal/stage';
import { tpPlan } from '../../po/deck/tpPlan';
import { trainerNews, type TpNewsSource } from '../../po/deck/trainerNews';
import { useShellCopy } from '../../shell/wo/hooks';
import '../tp-pages.css';

/**
 * Asked at the coach's own address, not through a server action: a page beside the frame does not come to life while a
 * server action of the frame is on its way. `signed_out`: the session ran out, and the answer would be the sign-in page.
 */
async function ask(ws: string, count: boolean) {
  const answer = await fetch(
    `/api/trainer-notices?workspace=${encodeURIComponent(ws)}${count ? '&count=1' : ''}`,
    {
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (answer.type === 'opaqueredirect') return 'signed_out' as const;
  return answer.ok ? ((await answer.json()) as unknown) : null;
}

/** T02-B's R1 for all the coach's gyms at once (COORDINATION 23), at the same kind of address and on the same terms. */
async function askSummary() {
  const answer = await fetch('/api/coach-summary', {
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
  });
  if (answer.type === 'opaqueredirect' || answer.status === 401)
    return 'signed_out' as const;
  return answer.ok ? ((await answer.json()) as unknown) : null;
}

/**
 * The coach's notices as the Deck reads them. Closed, the bell carries one number: unread notices of the open gym. The
 * coach's own open work, and every gym's unread notices, come from T02-B's one summary (COORDINATION 9, 14, 15, 23);
 * nothing here counts work from what is loaded.
 */
export function coachNews(locale: 'ar' | 'en'): TpNewsSource {
  const m = getMessages(locale) as unknown as Record<string, string>;
  return {
    count: async (ws) => {
      const got = await ask(ws, true);
      if (got === 'signed_out') return got;
      const { status, unread } = (got ?? {}) as Record<string, unknown>;
      return status === 'ok' && typeof unread === 'number' && unread >= 0
        ? { unread, kinds: {} }
        : null;
    },
    list: async (ws) => {
      const got = await ask(ws, false);
      if (got === 'signed_out') return got;
      const notices = noticesIn(got);
      return notices ? notices.map((n) => toUpdate(n, m, locale)) : null;
    },
    markRead: (key) => markTrainerNoticeReadAction(key),
    summary: askSummary,
  };
}

const port = (locale: 'ar' | 'en'): DeckPort => ({
  useNews: trainerNews(coachNews(locale)),
  findWorkspaces: findOwnWorkspacesAction,
  resolveWorkspace: resolveOwnWorkspaceAction,
  findClients: async (workspaceId, term) => {
    const found = await searchTrainerClientsAction(workspaceId, term);
    return found.status === 'ok'
      ? found.clients.map((c) => ({ clientId: c.id, name: c.name }))
      : null;
  },
  signOut: leave,
  /* Both belong to the notices that `useNews` reads. */
  decisions: async () => null,
  markRead: async () => false,
});

/** A coach's frame on the portal's own data: the owners' Deck with the coach's plan (T02-C-frame, accepted 2026-12-31). */
export function TrainerPortal({
  boot,
  children,
}: {
  boot: DeckBoot;
  children: ReactNode;
}) {
  const { locale } = useShellCopy();
  const lang = locale === 'ar' ? 'ar' : 'en';
  /* One port and one plan for the Deck's life; a new language reads the notices in its own words. */
  const live = useMemo(() => port(lang), [lang]);
  const plan = useMemo(() => tpPlan(TP_STAGE), []);
  return (
    <OwnerDeck boot={boot} port={live} plan={plan} portal="trainer">
      {children}
    </OwnerDeck>
  );
}
