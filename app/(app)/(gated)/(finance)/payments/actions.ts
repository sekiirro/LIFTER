'use server';

import type {
  WorkspacePaymentsLedgerPageInput,
  WorkspacePaymentsLedgerPageResult,
} from '../../../../../lib/registration-approval/read';

export async function readPaymentsPageAction(
  input: WorkspacePaymentsLedgerPageInput,
): Promise<WorkspacePaymentsLedgerPageResult | null> {
  const { readWorkspacePaymentsLedgerPage } =
    await import('../../../../../lib/registration-approval/read');
  return readWorkspacePaymentsLedgerPage(input);
}
