'use client';

/** The Workspace Studio with its plan books on made-up data. Choices are kept for this browser tab only; nothing is sent. */
import { useMemo, useState } from 'react';
import type { DocumentConfig } from '../../../lib/documents/types';
import {
  DEFAULT_DOCUMENT_CONFIG,
  onCurrentEdition,
} from '../../../lib/documents/validation';
import { defaultFeatureState } from '../../../lib/platform-owner/features';
import {
  noCounts,
  PLAIN_LOOK,
  type StudioModel,
} from '../../../lib/platform-owner/workspace-studio-model';
import { workspacesFor } from '../deck-showcase/samples';
import { LiveStudio } from '../studio/LiveStudio';
import type { BooksPort, BooksReading, OwnDesign } from './port';
import type { BookScene } from './scenes';
import { LOGOS } from './stage-logos';
import { stageDesign } from './stage-own';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LIVE: DocumentConfig = onCurrentEdition({
  ...DEFAULT_DOCUMENT_CONFIG,
  nutrition: {
    templateId: 'spectrum',
    colorMode: 'workspace',
    accentColor: null,
  },
  workout: { templateId: 'pulse', colorMode: 'workspace', accentColor: null },
});
const AHEAD: DocumentConfig = {
  ...LIVE,
  nutrition: {
    ...LIVE.nutrition,
    templateId: 'elite',
    colorMode: 'custom',
    accentColor: '#8E3FB0',
  },
  showCover: false,
};
/** What a workspace published before the new books. */
const EARLIER: DocumentConfig = {
  ...DEFAULT_DOCUMENT_CONFIG,
  schemaVersion: 1,
  nutrition: { templateId: 'pulse', colorMode: 'workspace', accentColor: null },
  workout: { templateId: 'elite', colorMode: 'template', accentColor: null },
};
const OWN_ID = '00000000-0000-4000-8000-0000000000aa';
const OWN: DocumentConfig = {
  ...LIVE,
  nutrition: {
    edition: 2,
    templateId: 'own',
    colorMode: 'workspace',
    accentColor: null,
    artwork: OWN_ID,
  },
};
const OTHERS: DocumentConfig = {
  ...LIVE,
  nutrition: { ...LIVE.nutrition, templateId: 'elite' },
  workout: { ...LIVE.workout, templateId: 'elite', colorMode: 'template' },
};

function first(scene: BookScene): BooksReading {
  if (scene === 'new' || scene === 'empty')
    return { revision: 0, draft: null, live: null };
  if (scene === 'earlier')
    return { revision: 4, draft: EARLIER, live: EARLIER };
  if (scene === 'own') return { revision: 9, draft: OWN, live: LIVE };
  if (scene === 'draft') return { revision: 7, draft: AHEAD, live: LIVE };
  return { revision: 5, draft: LIVE, live: LIVE };
}
/** What was uploaded here lives as long as the page does. */
const added = new Map<string, OwnDesign[]>();
/** Kept in the tab, so leaving and coming back finds the draft again. */
export function stagePort(scene: BookScene, ws: string): BooksPort {
  const key = `lifter-books-${scene}-${ws}`;
  const read = (): BooksReading => {
    try {
      const kept = sessionStorage.getItem(key);
      if (kept) {
        const r = JSON.parse(kept) as BooksReading;
        const known = [OWN_ID, ...(added.get(key) ?? []).map((d) => d.id)];
        const lost = [r.draft, r.live].some((c) =>
          (['nutrition', 'workout'] as const).some(
            (k) => c?.[k].artwork && !known.includes(c[k].artwork),
          ),
        );
        if (!lost) return r;
      }
    } catch {
      // A tab without storage starts over.
    }
    return first(scene);
  };
  const write = (r: BooksReading) => {
    try {
      sessionStorage.setItem(key, JSON.stringify(r));
    } catch {
      // The same.
    }
  };
  let reads = 0;
  let saves = 0;
  let publishes = 0;
  let uploads = 0;
  return {
    read: async () => {
      await wait(scene === 'slow' ? 2500 : 120);
      return scene === 'readfail' && !reads++ ? null : read();
    },
    save: async (expected, config) => {
      await wait(scene === 'slow' ? 2500 : 220);
      const now = read();
      saves++;
      if (scene === 'savefail' && saves < 3)
        return { ok: false, code: 'failed' };
      if (scene === 'conflict' && saves === 2) {
        write({ ...now, revision: now.revision + 1, draft: OTHERS });
        return { ok: false, code: 'stale' };
      }
      if (now.revision !== expected) return { ok: false, code: 'stale' };
      write({ ...now, revision: expected + 1, draft: config });
      return { ok: true, revision: expected + 1 };
    },
    publish: async (expected) => {
      await wait(scene === 'slow' ? 3000 : 700);
      const now = read();
      if (scene === 'publishfail' && !publishes++)
        return { ok: false, code: 'failed' };
      if (now.revision !== expected || !now.draft)
        return { ok: false, code: 'stale' };
      write({ ...now, live: now.draft });
      return { ok: true, revision: expected };
    },
    designs: async () => {
      if (scene !== 'own') return added.get(key) ?? [];
      const mine = added.get(key) ?? [await stageDesign()];
      added.set(key, mine);
      return mine;
    },
    addDesign: async (file, pages, step) => {
      for (let i = 0; i <= pages.length; i++) {
        await wait(scene === 'slow' ? 900 : 140);
        step(i + 1);
      }
      if (scene === 'savefail' && !uploads++)
        return { ok: false, problem: null };
      const id = crypto.randomUUID();
      const design: OwnDesign = {
        id,
        fileName: file.name,
        addedAt: new Date().toISOString(),
        original: URL.createObjectURL(file),
        artwork: {
          id,
          pages: pages.map(({ picture, ...p }) => ({
            ...p,
            src: URL.createObjectURL(picture),
          })),
        },
      };
      added.set(key, [design, ...(added.get(key) ?? [])]);
      return { ok: true, id };
    },
    putAwayDesign: async (id) => {
      await wait(200);
      const { draft, live } = read();
      if (
        [draft, live].some(
          (c) => c?.nutrition.artwork === id || c?.workout.artwork === id,
        )
      )
        return 'in_use';
      added.set(
        key,
        (added.get(key) ?? []).filter((d) => d.id !== id),
      );
      return 'ok';
    },
  };
}

const COLOUR: Record<string, string> = {
  'ws-nile': '#0F766E',
  'ws-riyadh': '#C2410C',
  'ws-giza': '#533AFD',
};
export function modelOf(scene: BookScene, id: string): StudioModel {
  const now = Date.now();
  const at = new Date(now);
  const plain = scene === 'new' || scene === 'nologo' || scene === 'empty';
  const known = workspacesFor(null).find((w) => w.id === id);
  const counts =
    scene === 'empty'
      ? noCounts()
      : {
          ...noCounts(),
          pending: 3,
          awaiting: 2,
          active: 41,
          ending: 5,
          frozen: 1,
          expired: 9,
        };
  const name =
    scene === 'worst'
      ? 'أكاديمية الدكتور عبدالرحمن الشناوي للتدريب الشخصي والتغذية العلاجية بالإسكندرية'
      : (known?.label ?? 'Nile Fitness');
  return {
    now,
    today: at.toISOString().slice(0, 10),
    id,
    name,
    slug: 'nile',
    created: '2025-03-02T09:00:00Z',
    status: scene === 'archived' ? 'archived' : 'live',
    counts,
    loads: {},
    alone: noCounts(),
    ends: [],
    seats: {
      clients: { used: scene === 'empty' ? 0 : 47, limit: 60 },
      trainers: { used: 3, limit: 5 },
      sales: { used: 1, limit: 2 },
    },
    members: [
      {
        id: 'm1',
        name: 'Omar Hossam',
        role: 'workspace_owner',
        since: '2025-03-02T09:00:00Z',
      },
      {
        id: 'm2',
        name: 'Nour Adel',
        role: 'trainer',
        since: '2025-03-09T09:00:00Z',
      },
    ],
    months: Array.from({ length: 12 }, (_, i) => {
      const d = new Date(
        Date.UTC(at.getUTCFullYear(), at.getUTCMonth() - 11 + i, 1),
      );
      return {
        key: d.toISOString().slice(0, 7),
        joined: scene === 'empty' ? 0 : 2 + ((i * 5) % 7),
        egp: scene === 'empty' ? 0 : 12000 + ((i * 3700) % 9000),
      };
    }),
    same: null,
    changes: [],
    older: null,
    recorded: 0,
    features: defaultFeatureState(),
    look: {
      ...PLAIN_LOOK,
      colour: plain ? null : (COLOUR[id] ?? '#0F766E'),
      images: plain
        ? {}
        : {
            logo:
              scene === 'whitelogo'
                ? LOGOS.white
                : scene === 'worst'
                  ? LOGOS.wide
                  : LOGOS.round,
          },
    },
    seen: { theme: null, login: 'smoke', images: {} },
    setup: {
      ownerSince: null,
      coachSince: null,
      lookPublishedAt: null,
      linkCreatedAt: null,
      linkOpenedAt: null,
      registeredAt: null,
      startedAt: null,
    },
  };
}

export function BooksStage({ scene, ws }: { scene: BookScene; ws: string }) {
  const [reading] = useState(() => Promise.resolve(modelOf(scene, ws)));
  const port = useMemo(() => stagePort(scene, ws), [scene, ws]);
  return (
    <LiveStudio key={`${scene}-${ws}`} id={ws} first={reading} books={port} />
  );
}
