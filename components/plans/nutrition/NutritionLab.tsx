'use client';

import { getMessages } from '../../../lib/i18n';
import type { NutritionDocumentV1 } from '../../../lib/plans/nutrition/types';
import type { NutritionSnapshotEntry } from '../../../lib/plans/nutrition/macros';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { ToastSave } from '../../ui/ToastSave';
import { NutritionPlanEditor } from './NutritionPlanEditor';
import { useNutritionLabWrite } from './use-nutrition-lab-write';

export function NutritionLab({
  initial,
  foods,
  workspaceId,
  locale,
  id,
  version,
  published,
  templateName,
}: {
  initial: NutritionDocumentV1;
  foods: NutritionSnapshotEntry[];
  workspaceId: string;
  locale: 'en' | 'ar';
  id?: string;
  version: number;
  published?: number;
  templateName?: string;
}) {
  const m = getMessages(locale);
  const {
    document,
    setDocument,
    name,
    setName,
    dirty,
    busy,
    status,
    write,
    isTemplate,
  } = useNutritionLabWrite({
    initial,
    workspaceId,
    id,
    version,
    published,
    templateName,
  });
  return (
    <section
      className="grid min-w-0 gap-4"
      aria-label={m['nutritionPlan.title']}
    >
      <fieldset className="m-0 grid min-w-0 gap-3 border-0 p-0" disabled={busy}>
        {isTemplate && (
          <Field
            label={m['staff.clientDetails.templateName']}
            inputProps={{
              value: name,
              maxLength: 200,
              onChange: (event) => setName(event.currentTarget.value),
            }}
          />
        )}
        <NutritionPlanEditor
          locale={locale}
          document={initial}
          foods={foods}
          onDocumentChange={setDocument}
          enableFoodPicker
        />
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button
          loading={busy}
          variant={isTemplate ? 'primary' : 'secondary'}
          disabled={status === 'stale' || (!isTemplate && !dirty)}
          onClick={() => void write(isTemplate ? 'template' : 'draft')}
        >
          {
            m[
              isTemplate
                ? 'staff.clientDetails.saveTemplate'
                : 'planner.saveAsDraft'
            ]
          }
        </Button>
        {!isTemplate && (
          <Button
            loading={busy}
            disabled={
              status === 'stale' ||
              dirty ||
              !(
                (document.meals?.length ?? 0) ||
                document.days?.some((day) => day.meals.length)
              )
            }
            onClick={() => void write('publish')}
          >
            {m['planner.readyPublish']}
          </Button>
        )}
        {status === 'stale' && (
          <Button variant="secondary" onClick={() => window.location.reload()}>
            {m['forms.reloadDraft']}
          </Button>
        )}
      </div>
      {(status === 'failure' || status === 'stale') && (
        <p role="alert">
          {m[status === 'stale' ? 'forms.conflictBody' : 'forms.saveFailed']}
        </p>
      )}
      {status === 'success' && !dirty && (
        <ToastSave state="success" successText={m['toast.success']} />
      )}
    </section>
  );
}
