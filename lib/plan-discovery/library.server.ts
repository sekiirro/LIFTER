import 'server-only';
import { getActor } from '../auth/actor';
import { authorize } from '../auth/authorize';
import { parseDirectoryQuery } from '../client-directory/query';
import { loadClientDirectory } from '../client-directory/service';
import { isUuid } from '../client-notes/validation';
import { createSessionClient } from '../supabase/server';
import { readNutritionTemplateFoods } from '../../components/plans/nutrition/nutrition-lab-reader';
import type { NutritionDocumentV1 } from '../plans/nutrition/types';
import { PAGE } from './answer';
import { askOf, sourceOf } from './ask';
import type { PlanDocument } from './contract';
import type { LibraryRows } from './library-rows';
import { withoutPrivate } from './reuse';
import {
  answerOne,
  openLibrary,
  vocabularyOf,
  type Library,
  type ReadLibrary,
  type Vocabulary,
} from './server-library';
import type { PlanEntry, Source } from './types';
import {
  packAnswer,
  packPlans,
  type PackedAnswer,
  type PackedPlans,
} from './wire';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
export type Coach = { userId: string; session: Session };
export type Trouble = 'denied' | 'failed';
/** A library small enough to live on the device, or what is needed to ask the server about it. */
export type FirstSide =
  | { stamp: string; words: Vocabulary; whole: PackedPlans }
  | { stamp: string; words: Vocabulary; answer: PackedAnswer };
export type PlansFirst = Record<Source, FirstSide | Trouble>;
/** Up to this many templates, typing never waits for a network. */
const WHOLE = 400;

/** The person asking, if coaching is their work in this workspace. The database checks the same on every read. */
export async function coachOf(workspaceId: unknown): Promise<Coach | null> {
  if (!isUuid(workspaceId)) return null;
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  return actor && session && authorize(actor, 'coaching_work', workspaceId)
    ? { userId: actor.userId, session }
    : null;
}
const reader =
  (session: Session): ReadLibrary =>
  async (workspaceId, source, known) => {
    const { data, error } = await session.rpc('nutrition_plan_library', {
      p_workspace_id: workspaceId,
      p_source: source,
      p_known: known,
    });
    if (error) throw new Error(error.code === '42501' ? 'denied' : 'failed');
    return data as LibraryRows;
  };
async function libraryOf(
  coach: Coach,
  workspaceId: string,
  source: Source,
): Promise<Library | Trouble> {
  try {
    return await openLibrary(
      reader(coach.session),
      workspaceId,
      source,
      coach.userId,
    );
  } catch (error) {
    return (error as Error).message === 'denied' ? 'denied' : 'failed';
  }
}
function firstOf(
  source: Source,
  library: Library | Trouble,
  lang: 'ar' | 'en',
  now: number,
): FirstSide | Trouble {
  if (typeof library === 'string') return library;
  const { stamp, entries } = library;
  const words = vocabularyOf(library, lang, now);
  return source === 'templates' && entries.length <= WHOLE
    ? { stamp, words, whole: packPlans(entries) }
    : {
        stamp,
        words,
        answer: packAnswer(
          answerOne(library, {
            conditions: [],
            options: { target: null, sort: 'closest', archived: false },
            lang,
            limit: PAGE,
          }),
        ),
      };
}
/** Everything the page needs to be ready before the first word. */
export async function readPlansFirst(
  workspaceId: string,
  lang: 'ar' | 'en',
  now: number,
): Promise<PlansFirst> {
  const coach = await coachOf(workspaceId).catch(() => null);
  if (!coach) return { templates: 'denied', clients: 'denied' };
  const [templates, clients] = await Promise.all(
    (['templates', 'clients'] as const).map(async (source) =>
      firstOf(source, await libraryOf(coach, workspaceId, source), lang, now),
    ),
  );
  return { templates: templates!, clients: clients! };
}

/** The same, on its way while the page is already being sent. One clock for the server and the page: "three days ago" agrees. */
export function startPlans(workspaceId: string, lang: 'ar' | 'en') {
  const now = Date.now();
  return { now, first: readPlansFirst(workspaceId, lang, now) };
}

export type Person = { id: string; name: string; code: string | null };
export type People = { list: Person[]; more: boolean };
/** Clients a template can be used with. The client directory decides who this person may see. */
async function readPeople(
  workspaceId: string,
  words: unknown,
  page: unknown,
): Promise<People | Trouble> {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (!actor || !session || !authorize(actor, 'coaching_work', workspaceId))
    return 'denied';
  const query = parseDirectoryQuery({
    q: String(words ?? '').slice(0, 100),
    page: String(Number.isSafeInteger(page) ? page : 1),
  });
  if (!query) return 'failed';
  const found = await loadClientDirectory(session, actor, workspaceId, query);
  if (found.status !== 'ok')
    return found.status === 'not_permitted' ? 'denied' : 'failed';
  return {
    list: found.rows.map((row) => ({
      id: row.clientId,
      name: row.name,
      code: row.clientCode ?? null,
    })),
    more: found.hasMore,
  };
}

type Asked = {
  workspaceId?: unknown;
  read?: unknown;
  source?: unknown;
  ask?: unknown;
  lang?: unknown;
  known?: unknown;
  plan?: unknown;
  version?: unknown;
  words?: unknown;
  page?: unknown;
};
/** One read for the page: an answer, a library, one plan, or the people it can be used with. */
export async function readPlans(
  asked: Asked | null,
): Promise<{ status: 200; body: unknown } | { status: 400 | 403 | 404 | 503 }> {
  if (!asked || !isUuid(asked.workspaceId)) return { status: 400 };
  const { workspaceId } = asked;
  if (asked.read === 'people') {
    const people = await readPeople(workspaceId, asked.words, asked.page);
    return typeof people === 'string'
      ? { status: people === 'denied' ? 403 : 503 }
      : { status: 200, body: people };
  }
  const source = sourceOf(asked.source);
  if (!source) return { status: 400 };
  if (asked.read === 'answer') {
    const ask = askOf(asked.ask);
    if (!ask) return { status: 400 };
    const coach = await coachOf(workspaceId);
    const library = coach && (await libraryOf(coach, workspaceId, source));
    if (!library || library === 'denied') return { status: 403 };
    return library === 'failed'
      ? { status: 503 }
      : { status: 200, body: packAnswer(answerOne(library, ask)) };
  }
  if (asked.read === 'library') {
    if (asked.lang !== 'ar' && asked.lang !== 'en') return { status: 400 };
    const coach = await coachOf(workspaceId);
    const library = coach && (await libraryOf(coach, workspaceId, source));
    if (!library || library === 'denied') return { status: 403 };
    if (library === 'failed') return { status: 503 };
    return {
      status: 200,
      body:
        library.stamp === asked.known
          ? null
          : firstOf(source, library, asked.lang, Date.now()),
    };
  }
  if (asked.read === 'plan') {
    if (
      !isUuid(asked.plan) ||
      !Number.isSafeInteger(asked.version) ||
      (asked.version as number) < 1
    )
      return { status: 400 };
    const coach = await coachOf(workspaceId);
    if (!coach) return { status: 403 };
    const found = await readPlan(
      coach,
      workspaceId,
      source,
      asked.plan,
      asked.version as number,
    );
    if (typeof found === 'string')
      return { status: found === 'denied' ? 403 : 503 };
    return found ? { status: 200, body: found } : { status: 404 };
  }
  return { status: 400 };
}

export type RawPlan = { entry: PlanEntry; document: NutritionDocumentV1 };
/**
 * The saved document as it is. For the server only: a client's notes and targets are still in it.
 * Only a plan this coach can find can be opened, in a version the search knows.
 */
export async function readRawPlan(
  coach: Coach,
  workspaceId: string,
  source: Source,
  plan: string,
  version: number,
): Promise<RawPlan | null | Trouble> {
  const library = await libraryOf(coach, workspaceId, source);
  if (typeof library === 'string') return library;
  const entry = library.entries.find((e) => e.id === plan);
  if (!entry?.versions.some((v) => v.version === version)) return null;
  const { session } = coach;
  if (source === 'templates') {
    const { data, error } = await session
      .from('nutrition_workspace_template_versions')
      .select('document')
      .eq('workspace_id', workspaceId)
      .eq('template_id', plan)
      .eq('version', version)
      .maybeSingle();
    return error
      ? 'failed'
      : data && { entry, document: data.document as NutritionDocumentV1 };
  }
  const revision = await session
    .from('plan_revisions')
    .select('id')
    .eq('workspace_id', workspaceId)
    .eq('plan_id', plan)
    .eq('revision_number', version)
    .maybeSingle();
  if (revision.error || !revision.data) return revision.error ? 'failed' : null;
  const { data, error } = await session
    .from('nutrition_plan_version_contents')
    .select('document')
    .eq('workspace_id', workspaceId)
    .eq('plan_id', plan)
    .eq('revision_id', revision.data.id)
    .maybeSingle();
  return error
    ? 'failed'
    : data && { entry, document: data.document as NutritionDocumentV1 };
}
async function readPlan(
  coach: Coach,
  workspaceId: string,
  source: Source,
  plan: string,
  version: number,
): Promise<PlanDocument | null | Trouble> {
  const raw = await readRawPlan(coach, workspaceId, source, plan, version);
  if (!raw || typeof raw === 'string') return raw;
  const { document, notes } =
    source === 'clients'
      ? withoutPrivate(raw.document)
      : { document: raw.document, notes: 0 };
  const entries = await readNutritionTemplateFoods([document]);
  return entries ? { document, entries, notes } : 'failed';
}
