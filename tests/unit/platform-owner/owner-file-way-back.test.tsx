/* A coach's file knows Today, ticked clients and ways to reach somebody. An owner's page knows none of it, whatever the address says. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Suspense, isValidElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaceInList } from '../../../lib/client-directory/owner-list.server';
import type { Place } from '../../../components/po/clients/port';

vi.mock('server-only', () => ({}));
const read = vi.hoisted(() => ({ file: vi.fn(), place: vi.fn() }));
vi.mock('../../../lib/client-file/read.server', () => ({
  readClientFile: read.file,
  readClientAnswers: vi.fn(async () => ({})),
}));
vi.mock('../../../lib/client-directory/owner-list.server', () => ({
  readListPlace: read.place,
}));
vi.mock('../../../app/(app)/clients/[clientId]/ClientPlans', () => ({
  ClientPlans: () => null,
}));
vi.mock('../../../components/plans/nutrition/nx/Skeleton', () => ({
  LabSkeleton: () => null,
}));
vi.mock('../../../components/workout-lab/Skeleton', () => ({
  WorkoutLabSkeleton: () => null,
}));
vi.mock('../../../components/po/clients/GymClient', () => ({
  GymClient: () => null,
}));
vi.mock('../../../components/po/clients/LiveClient', () => ({
  LiveClient: () => null,
}));

import { FilePage } from '../../../components/po/clients/FilePage';
import { GymClient } from '../../../components/po/clients/GymClient';
import { LabHead } from '../../../components/po/clients/LabHead';
import { LiveClient } from '../../../components/po/clients/LiveClient';
import {
  fromName,
  placeWords,
  wayBack,
} from '../../../components/po/clients/Record';

const WS = '22222222-2222-4222-8222-222222222222',
  ID = '33333333-3333-4333-8333-333333333333';
const PLACE: PlaceInList = {
  total: 24,
  position: 4,
  me: { name: 'Mona', life: 'active' },
  prev: null,
  next: null,
  cursors: [],
};
/* What an owner's reader gives fits as it is. */
const fits: Place = PLACE;

type Props = Record<string, unknown> & { from?: 'priority' | null };
function find(node: ReactNode, kind: unknown): Props | null {
  if (Array.isArray(node))
    return node.reduce<Props | null>((got, x) => got ?? find(x, kind), null);
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  if (node.type === kind) return node.props as Props;
  return node.type === Suspense ? null : find(node.props.children, kind);
}
const open = async (role: string, query: Record<string, string>) =>
  FilePage({
    session: {} as never,
    actor: { userId: 'u', role } as never,
    ws: WS,
    id: ID,
    query,
    locale: 'en',
    label: '',
  });

beforeEach(() => {
  read.file.mockResolvedValue({ status: 'ok', client: { terms: [], now: 0 } });
  read.place.mockResolvedValue(PLACE);
});

describe.each([
  ['workspace_owner', GymClient],
  ['platform_owner', LiveClient],
])('the file of a %s', (role, File) => {
  it.each([undefined, 'today', 'chosen', 'contact', 'whatever'])(
    'opened with from=%s is the file opened from the list',
    async (from) => {
      const query = {
        list: `workspace=${WS}&picked=1`,
        ...(from ? { from } : {}),
      };
      const file = find(await open(role, query), File)!;
      expect(Object.keys(file).sort()).toEqual([
        'first',
        'from',
        'list',
        'place',
        'said',
      ]);
      expect(file.from).toBeNull();
      expect(file.place).toBe(PLACE);
      for (const tab of ['nutrition', 'workout']) {
        const head = find(await open(role, { ...query, tab }), LabHead)!;
        expect(head.from).toBeNull();
        expect(head.place).toBe(PLACE);
      }
    },
  );
  it('still knows Priorities', async () => {
    expect(find(await open(role, { from: 'priority' }), File)!.from).toBe(
      'priority',
    );
  });
});

describe('the way back', () => {
  const t = (en: string) => en,
    n = String;
  it('has the same address and words as before for an owner', () => {
    const list = `workspace=${WS}&q=mona&sort=name`;
    expect(wayBack(list, WS, ID, null)).toBe(`/clients?${list}&at=${ID}`);
    expect(wayBack('', WS, ID, null)).toBe(`/clients?workspace=${WS}&at=${ID}`);
    expect(wayBack(list, WS, ID, 'priority')).toBe(
      `/priority?workspace=${WS}&at=back`,
    );
    expect(fromName(null, t)).toBeNull();
    expect(fromName('priority', t)).toBe('Priorities');
    expect(placeWords(fits as Place & { position: number }, { t, n })).toBe(
      '4 of 24',
    );
  });
  it('is told about contact, news and ticked clients by no owner’s file', () => {
    const at = join(process.cwd(), 'components/po/clients');
    for (const name of readdirSync(at).filter((x) => /\.tsx?$/.test(x))) {
      const text = readFileSync(join(at, name), 'utf8');
      expect(text, name).not.toMatch(/\bnews=|chosen: true|from="today"/);
      if (name !== 'ClientFile.tsx') expect(text, name).not.toMatch(/contact=/);
    }
  });
});
