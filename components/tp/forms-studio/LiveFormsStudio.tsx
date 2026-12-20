'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import {
  formsConfigureDelivery,
  formsConfigureWeekly,
  formsReadVersions,
  formsRemoveDelivery,
  formsSendingRulesRead,
  formsStaffCopy,
  formsStaffLoad,
  formsStaffPublish,
  formsStaffPublishedColor,
  formsStaffRetire,
  formsStaffSaveDraft,
  formsStaffSelectDefault,
  formsWeeklyConfiguration,
} from '../../../app/(app)/forms/actions';
import type { DeliveryRuleInput } from '../../../lib/forms/studio-delivery';
import type {
  FormsStaffAdapter,
  FormsWorkspaceBrandSource,
} from '../../../lib/forms/staff-contracts';
import { FormsStudio, type FormsStudioProps } from './FormsStudio';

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
      load: () => formsStaffLoad(workspaceId),
      saveDraft: (_r, form, requestId) =>
        formsStaffSaveDraft(workspaceId, form, requestId),
      publish: (_r, formId, requestId) =>
        formsStaffPublish(workspaceId, formId, requestId),
      retire: (_r, formId, requestId) =>
        formsStaffRetire(workspaceId, formId, requestId),
      copy: (_r, formId, requestId) =>
        formsStaffCopy(workspaceId, formId, requestId),
      selectDefaultOnboardingForm: (_r, formId) =>
        formsStaffSelectDefault(workspaceId, formId),
    }),
    [workspaceId],
  );
  const brandSource = useMemo<FormsWorkspaceBrandSource>(
    () => ({ resolvePublishedColor: (id) => formsStaffPublishedColor(id) }),
    [],
  );
  const readSendingRules = useCallback(
    () => formsSendingRulesRead(workspaceId),
    [workspaceId],
  );
  const configureDelivery = useCallback(
    (input: DeliveryRuleInput) => formsConfigureDelivery(workspaceId, input),
    [workspaceId],
  );
  const removeDelivery = useCallback(
    (formId: string, scope?: 'all' | 'draft_only') =>
      formsRemoveDelivery(workspaceId, formId, scope),
    [workspaceId],
  );
  const readWeekly = useCallback(
    () => formsWeeklyConfiguration(workspaceId),
    [workspaceId],
  );
  const readVersions = useCallback(
    (formId: string, version?: number) =>
      formsReadVersions(workspaceId, formId, version),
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
      configureWeekly={formsConfigureWeekly}
      readVersions={readVersions}
    />
  );
}
