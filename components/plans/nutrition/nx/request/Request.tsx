'use client';

import { useEffect, useState } from 'react';
import { getMessages } from '../../../../../lib/i18n';
import { foodsFromEntries } from '../../../../../lib/nutrition-lab/foods';
import type { NutritionSnapshotEntry } from '../../../../../lib/plans/nutrition/macros';
import { loadLabRequestAction } from '../../../../../lib/progress-coaching/food-replacement/lab-actions';
import {
  parseLabRequestId,
  type LabRequest,
} from '../../../../../lib/progress-coaching/food-replacement/lab-request';
import { useLab, useLabStore } from '../store';
import { fromOf, MainFoodRequest } from './MainFoodRequest';
import { findRequestItem, RequestBanner } from './RequestBanner';

/** A client's request to change a food opens the lab on that food, with the same approval as before. */
export function Request() {
  const lab = useLabStore();
  const { locale, workspaceId, clientName } = lab.get().init;
  const planId = useLab((s) => s.planId);
  const doc = useLab((s) => s.history.present);
  const save = useLab((s) => s.save);
  const [request, setRequest] = useState<LabRequest | null>(null);
  /* Set only by a coach's own requests page. */
  const [own, setOwn] = useState<{
    id: string;
    from: NonNullable<ReturnType<typeof fromOf>>;
  } | null>(null);
  const [extra, setExtra] = useState<NutritionSnapshotEntry[]>([]);
  useEffect(() => {
    const requestId = parseLabRequestId(window.location.search);
    if (!requestId || !planId || lab.get().template) return;
    const from = fromOf(window.location.search);
    if (from) {
      queueMicrotask(() => setOwn({ id: requestId, from }));
      return;
    }
    let live = true;
    void loadLabRequestAction({ workspaceId, planId, requestId })
      .then((loaded) => {
        if (!live || !loaded) return;
        const found = findRequestItem(lab.get().doc, loaded.itemId);
        if (found)
          lab.set({
            day: found.slot.dayIndex,
            mealId: found.meal.id,
            cursor: found.item.id,
          });
        setRequest(loaded);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [lab, planId, workspaceId]);
  if (own && planId) return <MainFoodRequest key={own.id} {...own} />;
  if (!request || !planId) return null;
  return (
    <RequestBanner
      key={request.id}
      locale={locale}
      m={getMessages(locale)}
      workspaceId={workspaceId}
      planId={planId}
      clientName={clientName}
      request={request}
      document={doc}
      foods={[...lab.get().init.entries, ...extra]}
      draftVersion={lab.draftVersion()}
      dirty={save !== 'saved'}
      busy={save === 'saving'}
      onFoods={(found) => {
        setExtra((now) => [...now, ...found]);
        lab.learn(foodsFromEntries(found));
      }}
      onApproved={(draft) => lab.adopt(draft.document, draft.version)}
    />
  );
}
