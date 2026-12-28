import 'server-only';

/*
 * The same safety check as the review window, done again on the server from the saved draft and the client's own answers,
 * so a plan cannot be sent past it from a page that is old or changed.
 */
import {
  buildFoodIndex,
  foodsFromEntries,
} from '../../../../lib/nutrition-lab/foods';
import { days } from '../../../../lib/nutrition-lab/ops';
import { readClientNutritionProfile } from '../../../../lib/nutrition-lab/server';
import { computeTotals } from '../../../../lib/nutrition-lab/totals';
import type { NutritionDocumentV1 } from '../../../../lib/plans/nutrition/types';
import type { createSessionClient } from '../../../../lib/supabase/server';
import { readNutritionTemplateFoods } from '../nutrition-lab-reader';
import { readCheckedFacts, solve } from './calc';
import { planSafety, publishGate } from './safety';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

export async function checkBeforePublish(
  session: Session,
  plan: {
    workspaceId: string;
    clientId: string;
    planId: string;
    version: number;
    review?: { facts: unknown; agreed: unknown };
  },
) {
  const facts = readCheckedFacts(plan.review?.facts);
  const agreed = plan.review?.agreed;
  if (!facts || !Array.isArray(agreed)) return 'invalid_input' as const;
  const [draft, profile] = await Promise.all([
    session
      .from('plan_drafts')
      .select('content,draft_version')
      .eq('workspace_id', plan.workspaceId)
      .eq('plan_id', plan.planId)
      .maybeSingle(),
    readClientNutritionProfile(plan.workspaceId, plan.clientId),
  ]);
  if (draft.error || !draft.data) return 'unavailable' as const;
  /* The database compares the version again, so what is checked here is what is sent. */
  if (Number(draft.data.draft_version) !== plan.version)
    return 'stale_version' as const;
  const doc = draft.data.content as NutritionDocumentV1;
  const entries = await readNutritionTemplateFoods([doc]);
  if (!entries) return 'unavailable' as const;
  const totals = computeTotals(
    doc,
    buildFoodIndex([], foodsFromEntries(entries)),
  );
  const gate = publishGate(
    planSafety(days(doc), totals, solve(facts, profile)),
    profile,
    totals.missing.size > 0,
  );
  if (gate.stops.length) return 'safety_blocked' as const;
  return gate.asks.every((ask) => agreed.includes(ask))
    ? ('ok' as const)
    : ('safety_not_acknowledged' as const);
}
