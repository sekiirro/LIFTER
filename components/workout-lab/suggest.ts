/* Finding an exercise the way this coach means it. What they like settles a draw; what they turned down is never offered
   but is still there when they write its name; what does not suit this client says so. */
import {
  alternatives,
  search,
  type Found,
  type Reason,
} from '../../lib/workout-lab/find';
import type { Id } from '../../lib/workout-lab/types';
import { recentUse } from './client';
import type { Exercise } from './data/library';
import type { Lab } from './store';

export type Opinion = 'liked' | 'hidden' | 'notFor' | null;
export function opinion(lab: Lab, id: Id): Opinion {
  const { mine, client } = lab.get();
  return mine.notFor[client.id]?.includes(id)
    ? 'notFor'
    : mine.taste.hidden.includes(id)
      ? 'hidden'
      : mine.taste.liked.includes(id)
        ? 'liked'
        : null;
}
const away = (lab: Lab, id: Id) => {
  const o = opinion(lab, id);
  return o === 'hidden' || o === 'notFor';
};
const known = (lab: Lab): ReadonlyMap<string, number> => {
  const { liked } = lab.get().mine.taste;
  const recent = recentUse();
  return liked.length
    ? new Map([...liked.map((id): [string, number] => [id, 9]), ...recent])
    : recent;
};
const has = (lab: Lab) => {
  const { equipment } = lab.get().client;
  return equipment ? new Set(equipment) : undefined;
};

export function look(
  lab: Lab,
  text: string,
  limit = 7,
  skip?: ReadonlySet<string>,
): Found<Exercise> {
  const prefer = has(lab);
  const found = search(lab.index, text, {
    recent: known(lab),
    limit: limit + 4,
    ...(prefer ? { prefer } : {}),
    ...(skip ? { skip } : {}),
  });
  /* Written out in full, it is what they mean, whatever they said before. */
  const named = found.confidence === 'exact' || found.confidence === 'clear';
  const hits = named
    ? found.hits
    : [
        ...found.hits.filter((h) => !away(lab, h.entry.id)),
        ...found.hits.filter((h) => away(lab, h.entry.id)),
      ];
  return { ...found, hits: hits.slice(0, limit) };
}
export function instead(
  lab: Lab,
  id: Id,
  limit: number,
  skip: ReadonlySet<string> = new Set(),
): { entry: Exercise; reasons: Reason[] }[] {
  const prefer = has(lab),
    { mine, client } = lab.get();
  const no = new Set([
    ...skip,
    ...mine.taste.hidden,
    ...(mine.notFor[client.id] ?? []),
  ]);
  const list = alternatives(lab.index, id, {
    recent: known(lab),
    skip: no,
    limit: limit + 4,
    ...(prefer ? { prefer } : {}),
  });
  /* Liked ones come first among those that are as close: the same reasons. */
  const rank = new Map(list.map((a, i) => [a.entry.id, i])),
    close = (a: { reasons: Reason[] }) => a.reasons.join();
  return list
    .sort(
      (a, b) =>
        (close(a) === close(b)
          ? Number(mine.taste.liked.includes(b.entry.id)) -
            Number(mine.taste.liked.includes(a.entry.id))
          : 0) || rank.get(a.entry.id)! - rank.get(b.entry.id)!,
    )
    .slice(0, limit);
}
