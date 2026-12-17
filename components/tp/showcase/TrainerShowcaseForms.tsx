'use client';

import { useCallback, useMemo, useRef } from 'react';
import { createMockFormsStaffAdapter } from '../../../lib/forms/mock-staff-adapter';
import type { DeliveryRuleInput } from '../../../lib/forms/studio-delivery';
import { useShellCopy } from '../../shell/wo/hooks';
import { FormsStudio } from '../forms-studio/FormsStudio';

/** Synthetic Forms Studio over the in-memory forms adapter (no server, no real data). */
export function TrainerShowcaseForms() {
  const { locale } = useShellCopy();
  const adapter = useMemo(() => createMockFormsStaffAdapter(), []);
  // Synthetic sending rules so the Sending views have something to show.
  const rules = useRef<DeliveryRuleInput[]>([]);
  const readSendingRules = useCallback(
    async () => ({
      status: 'ok' as const,
      rules: {
        schedulerActive: false,
        approvedClients: [],
        policies: rules.current.map((rule) => ({
          formId: rule.formId,
          versionNumber: rule.versionNumber,
          audienceKind: rule.audience,
          specificClientIds: rule.clientIds,
          triggerKind: rule.trigger,
          timing: { deadlineDays: rule.deadlineDays },
          stopConditions: {},
          configuredAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        })),
      },
    }),
    [],
  );
  const configureDelivery = useCallback(async (input: DeliveryRuleInput) => {
    rules.current = [
      ...rules.current.filter((rule) => rule.formId !== input.formId),
      input,
    ];
    return 'configured' as const;
  }, []);
  const readWeekly = useCallback(
    async () => ({ status: 'ok' as const, current: null, forms: [] }),
    [],
  );
  return (
    <FormsStudio
      locale={locale}
      role="trainer"
      workspaceId="00000000-0000-4000-8000-0000000000a1"
      basePath="/showcase/trainer/forms"
      adapter={adapter}
      readSendingRules={readSendingRules}
      configureDelivery={configureDelivery}
      readWeekly={readWeekly}
    />
  );
}
