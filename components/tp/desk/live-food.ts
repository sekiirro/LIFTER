'use client';
/** The food requests on real records: what is there already, and the one new operation. */
import {
  prepareMainFoodAction,
  loadMainFoodAction,
} from '../../../lib/progress-coaching/food-replacement/main-food-actions';
import {
  declineFoodRequestAction,
  readFoodsAction,
} from '../../../app/(app)/coach-food-actions';
import {
  foodKey,
  macrosAt,
  basisAmount,
} from '../../../lib/nutrition-lab/foods';
import {
  have,
  listOf,
  NO_PARTS,
  readAnswer,
  takeParts,
} from '../../../lib/nutrition-lab/food-parts';
import type { LabFood } from '../../../lib/nutrition-lab/types';
import type { NutritionItem } from '../../../lib/plans/nutrition/types';
import type { Place, Slot } from './order';
import { personOf } from './live-checkins';
import {
  askFor,
  minutes,
  need,
  num,
  obj,
  once,
  reader,
  seenAt,
  str,
  type Raw,
} from './live';
import { Denied } from './port';
import type { AskRow, Closed, Detail, FoodPage, FoodPort } from './port';
import type { Bi } from './say';

const NAMELESS: Bi = { ar: 'الأكلة مش متاحة', en: 'Food not available' },
  EMPTY: Bi = { ar: '', en: '' };
const both = (x: unknown, none: Bi): Bi => {
  const n = obj(x);
  return n && str(n.ar) && str(n.en) ? { ar: n.ar, en: n.en } : none;
};
/** "2 loaves", as the opened request says it, not "2 × loaves". */
const amountIn = (x: unknown): Bi => {
  const { ar, en } = both(x, EMPTY);
  return { ar: ar.replace(' × ', ' '), en: en.replace(' × ', ' ') };
};
function rowOf(x: unknown, clients: Raw, at: number): AskRow {
  const r = need(obj(x)),
    who = need(str(r.client) && r.client);
  return {
    id: need(str(r.ref) && r.ref),
    ...personOf(who, clients[who]),
    mine: r.mine === true,
    age: Math.max(0, -minutes(r.asked_at, at)),
    meal: both(r.meal, EMPTY),
    /* null is a plan whose days are all alike; a day that is not told is not made up. */
    day:
      r.day === null
        ? { ar: 'كل يوم', en: 'every day' }
        : both(r.day, EMPTY).ar
          ? both(r.day, EMPTY)
          : null,
    text: str(r.request_text) ? r.request_text : '',
    food: both(r.food, NAMELESS),
    amount: amountIn(r.amount),
    options: num(r.options_count) ? r.options_count : 0,
    prepared: r.state === 'prepared',
    changed: r.changed_since === true ? 'other' : null,
  };
}
export function foodPageOf(pages: Raw[]): FoodPage {
  const last = need(pages.at(-1)),
    n = need(obj(last.totals)),
    at = seenAt(last.as_of),
    whole = (x: unknown) => need(num(x) && { x }).x;
  return {
    rows: once(
      pages.flatMap((p) =>
        need(Array.isArray(p.rows) && p.rows).map((r) =>
          rowOf(r, need(obj(p.clients)), at),
        ),
      ),
    ),
    total: whole(last.matched),
    gym: whole(n.gym),
    mine: whole(n.mine),
  };
}
const CLOSED: Record<string, Closed> = {
  published: 'published',
  declined: 'declined',
  withdrawn: 'withdrawn',
  taken: 'taken',
};

export function liveFood(
  workspaceId: string,
  /** The frame's numbers of the same moment (COORDINATION 23). */
  onSummary: (summary: unknown, askedAt: number) => void = () => undefined,
): FoodPort {
  const seen = new Map<string, { draft: number; published: number }>();
  /* One key for one intent: the same choice sent again after a lost reply is never saved twice. */
  let sent = { of: '', key: '' };
  let foods: Promise<readonly LabFood[]> | null = null;
  const list = reader((q, after, limit) =>
    askFor('/api/coach-food', {
      workspace: workspaceId,
      scope: q.mine ? 'mine' : 'gym',
      search: q.find.trim(),
      after,
      limit: String(limit),
    }),
  );
  const open: FoodPort['open'] = async (id) => {
    const [got, one] = await Promise.all([
      loadMainFoodAction({ workspaceId, requestId: id }),
      askFor('/api/coach-food-request', {
        workspace: workspaceId,
        request: id,
      }).catch(() => null),
    ]);
    /* Without it the request opens all the same, only the number is not there. */
    const phone = one
      ? { phone: str(one.phone) ? one.phone : null }
      : undefined;
    if (got.status === 'not_open') return 'closed';
    if (got.status === 'target_missing')
      return {
        now: null,
        draft: null,
        note: null,
        total: null,
        others: 0,
        noValues: false,
        ...phone,
      } satisfies Detail;
    if (got.status !== 'ok') throw new Error(got.status);
    seen.set(id, { draft: got.draftVersion, published: got.publishedVersion });
    const by = new Map(got.foods.map((f) => [foodKey(f.id, f.version), f]));
    let blind = false;
    const slot = (x: {
      id: string;
      foodId: string;
      foodVersion: number;
      quantity: NutritionItem['quantity'];
    }): Slot | null => {
      const food = by.get(foodKey(x.foodId, x.foodVersion));
      if (!food) blind = true;
      return food ? { id: x.id, food, q: x.quantity } : null;
    };
    const place = (item: NutritionItem): Place | null => {
      const main = slot(item);
      return (
        main && {
          main,
          options: item.alternatives.map(slot).filter((x) => x !== null),
        }
      );
    };
    const { prepared: p } = got,
      now = place(p?.before ?? got.item.draft),
      next = p && place(got.item.draft);
    if (!now) throw new Error('food');
    const size = (s: Slot) => macrosAt(s.food, basisAmount(s.food, s.q) ?? 0),
      total = got.dayTotals.incomplete ? null : got.dayTotals.all,
      kept = p?.kind === 'main' && p.intact && next ? next : null;
    /* The day as it is for the client: with the old food, also when the draft has the new one already. */
    const back = kept && size(now.main),
      out = kept && size(kept.main);
    /* A kept option is the same one on both sides, so it is seen staying. The old main food gets its place's id. */
    const same = (o: Slot) =>
      now.options.find((x) => x.id === o.id) ??
      (o.food.id === now.main.food.id ? now.main : o);
    return {
      now,
      draft: !p
        ? null
        : kept
          ? {
              main: kept.main,
              options: kept.options.map(same),
              out: p.outgoing
                ? (now.options.find((x) => x.id === p.outgoing!.id) ?? null)
                : null,
            }
          : 'unknown',
      note: (p?.before ?? got.item.draft).note,
      total: total && {
        kcal: total.kcal + (back?.kcal ?? 0) - (out?.kcal ?? 0),
        protein: Math.round(
          total.protein + (back?.protein ?? 0) - (out?.protein ?? 0),
        ),
      },
      others: got.otherChanges.reduce((n, x) => n + x.count, 0),
      noValues: blind,
      ...phone,
    };
  };
  return {
    read: async (q) => foodPageOf(await list(q)),
    open,
    async state(id) {
      const askedAt = Date.now(),
        ref = { workspace: workspaceId, kind: 'food', ref: id },
        got = await askFor('/api/coach-state', ref),
        state = String(got.state);
      if (state === 'open' || state === 'prepared')
        return { closed: null, draft: state === 'prepared' };
      /* It was closed elsewhere, on the planner's page: the frame's numbers are asked again, once, now. */
      void askFor('/api/coach-summary', {}).then(
        (x) => onSummary(x, askedAt),
        () => undefined,
      );
      if (state !== 'published')
        return { closed: CLOSED[state] ?? 'withdrawn', draft: false };
      const one = await askFor('/api/coach-food-request', {
          workspace: workspaceId,
          request: id,
        }),
        now = obj(one.now),
        name = now && both(now.food, EMPTY);
      return {
        closed: 'published',
        draft: false,
        food: name?.ar ? { name, amount: amountIn(now!.amount) } : null,
      };
    },
    async decline(id) {
      const askedAt = Date.now(),
        got = await declineFoodRequestAction(workspaceId, id);
      if (got.after) onSummary(got.after.summary, askedAt);
      switch (got.result) {
        case 'done':
        case 'already_declined':
          return 'done';
        case 'not_open':
          return 'taken';
        case 'not_permitted':
          throw new Denied();
        default:
          throw new Error(got.result);
      }
    },
    async prepare(id, p) {
      const at = seen.get(id);
      if (!at) return { status: 'stale' };
      const input = {
        requestId: id,
        foodId: p.food.id,
        foodVersion: p.food.version,
        quantity: p.q,
        keepOld: p.keepOld,
        keepNote: p.keepNote,
        expectedOutgoing: p.out,
        /* Allowed also where nothing is prepared; the database starts from the item before. */
        again: true,
        expectedDraftVersion: at.draft,
        expectedPublishedVersion: at.published,
      };
      const of = JSON.stringify(input);
      if (sent.of !== of) sent = { of, key: crypto.randomUUID() };
      const got = await prepareMainFoodAction({
        ...input,
        operationKey: sent.key,
      });
      switch (got.status) {
        case 'prepared':
          return { status: 'prepared' };
        case 'not_open':
          return { status: 'closed' };
        case 'confirm_outgoing':
          return { status: 'out' };
        case 'unavailable':
        case 'denied':
          throw new Error(got.status);
        default:
          return { status: 'stale' };
      }
    },
    foods: () =>
      (foods ??= (async () => {
        let kept = NO_PARTS;
        for (let i = 0; i < 60; i++) {
          const text = await readFoodsAction(have(kept)),
            answer = text && readAnswer(text);
          if (!answer) break;
          kept = takeParts(kept, answer);
          if (!answer.more) return listOf(kept) ?? [];
        }
        foods = null;
        throw new Error('foods');
      })()),
  };
}
