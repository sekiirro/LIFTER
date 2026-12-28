import 'server-only';

/* What the lab needs to open on a template: its food, what is said about it, its saves, and its neighbours in the library. */
import { getActor } from '../../../../lib/auth/actor';
import { templatesHref } from '../../../../lib/food-library/model';
import { blankNutritionDocument } from '../../../../lib/plans/nutrition/blank';
import { createSessionClient } from '../../../../lib/supabase/server';
import { loadTemplate, loadTemplateVersions } from './actions';
import type { LabInit } from './store';

export type TemplateLabData = {
  init: LabInit;
  place: {
    at: number;
    of: number;
    prev: string | null;
    next: string | null;
  } | null;
};
const NEW = {
  goal: null,
  tags: [],
  rev: 0,
  favourite: false,
  uses: 0,
  usedAt: null,
};

/** `null` as the id is a new template. `'gone'`: there is no such template here, or it is in the archive. */
export async function readTemplateLab(
  workspaceId: string,
  id: string | null,
  locale: 'ar' | 'en',
): Promise<TemplateLabData | 'gone' | null> {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (!actor || !session) return null;
  const [list, tags, found, revisions] = await Promise.all([
    session
      .from('nutrition_workspace_templates')
      .select('id')
      .eq('workspace_id', workspaceId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .order('id'),
    session
      .from('nutrition_template_details')
      .select('tags')
      .eq('workspace_id', workspaceId),
    id ? loadTemplate(workspaceId, id).catch(() => null) : null,
    id ? loadTemplateVersions(workspaceId, id).catch(() => null) : [],
  ]);
  if (list.error) return null;
  const ids = list.data.map((row) => row.id as string);
  const at = id ? ids.indexOf(id) : -1;
  if (id && at < 0) return 'gone';
  if (id && (!found || !revisions)) return null;
  const uses = new Map<string, number>();
  for (const row of tags.data ?? [])
    for (const tag of row.tags as string[])
      uses.set(tag, (uses.get(tag) ?? 0) + 1);
  return {
    init: {
      locale,
      workspaceId,
      clientId: '',
      clientName: '',
      userId: actor.userId,
      base: templatesHref(workspaceId),
      stamp: crypto.randomUUID(),
      planId: id,
      doc: found?.doc ?? blankNutritionDocument(crypto.randomUUID()),
      entries: found?.entries ?? [],
      version: found?.version ?? 0,
      revisions: revisions ?? [],
      plans: [],
      template: {
        facts: found?.facts ?? NEW,
        /* The ones used most are offered first. */
        tags: [...uses].sort((a, b) => b[1] - a[1]).map(([tag]) => tag),
      },
    },
    place:
      at < 0
        ? null
        : {
            at: at + 1,
            of: ids.length,
            prev: ids[at - 1] ?? null,
            next: ids[at + 1] ?? null,
          },
  };
}
