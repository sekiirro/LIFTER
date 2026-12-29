/** What the server page hands over, made from the sample. It follows ListPage and FilePage step by step. */
import {
  readListAddress,
  type ListAddress,
} from '../../../../lib/client-directory/list-address';
import { CLIENTS_PAGE_SIZE } from '../../../../lib/client-directory/table-columns';
import { toRequestFilters } from '../../../../lib/client-directory/table-filters';
import type { ListOptions, ListStart } from '../Directory';
import { goneFrom, pageFor } from '../back';
import { displayName } from '../../../../lib/client-directory/table-model';
import { keptOf } from './file';
import { COACHES, GYMS, PACKS, peopleOf, type GymKey } from './people';
import type { Reader, Scene } from './scenes';
import {
  answer,
  factsOf,
  findPerson,
  pageOf,
  placeOf,
  type Asked,
  type Settled,
} from './server';

type Query = Record<string, string | string[] | undefined>;
const gymsOf = (reader: Reader, scene: Scene): GymKey[] =>
  scene === 'empty'
    ? ['nour']
    : reader === 'po'
      ? ['nile', 'helio']
      : ['helio', 'nile'];
const askOf = (a: ListAddress, ws: string | null): Asked => ({
  searchTokens: a.tokens,
  filters: {
    ...toRequestFilters(a.filters),
    ...(ws ? { workspaceIds: [ws] } : {}),
    ...(a.within ? { expiringHours: a.within } : {}),
  },
  sort: a.sort,
});
const wsOf = (reader: Reader, gyms: GymKey[], q: Query) => {
  const w = typeof q.workspace === 'string' ? q.workspace : undefined,
    k = w
      ? gyms.find((g) => GYMS[g].id === w)
      : reader === 'po'
        ? null
        : gyms[0];
  return k ? { id: GYMS[k].id as string, name: GYMS[k].name as string } : null;
};
export function readList(
  reader: Reader,
  scene: Scene,
  query: Query,
  done: Settled,
): {
  address: ListAddress;
  start: ListStart | null;
  options: ListOptions;
  ws: { id: string; name: string } | null;
} {
  const gyms = gymsOf(reader, scene),
    address = readListAddress(query),
    ws = wsOf(reader, gyms, query),
    q = askOf(address, ws?.id ?? null);
  let start: ListStart | null = null;
  if (scene !== 'failed') {
    const all = answer(gyms, q, done),
      place = placeOf(all, q.sort.field, address.at ?? null, () =>
        address.at ? findPerson(gyms, address.at, done) : undefined,
      ),
      cursors = [null, ...place.cursors],
      at = pageFor(address, place, cursors.length),
      page = pageOf(all, {
        ...q,
        page: { limit: CLIENTS_PAGE_SIZE, cursor: cursors[at]! },
      });
    start = {
      rows: page.rows,
      page: at,
      total: place.total,
      gone: goneFrom(address, place, ws?.id ?? null),
      cursors,
      counts: cursors.map((_, i) =>
        Math.min(CLIENTS_PAGE_SIZE, place.total - i * CLIENTS_PAGE_SIZE),
      ),
      facts: factsOf(
        gyms,
        page.rows.map((r) => r.clientId),
        done,
      ),
      stamp: Date.now(),
    };
  }
  return {
    address,
    start,
    ws,
    options: {
      workspaces: gyms.map((g) => ({ id: GYMS[g].id, name: GYMS[g].name })),
      packages: PACKS.map((p) => ({
        key: p.id,
        name: p.name,
        durationDays: p.days,
        versionIds: [p.id],
      })),
      trainers:
        scene === 'empty'
          ? [{ id: COACHES[0]!.id, name: COACHES[0]!.name }]
          : COACHES.map((c) => ({ id: c.id, name: c.name })),
      unassigned: scene === 'empty' ? 0 : 3,
    },
  };
}
export function readSampleFile(
  reader: Reader,
  scene: Scene,
  id: string,
  query: Query,
  done: Settled,
  ar: boolean,
) {
  const gyms = gymsOf(reader, scene),
    me = findPerson(gyms, id, done),
    list = typeof query.list === 'string' ? query.list : '';
  if (!me) return null;
  /* Somebody with the same name in a gym this reader owns. */
  const twins = gyms
      .flatMap((g) => peopleOf(g, Date.now()).slice(0, 6))
      .filter((x) => x.id !== id && displayName(x.row) === displayName(me.row)),
    kept = keptOf(me, reader === 'po' ? 'po' : 'owner', ar, twins);
  const from: Record<string, string[]> = {};
  for (const [k, v] of new URLSearchParams(list)) (from[k] ??= []).push(v);
  const a = readListAddress(from),
    ws = list ? (from.workspace?.[0] ?? null) : GYMS[me.gym].id;
  return {
    kept,
    scene,
    list,
    place: placeOf(answer(gyms, askOf(a, ws), done), a.sort.field, id, () =>
      findPerson(gyms, id, done),
    ),
  };
}
