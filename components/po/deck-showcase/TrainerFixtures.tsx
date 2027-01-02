'use client';

/** The Deck of a coach on invented data (T02-C-frame). Development only; nothing here reaches a server. */
import { useMemo, type ReactNode } from 'react';
import { getMessages } from '../../../lib/i18n';
import { showcaseClients } from '../../../lib/trainer-portal/fixtures';
import { useShellCopy } from '../../shell/wo/hooks';
import { TpPreviewContext, TpPreviewDataContext } from '../../tp/shell/preview';
import { finishOf } from '../deck/core';
import { OwnerDeck } from '../deck/OwnerDeck';
import { parsePrefs, type DeckBoot, type DeckPort } from '../deck/port';
import { tpPlan, type TpStage } from '../deck/tpPlan';
import { toUpdate } from '../deck/tpItems';
import { trainerNews } from '../deck/trainerNews';
import {
  tpGyms,
  tpNotices,
  tpOpenWork,
  tpUnread,
  type TpCase,
} from './tpCases';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/* Cases whose own count carries no work: the numbers come from a summary (handed over, or R1 asked by the frame). */
const R1: ReadonlySet<TpCase> = new Set([
  'summary',
  'solo',
  'partial',
  'five',
  'pair',
]);
const PEOPLE = [
  'عبدالرحمن محمد عبدالفتاح الشرقاوي',
  'Mariam Adel',
  'Omar Khaled',
  'Farida Lotfy',
  'زياد منصور',
];

/** `as`: other ids and names for the gyms, for sample pages whose data is keyed by their own (/showcase/trainer). */
type Named = readonly { id: string; label: string }[];

function fixtures(kind: TpCase, locale: 'ar' | 'en', as?: Named) {
  const all = tpGyms(kind).map((w, i) => ({
    ...w,
    ...(as?.[i] ? { id: as[i].id, label: as[i].label } : {}),
    finish: w.finish ?? finishOf(w.id),
    clients: kind === 'quiet' ? 0 : w.clients,
  }));
  const failed = kind === 'failed' || kind === 'trap';
  const m = getMessages(locale) as unknown as Record<string, string>;
  const read = new Set<string>();
  const notices = (ws: string) =>
    tpNotices(kind, ws).map((n) =>
      read.has(n.noticeId) ? { ...n, readAt: new Date().toISOString() } : n,
    );
  const news = trainerNews({
    count: async (ws) => {
      await wait(kind === 'slow' ? 1500 : 80);
      if (failed) return null;
      const list = notices(ws);
      return {
        unread: Math.max(0, tpUnread(kind, list) - read.size),
        kinds: R1.has(kind) ? {} : tpOpenWork(kind, ws),
      };
    },
    /* As T02-B's /api/coach-summary would answer (R1), for all live gyms at once. */
    ...(R1.has(kind) && kind !== 'summary'
      ? {
          summary: async () => {
            await wait(140);
            const live = all.filter((w) => !w.status);
            return {
              status: 'ok',
              as_of: new Date().toISOString(),
              at_least: kind === 'partial',
              gyms: live.map((w, i) => {
                const work = tpOpenWork(kind, w.id);
                const broken = kind === 'partial' && i === 0;
                return {
                  ws: w.id,
                  /* Read ones already carry readAt here. */
                  unread: tpUnread(kind, notices(w.id)),
                  open: broken
                    ? null
                    : work.review + work.replacement + work.plan,
                  late: 0,
                  checkin: broken ? null : work.review,
                  plan: work.plan,
                  food: work.replacement,
                  sources: {
                    checkin: broken ? 'failed' : 'ok',
                    plan: 'ok',
                    food: 'ok',
                  },
                };
              }),
            };
          },
        }
      : {}),
    list: async (ws) => {
      await wait(kind === 'slow' ? 2500 : 220);
      if (failed) return null;
      return notices(ws).map((n) => toUpdate(n, m, locale));
    },
    markRead: async (key) => {
      await wait(120);
      read.add(key);
      return true;
    },
  });
  const boot: DeckBoot = {
    userId: `tp-${kind}`,
    profile: {
      name: locale === 'ar' ? 'نادين فاروق' : 'Nadine Farouk',
      email: 'coach@example.test',
    },
    workspaces: all,
    total: all.length,
    home: all.find((w) => !w.status)?.id ?? all[0]!.id,
    prefs: parsePrefs(undefined),
    facts: Promise.resolve({ decisions: null, clients: null }),
  };
  const port: DeckPort = {
    useNews: news,
    decisions: async () => null,
    markRead: async () => false,
    findWorkspaces: async (term) =>
      all.filter((w) => w.label.toLowerCase().includes(term.toLowerCase())),
    resolveWorkspace: async (id) => {
      await wait(60);
      return all.find((w) => w.id === id) ?? 'missing';
    },
    findClients: async (_, term) => {
      await wait(200);
      return PEOPLE.filter((n) =>
        n.toLowerCase().includes(term.toLowerCase()),
      ).map((name, i) => ({
        clientId: `00000000-0000-4000-8000-00000000000${i + 1}`,
        name,
      }));
    },
    signOut: async () => {
      await wait(400);
      return false;
    },
  };
  return { boot, port };
}

export function TrainerFixtures({
  kind,
  stage,
  base,
  as,
  children,
}: {
  kind: TpCase;
  stage: TpStage;
  base: string;
  as?: Named;
  children: ReactNode;
}) {
  const { locale } = useShellCopy();
  const lang = locale === 'ar' ? 'ar' : 'en';
  /* One port and one plan for the Deck's life, as in the portal. */
  const { boot, port } = useMemo(
    () => fixtures(kind, lang, as),
    [kind, lang, as],
  );
  const plan = useMemo(() => tpPlan(stage), [stage]);
  const data = useMemo(
    () => ({ notices: [], clients: showcaseClients(lang) }),
    [lang],
  );
  return (
    <TpPreviewContext.Provider value>
      <TpPreviewDataContext.Provider value={data}>
        <OwnerDeck
          boot={boot}
          port={port}
          base={base}
          plan={plan}
          portal="trainer"
        >
          {children}
        </OwnerDeck>
      </TpPreviewDataContext.Provider>
    </TpPreviewContext.Provider>
  );
}
