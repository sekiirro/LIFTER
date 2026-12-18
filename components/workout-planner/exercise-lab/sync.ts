/*
 * Persistence for the Exercise Lab: diffs the in-memory plans against what the server last
 * confirmed. Drafts use the existing CAS + operation-key write; names, archive, order and
 * removal use set_workout_plan_label. Writes are serialized; nothing is dropped on failure.
 */
import type { LabDay } from './model';
import { toDocument } from './model';

export type SyncPlan = {
  id: string;
  name: string;
  status: 'active' | 'draft' | 'archived';
  order: number;
  notes: string;
  days: LabDay[];
};

export type SaveState = 'idle' | 'saving' | 'saved' | 'failure' | 'stale';

export type SyncApi = {
  saveDraft(input: {
    planId: string;
    version: number;
    document: unknown;
    operationKey: string;
  }): Promise<{ status: string; version?: number }>;
  saveLabel(input: {
    planId: string;
    title: string;
    position: number | null;
    archived: boolean;
    removed: boolean;
  }): Promise<{ status: string }>;
};

type Label = {
  title: string;
  position: number | null;
  archived: boolean;
  removed: boolean;
};

type Saved = {
  version: number;
  document: string;
  label: Label;
  initialOrder: number;
  pending?: { document: string; key: string };
};

export function createSync(
  api: SyncApi,
  onState: (state: SaveState) => void,
  delay = 600,
) {
  const saved = new Map<string, Saved>();
  let source: (() => SyncPlan[]) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<boolean> = Promise.resolve(true);
  let dirty = false;
  let stale = false;

  const serialize = (plan: SyncPlan) => JSON.stringify(toDocument(plan));

  function track(
    plan: SyncPlan,
    version: number,
    position: number | null,
    removed = false,
  ) {
    saved.set(plan.id, {
      version,
      document: serialize(plan),
      label: {
        title: plan.name,
        position,
        archived: plan.status === 'archived',
        removed,
      },
      initialOrder: plan.order,
    });
  }

  async function run(): Promise<boolean> {
    if (!source || stale) return !stale;
    const plans = source();
    const present = new Set(plans.map((p) => p.id));
    let ok = true;
    let wrote = false;
    dirty = false;
    const writeLabel = async (id: string, entry: Saved, label: Label) => {
      if (JSON.stringify(label) === JSON.stringify(entry.label)) return;
      onState('saving');
      wrote = true;
      const result = await api.saveLabel({ planId: id, ...label });
      if (result.status === 'ok') entry.label = label;
      else ok = false;
    };
    try {
      for (const plan of plans) {
        const entry = saved.get(plan.id);
        if (!entry) continue;
        await writeLabel(plan.id, entry, {
          title: plan.name,
          position:
            plan.order === entry.initialOrder
              ? entry.label.position
              : plan.order,
          archived: plan.status === 'archived',
          removed: false,
        });
        const document = serialize(plan);
        if (document === entry.document) continue;
        onState('saving');
        wrote = true;
        const key =
          entry.pending?.document === document
            ? entry.pending.key
            : crypto.randomUUID();
        entry.pending = { document, key };
        const result = await api.saveDraft({
          planId: plan.id,
          version: entry.version,
          document: JSON.parse(document),
          operationKey: key,
        });
        if (result.status === 'ok' && result.version !== undefined) {
          entry.version = result.version;
          entry.document = document;
          entry.pending = undefined;
        } else if (result.status === 'stale_version') {
          stale = true;
          onState('stale');
          return false;
        } else ok = false;
      }
      for (const [id, entry] of saved)
        if (!present.has(id) && !entry.label.removed)
          await writeLabel(id, entry, { ...entry.label, removed: true });
    } catch {
      ok = false;
    }
    if (!ok) {
      dirty = true;
      onState('failure');
    } else if (wrote) onState('saved');
    return ok;
  }

  function flush() {
    clearTimeout(timer);
    queue = queue.then(run, run);
    return queue;
  }

  return {
    track,
    changed(plans: () => SyncPlan[]) {
      source = plans;
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delay);
    },
    flush,
    version: (planId: string) => saved.get(planId)?.version,
    isDirty: () => dirty,
  };
}
