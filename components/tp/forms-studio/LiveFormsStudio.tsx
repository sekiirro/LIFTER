'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import type { DeliveryRuleInput } from '../../../lib/forms/studio-delivery';
import type {
  FormsStaffAdapter,
  FormsWorkspaceBrandSource,
} from '../../../lib/forms/staff-contracts';
import { FormsStudio, type FormsStudioProps } from './FormsStudio';

const loadFormActions = () => import('../../../app/(app)/forms/actions');

/** Live wiring of the shared Forms Studio to the authenticated server actions, for every staff role. */
export function LiveFormsStudio({
  locale,
  role,
  workspaceId,
  workspaces,
  basePath,
}: Pick<
  FormsStudioProps,
  'locale' | 'role' | 'workspaceId' | 'workspaces' | 'basePath'
>) {
  const adapter = useMemo<FormsStaffAdapter>(
    () => ({
      load: async () => (await loadFormActions()).formsStaffLoad(workspaceId),
      saveDraft: (_r, form, requestId) =>
        loadFormActions().then((actions) =>
          actions.formsStaffSaveDraft(workspaceId, form, requestId),
        ),
      publish: (_r, formId, requestId) =>
        loadFormActions().then((actions) =>
          actions.formsStaffPublish(workspaceId, formId, requestId),
        ),
      retire: (_r, formId, requestId) =>
        loadFormActions().then((actions) =>
          actions.formsStaffRetire(workspaceId, formId, requestId),
        ),
      copy: (_r, formId, requestId) =>
        loadFormActions().then((actions) =>
          actions.formsStaffCopy(workspaceId, formId, requestId),
        ),
      selectDefaultOnboardingForm: (_r, formId) =>
        loadFormActions().then((actions) =>
          actions.formsStaffSelectDefault(workspaceId, formId),
        ),
    }),
    [workspaceId],
  );
  const brandSource = useMemo<FormsWorkspaceBrandSource>(
    () => ({
      resolvePublishedColor: async (id) =>
        (await loadFormActions()).formsStaffPublishedColor(id),
    }),
    [],
  );
  const readSendingRules = useCallback(
    async () => (await loadFormActions()).formsSendingRulesRead(workspaceId),
    [workspaceId],
  );
  const configureDelivery = useCallback(
    async (input: DeliveryRuleInput) =>
      (await loadFormActions()).formsConfigureDelivery(workspaceId, input),
    [workspaceId],
  );
  const removeDelivery = useCallback(
    (formId: string, scope?: 'all' | 'draft_only') =>
      loadFormActions().then((actions) =>
        actions.formsRemoveDelivery(workspaceId, formId, scope),
      ),
    [workspaceId],
  );
  const readWeekly = useCallback(
    async () => (await loadFormActions()).formsWeeklyConfiguration(workspaceId),
    [workspaceId],
  );
  const readVersions = useCallback(
    (formId: string, version?: number) =>
      loadFormActions().then((actions) =>
        actions.formsReadVersions(workspaceId, formId, version),
      ),
    [workspaceId],
  );
  const tab = useSearchParams()?.get('tab');
  return (
    <FormsStudio
      locale={locale}
      role={role}
      workspaceId={workspaceId}
      workspaces={workspaces}
      basePath={basePath}
      initialTab={
        tab === 'rules'
          ? 'rules'
          : tab === 'master' && role === 'po'
            ? 'master'
            : 'templates'
      }
      adapter={adapter}
      brandSource={brandSource}
      readSendingRules={readSendingRules}
      configureDelivery={configureDelivery}
      removeDelivery={removeDelivery}
      readWeekly={readWeekly}
      configureWeekly={async (input) =>
        (await loadFormActions()).formsConfigureWeekly(workspaceId, input)
      }
      readVersions={readVersions}
    />
  );
}
