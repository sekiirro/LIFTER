'use client';

/*
 * Exercise Lab (V4). The engine owns the DOM inside .xl; this component binds it to real data
 * and to the existing draft/publish actions.
 */
import { useEffect, useRef } from 'react';
import { publishWorkoutPlanAction } from '../../../app/(app)/plans/publish-actions';
import { useLocaleMessages } from '../../../lib/i18n/LocaleProvider';
import type { Locale } from '../../../lib/design/preferences';
import { saveWorkoutLabDraft } from '../workout-lab-actions';
import { createLabPlan, readLabSubmission, setLabPlanLabel } from './actions';
import type { ExerciseLabData, LabPlanData } from './data';
import { mountExerciseLab } from './engine';
import { fromDocument, parseRepsText, toDocument, type LabDay } from './model';
import { createSync, type SyncPlan } from './sync';
import './exercise-lab.css';

type Props = {
  locale: Locale;
  workspaceId: string;
  clientId: string;
  userId: string;
  selectedPlanId?: string;
  data: ExerciseLabData;
};

export function ExerciseLab(props: Props) {
  const { locale } = useLocaleMessages(props.locale);
  const root = useRef<HTMLDivElement>(null);
  // The engine holds the live state; later server refreshes must not remount it.
  const initial = useRef(props);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const { workspaceId, clientId, userId, selectedPlanId, data } =
      initial.current;
    // eslint-disable-next-line prefer-const -- read by the sync callback before assignment
    let lab: ReturnType<typeof mountExerciseLab> | undefined;
    const publishedRevision = new Map<string, number>();

    const sync = createSync(
      {
        async saveDraft({ planId, version, document, operationKey }) {
          const result = await saveWorkoutLabDraft({
            planId,
            expectedDraftVersion: version,
            content: { kind: 'workout', schemaVersion: 1, document },
            operationKey,
            intent: 'autosave',
          });
          return result.status === 'ok'
            ? { status: 'ok', version: result.receipt.draftVersion }
            : { status: result.status };
        },
        saveLabel: (input) => setLabPlanLabel({ workspaceId, ...input }),
      },
      (state) => lab?.setSaveState(state),
    );

    function view(plan: LabPlanData, order: number) {
      const { days, notes } = fromDocument(plan.document, data.library);
      publishedRevision.set(plan.id, plan.revisions[0]?.number ?? 0);
      return {
        id: plan.id,
        name: plan.title,
        status: plan.archived
          ? ('archived' as const)
          : plan.delivered
            ? ('active' as const)
            : ('draft' as const),
        delivered: plan.delivered,
        created: Date.parse(plan.createdAt),
        edited: Date.parse(plan.editedAt),
        order,
        notes,
        days,
        selDay: null,
        revisions: plan.revisions.map((revision) => ({
          v: revision.number,
          date: Date.parse(revision.publishedAt),
          printHref: revision.printHref,
          ...fromDocument(revision.document, data.library),
        })),
      };
    }

    const plans = data.plans.map((plan, index) => {
      const model = view(plan, plan.position ?? index);
      sync.track(model, plan.version, plan.position);
      return model;
    });

    lab = mountExerciseLab(el, {
      locale,
      userId,
      clientName: data.clientName,
      selectedPlanId,
      plans,
      library: data.library,
      templates:
        data.templates === null
          ? null
          : data.templates.map((template) => ({
              id: template.id,
              title: template.title,
              days: fromDocument(template.document, data.library).days,
            })),
      submissions: data.submissions,
      validReps: (text: string) => parseRepsText(text) !== null,
      changed: sync.changed,
      saveDraft: () => sync.flush(),
      selected(planId: string) {
        const url = new URL(window.location.href);
        url.searchParams.set('plan', planId);
        window.history.replaceState(window.history.state, '', url);
      },
      readSubmission: (assignmentId: string) =>
        readLabSubmission({ workspaceId, assignmentId }),
      async createPlan({ title, days }: { title: string; days: LabDay[] }) {
        try {
          const document = toDocument({ days, notes: '' });
          const result = await createLabPlan({
            workspaceId,
            clientId,
            title,
            document,
          });
          if (result.status !== 'ok') return { error: result.status };
          const now = new Date().toISOString();
          const model = view(
            {
              id: result.planId,
              title,
              createdAt: now,
              editedAt: now,
              position: null,
              archived: false,
              delivered: false,
              version: 1,
              document,
              revisions: [],
            },
            0,
          );
          sync.track(model, 1, null);
          return model;
        } catch {
          return null;
        }
      },
      async publish(planId: string, current: () => SyncPlan[]) {
        sync.changed(current);
        if (!(await sync.flush())) return null;
        const version = sync.version(planId);
        if (version === undefined) return null;
        const result = await publishWorkoutPlanAction({
          planId,
          expectedDraftVersion: version,
          expectedPublishedRevision: publishedRevision.get(planId) ?? 0,
          operationKey: crypto.randomUUID(),
        });
        if (result.status !== 'ok') return null;
        publishedRevision.set(planId, result.receipt.revisionNumber);
        return {
          v: result.receipt.revisionNumber,
          printHref: result.receipt.revisionId
            ? `/workouts/print?revision=${result.receipt.revisionId}&locale=${locale}`
            : '',
        };
      },
    });

    const guard = (event: BeforeUnloadEvent) => {
      if (sync.isDirty()) event.preventDefault();
    };
    window.addEventListener('beforeunload', guard);
    return () => {
      window.removeEventListener('beforeunload', guard);
      if (sync.isDirty()) void sync.flush();
      lab?.destroy();
    };
  }, [locale]);

  return (
    <div
      ref={root}
      className="xl"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      lang={locale}
      data-testid="workout-lab"
    />
  );
}
