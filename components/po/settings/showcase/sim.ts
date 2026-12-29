'use client';

/**
 * SAMPLE ONLY. A made-up server in this browser: one published look per workspace, every part with its own version, and
 * drafts that belong to one person. Two tabs share it, so a stale tab here is a real stale tab. Nothing is sent.
 */
import { useSyncExternalStore } from 'react';
import type { DeckCase } from '../../deck-showcase/cases';
import { workspacesFor } from '../../deck-showcase/samples';
import { modelOf } from '../../documents/Stage';
import { LOGOS } from '../../documents/stage-logos';
import type { Other, PartChange, StudioLookPort } from '../../studio/look-port';
import type { OwnLookPort, OwnReading } from '../../../settings/OwnLook';
import type { Look } from '../../../../lib/platform-owner/workspace-studio-model';
import { fold } from '../../deck/core';
import { isOwnScene, type SCENES, type OwnScene, type Scene } from './scenes';
import { PAGE_SIZE, type LookRow, type SettingsPort } from '../port';

export const DECK: Record<(typeof SCENES)[number], DeckCase> = {
  live: 'demo',
  one: 'one',
  none: 'zero',
  many: 'fifty',
  worst: 'worst',
  slow: 'demo',
  listfails: 'demo',
  publishfails: 'demo',
};

type Cell = { v: string | null; by: 'po' | 'wo' | null; at: number; n: number };
/** What the workspace's owner kept: part, value, and the version it was changed over. */
type Ws = { cells: Record<string, Cell>; draft: Record<string, KeptCell> };
type KeptCell = { to: string | null; seen: number };
type DB = Record<string, Ws>;

const OWNERS: Record<string, string> = {
  'ws-nile': 'Omar Hossam',
  'ws-zamalek': 'Salma Refaat',
  'ws-alex': 'Karim Nabil',
  'ws-riyadh': 'Faisal Al-Otaibi',
  'ws-giza': 'Hana Samir',
};
const REST = Object.values(OWNERS);
const hash = (s: string) =>
  [...s].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7);
export const ownerOf = (id: string) => OWNERS[id] ?? REST[hash(id) % 5]!;
/** 520, as one company could have: many share a first word, some are Arabic only. */
const KINDS =
  'Strength Club|Fitness|Barbell|Athletics|Performance Lab|Gym|Coaching|CrossTraining|Movement Studio|جيم';
const TOWNS =
  'Maadi|Heliopolis|Zayed|Mansoura|Tanta|Aswan|Luxor|Jeddah|Dammam|Khobar|Doha|Dubai|Sharjah|Amman|Beirut|Muscat|Manama|Kuwait|Dokki|Mohandessin|Rehab|Shorouk|Hurghada|Ismailia|Suez|Port Said|Fayoum|Minya|Asyut|Sohag|Qena|Damietta|Zagazig|Benha|Shubra|Nasr City|Garden City|Agouza|Haram|Faisal|Marina|Gouna|Sahel|Obour|Badr|Helwan|Imbaba';
const MANY = (() => {
  const known = workspacesFor('50');
  const made = TOWNS.split('|').flatMap((t, i) =>
    KINDS.split('|').map((k, j) => ({
      ...known[0]!,
      id: `ws-m-${i}-${j}`,
      label: k === 'جيم' ? `جيم ${t}` : `${t} ${k}`,
    })),
  );
  return [...known, ...made].slice(0, 520);
})();
/** The gyms of one owner. */
export const GYMS = [
  { id: 'gym-helio', label: 'Nile Strength Club Heliopolis' },
  { id: 'gym-nile', label: 'Nile Strength Club' },
];
const LONG = [
  { id: 'gym-helio', label: 'Alexandria Performance & Rehabilitation Center' },
  { id: 'gym-nile', label: 'أكاديمية الزمالك للأداء الرياضي واللياقة البدنية' },
];
export const placesOf = (scene: Scene): { id: string; label: string }[] => {
  if (isOwnScene(scene))
    return scene === 'long'
      ? LONG
      : scene === 'single'
        ? GYMS.slice(0, 1)
        : GYMS;
  if (scene === 'many') return MANY;
  const all = workspacesFor(scene === 'worst' ? 'worst' : null);
  return scene === 'none' ? [] : scene === 'one' ? all.slice(0, 1) : all;
};
export const labelOf = (scene: Scene, id: string) =>
  placesOf(scene).find((w) => w.id === id)?.label ?? 'Nile Strength Club';

const H = 3_600_000;
type Seed = [part: string, v: string, by: 'po' | 'wo', hoursAgo: number];
const SEEDS: Record<string, Seed[]> = {
  'ws-nile': [
    ['colour', '#0F766E', 'wo', 74],
    ['img:logo', LOGOS.round, 'wo', 74],
    ['nameEn', 'Nile Strength Club', 'wo', 74],
    ['nameAr', 'نادي النيل للقوة', 'wo', 74],
    ['tone', 'cool', 'po', 190],
  ],
  'ws-zamalek': [
    ['colour', '#C2316F', 'po', 26],
    ['corners', 'rounded', 'po', 26],
  ],
  'ws-riyadh': [['colour', '#C2410C', 'wo', 2]],
  'ws-giza': [
    ['colour', '#3A3A3C', 'po', 500],
    ['corners', 'compact', 'po', 500],
  ],
};
const COLOURS = ['#533AFD', '#8E3FB0', '#2E7D4F', '#8A6A00', '#C8263A'];
const HUE: Partial<Record<Scene, string>> = {
  red: '#D70015',
  pale: '#FFE08A',
  black: '#14110F',
  green: '#1F7A4D',
  blue: '#0071E3',
};
function ownSeed(scene: OwnScene): DB {
  const now = Date.now();
  const [a, b] = placesOf(scene);
  const cells = (own: Seed[]) =>
    Object.fromEntries(
      own.map(([p, v, by, h]) => [p, { v, by, at: now - h * H, n: 1 }]),
    );
  const mine: Seed[] =
    scene === 'plain'
      ? []
      : [
          ['colour', HUE[scene] ?? '#E4572E', 'wo', 74],
          ['img:logo', LOGOS.round, 'wo', 74],
          ['nameEn', a!.label, 'wo', 74],
          [
            'nameAr',
            scene === 'long' ? '' : 'نادي النيل للقوة هليوبوليس',
            'wo',
            74,
          ],
          ['tone', 'warm', 'po', 190],
        ];
  const db: DB = { [a!.id]: { cells: cells(mine), draft: {} } };
  if (b)
    db[b.id] = {
      cells: cells([
        ['colour', '#0071E3', 'wo', 300],
        ['nameEn', b.label, 'wo', 300],
      ]),
      draft: {},
    };
  if (scene === 'draft' || scene === 'behind')
    db[a!.id]!.draft = {
      colour: { to: '#0F766E', seen: 1 },
      nameEn: { to: 'Nile Heliopolis', seen: 1 },
    };
  if (scene === 'behind')
    db[a!.id]!.cells.colour = { v: '#533AFD', by: 'po', at: now - 2 * H, n: 2 };
  return db;
}
function seed(scene: Scene): DB {
  if (isOwnScene(scene)) return ownSeed(scene);
  const now = Date.now();
  return Object.fromEntries(
    placesOf(scene).map(({ id }) => {
      const own: Seed[] =
        SEEDS[id] ??
        (id === 'ws-alex'
          ? []
          : [['colour', COLOURS[hash(id) % 5]!, 'wo', 40 + (hash(id) % 900)]]);
      return [
        id,
        {
          cells: Object.fromEntries(
            own.map(([p, v, by, h]) => [p, { v, by, at: now - h * H, n: 1 }]),
          ),
          draft: {},
        },
      ];
    }),
  );
}

const keyOf = (scene: Scene) => `lifter-d07-${scene}`;
const memory = new Map<string, { raw: string; db: DB }>();
const subs = new Set<() => void>();
function load(scene: Scene): DB {
  const key = keyOf(scene);
  const raw = localStorage.getItem(key);
  const known = memory.get(key);
  if (raw && known?.raw === raw) return known.db;
  let db: DB | null = null;
  try {
    db = raw ? (JSON.parse(raw) as DB) : null;
  } catch {
    // Starts over.
  }
  if (!db) {
    db = seed(scene);
    save(scene, db, false);
  } else memory.set(key, { raw: raw!, db });
  return db;
}
function save(scene: Scene, db: DB, tell = true) {
  const raw = JSON.stringify(db);
  localStorage.setItem(keyOf(scene), raw);
  memory.set(keyOf(scene), { raw, db });
  if (tell) subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  window.addEventListener('storage', f);
  return () => {
    subs.delete(f);
    window.removeEventListener('storage', f);
  };
};
/** What is published right now, for the prototype's own controls. The product page never watches it. */
export const useDb = (scene: Scene): DB | null =>
  useSyncExternalStore(
    subscribe,
    () => load(scene),
    () => null,
  );
export function reset(scene: Scene) {
  save(scene, seed(scene));
}

const PLAIN: Record<string, string> = {
  corners: 'standard',
  tone: 'neutral',
  signin: 'smoke',
};
export function lookOf(ws: Ws | undefined, me: 'po' | 'wo', owner: string) {
  const c = ws?.cells ?? {};
  const v = (p: string) => c[p]?.v ?? PLAIN[p] ?? null;
  const by: Record<string, { name: string; at: string }> = {};
  for (const [p, x] of Object.entries(c))
    if (x.by && x.by !== me)
      by[p] = {
        name: x.by === 'wo' ? owner : 'LIFTER',
        at: new Date(x.at).toISOString(),
      };
  return {
    colour: v('colour'),
    corners: v('corners') as Look['corners'],
    tone: v('tone') as Look['tone'],
    signin: v('signin') as Look['signin'],
    names: { ar: v('nameAr') ?? '', en: v('nameEn') ?? '' },
    alt: { ar: v('altAr') ?? '', en: v('altEn') ?? '' },
    images: Object.fromEntries(
      Object.entries(c)
        .filter(([p, x]) => p.startsWith('img:') && x.v)
        .map(([p, x]) => [p.slice(4), x.v!]),
    ),
    by,
    rev: Object.fromEntries(Object.entries(c).map(([p, x]) => [p, x.n])),
  } satisfies Look;
}

/** The rule the real server will follow: compare every part's own version, then write all of them or none. */
export function publish(
  scene: Scene,
  id: string,
  who: 'po' | 'wo',
  changes: PartChange[],
  seenAll?: Readonly<Record<string, number>>,
) {
  const db = load(scene);
  const ws = db[id]!;
  const other = (part: string, c: Cell): Other => ({
    part,
    name: c.by === 'wo' ? ownerOf(id) : 'LIFTER',
    at: new Date(c.at).toISOString(),
  });
  const clash = changes.filter(({ part, seen, to }) => {
    const c = ws.cells[part];
    return c && c.n > seen && c.by !== who && c.v !== to;
  });
  if (clash.length)
    return {
      status: 'clash' as const,
      parts: clash.map(({ part }) => other(part, ws.cells[part]!)),
    };
  const cells = { ...ws.cells };
  const at = Date.now();
  for (const { part, to } of changes)
    cells[part] = { v: to, by: who, at, n: (cells[part]?.n ?? 0) + 1 };
  save(scene, {
    ...db,
    [id]: { ...ws, cells, draft: who === 'wo' ? {} : ws.draft },
  });
  const kept = seenAll
    ? Object.entries(ws.cells)
        .filter(
          ([p, c]) =>
            c.n > (seenAll[p] ?? 0) &&
            c.by !== who &&
            !changes.some((x) => x.part === p),
        )
        .map(([p, c]) => other(p, c))
    : [];
  return { status: 'ok' as const, kept };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const asText = (f: File) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = no;
    r.readAsDataURL(f);
  });

export function lookPort(scene: Scene, id: string): StudioLookPort {
  let failed = 0;
  return {
    read: async () => {
      await wait(scene === 'slow' ? 2200 : 90);
      const model = modelOf('live', id);
      const look = lookOf(load(scene)[id], 'po', ownerOf(id));
      return { ...model, name: labelOf(scene, id), look };
    },
    peek: async () => lookOf(load(scene)[id], 'po', ownerOf(id)),
    upload: async (_, file) => {
      await wait(400);
      return asText(file);
    },
    publish: async (changes, seen) => {
      await wait(scene === 'slow' ? 3000 : 650);
      if (scene === 'publishfails' && !failed++) return { status: 'failed' };
      return publish(scene, id, 'po', changes, seen);
    },
  };
}

/** Of parts published together, the one people notice first is the one that is named. */
const WEIGHT = [
  'colour',
  'img',
  'nameEn',
  'nameAr',
  'corners',
  'tone',
  'signin',
];
const weight = (p: string) => WEIGHT.indexOf(p.split(':')[0]!) + 1 || 99;

export function settingsPort(scene: Scene): SettingsPort {
  let failed = 0;
  return {
    looks: async ({ q, page, first }) => {
      await wait(scene === 'slow' ? 2600 : 60);
      if (scene === 'listfails' && failed++ < 2) return null;
      const db = load(scene);
      const words = fold(q).split(/\s+/).filter(Boolean);
      const newest = (id: string) =>
        Object.entries(db[id]?.cells ?? {}).sort(
          ([p, a], [r, b]) => b.at - a.at || weight(p) - weight(r),
        )[0];
      const places = placesOf(scene);
      const hits = places
        .filter(({ label }) => words.every((x) => fold(label).includes(x)))
        .map(({ id, label }) => ({ id, label, top: newest(id) }))
        .sort(
          (a, b) =>
            Number(b.id === first) - Number(a.id === first) ||
            (b.top?.[1].at ?? 0) - (a.top?.[1].at ?? 0),
        );
      return {
        all: places.length,
        total: hits.length,
        rows: hits
          .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
          .map(({ id, label, top }): LookRow => {
            const look = lookOf(db[id], 'po', ownerOf(id));
            return {
              id,
              label,
              mark: {
                colour: look.colour,
                corners: look.corners,
                logo: (look.images as Record<string, string>).logo ?? null,
              },
              last: top
                ? {
                    part: top[0],
                    name: top[1].by === 'wo' ? ownerOf(id) : null,
                    at: new Date(top[1].at).toISOString(),
                  }
                : null,
            };
          }),
      };
    },
    look: async (id) => {
      await wait(scene === 'slow' ? 1800 : 80);
      return lookOf(load(scene)[id], 'po', ownerOf(id));
    },
    changePassword: async (form) => {
      await wait(700);
      const [now, next, again] = ['current', 'password', 'confirm'].map((k) =>
        String(form.get(k) ?? ''),
      ) as [string, string, string];
      if (!now || now === 'wrong') return { status: 'wrong_password' };
      if (next !== again) return { status: 'mismatch' };
      if (next.length < 8 || !/\d/.test(next) || !/[^\w\s]/.test(next))
        return { status: 'weak_password' };
      if (next === now) return { status: 'same_password' };
      return { status: 'ok' };
    },
  };
}

/** The owner's side of the same made-up server. */
export function ownPort(scene: OwnScene, id: string): OwnLookPort {
  let failed = 0;
  const reading = (): OwnReading => {
    const ws = load(scene)[id];
    return {
      now: Date.now(),
      look: lookOf(ws, 'wo', ownerOf(id)),
      kept: ws?.draft ?? {},
    };
  };
  const pictures = new Map<string, string>();
  return {
    read: async () => {
      await wait(scene === 'slowlook' ? 2600 : 120);
      return scene === 'nolook' && failed++ < 2 ? null : reading();
    },
    upload: async (slot, file) => {
      await wait(700);
      if (scene === 'noupload') return null;
      pictures.set(slot, await asText(file));
      return pictures.get(slot)!;
    },
    keep: async (changes) => {
      await wait(260);
      if (scene === 'nokeep') return false;
      const db = load(scene);
      save(scene, {
        ...db,
        [id]: {
          ...db[id]!,
          draft: Object.fromEntries(
            changes.map(({ part, to, seen }) => [part, { to, seen }]),
          ),
        },
      });
      return true;
    },
    publish: async (changes, seen) => {
      await wait(650);
      if (scene === 'nopublish' && !failed++) return { status: 'failed' };
      return publish(scene, id, 'wo', changes, seen);
    },
  };
}
