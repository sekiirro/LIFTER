export const REGISTRATION_APPROVAL_FIELDS = [
  'workspaceId',
  'clientId',
  'requestKey',
  'expectedAmountMinor',
  'currency',
  'collectedOn',
  'paymentConfirmed',
  'reasonCode',
] as const;
export type RegistrationApprovalField =
  (typeof REGISTRATION_APPROVAL_FIELDS)[number];

export type RegistrationApprovalFailure =
  | {
      status:
        | 'not_permitted'
        | 'stale_state'
        | 'key_conflict'
        | 'capacity_reached'
        | 'missing_intake'
        | 'invalid_translation'
        | 'workspace_suspended'
        | 'unavailable';
    }
  | { status: 'invalid_input'; fields: RegistrationApprovalField[] };

export function registrationApprovalResult(
  status: RegistrationApprovalFailure['status'],
  fields?: readonly string[],
): RegistrationApprovalFailure {
  if (status !== 'invalid_input') return { status };
  const allowed = new Set<string>(REGISTRATION_APPROVAL_FIELDS);
  return {
    status,
    fields: [...new Set(fields ?? [])].filter(
      (field): field is RegistrationApprovalField => allowed.has(field),
    ),
  };
}

export function mapRegistrationApprovalError(
  error: unknown,
): RegistrationApprovalFailure {
  if (error && typeof error === 'object') {
    const candidate = error as { code?: unknown; message?: unknown };
    if (candidate.code === '42501') return { status: 'not_permitted' };
    if (candidate.code === 'P0001' && candidate.message === 'capacity_reached')
      return { status: 'capacity_reached' };
    if (candidate.code === 'P0001' && candidate.message === 'missing_intake')
      return { status: 'missing_intake' };
    if (
      candidate.code === 'P0001' &&
      candidate.message === 'invalid_translation'
    )
      return { status: 'invalid_translation' };
    if (candidate.code === '22023' && candidate.message === 'stale_state')
      return { status: 'stale_state' };
    if (candidate.code === '22023' && candidate.message === 'key_conflict')
      return { status: 'key_conflict' };
    if (candidate.code === '22023' && candidate.message === 'invalid_input')
      return registrationApprovalResult('invalid_input');
  }
  return { status: 'unavailable' };
}

/** i18n key for the notice shown when a registration decision fails (F12 reason codes). */
export function registrationApprovalNoticeKey(
  status: string,
):
  | 'registrationApproval.stale'
  | 'registrationApproval.keyConflict'
  | 'registrationApproval.capacityReached'
  | 'registrationApproval.missingIntake'
  | 'registrationApproval.invalidTranslation'
  | 'registrationApproval.notPermitted'
  | 'registrationApproval.unavailable' {
  switch (status) {
    case 'stale_state':
      return 'registrationApproval.stale';
    case 'key_conflict':
      return 'registrationApproval.keyConflict';
    case 'capacity_reached':
      return 'registrationApproval.capacityReached';
    case 'missing_intake':
      return 'registrationApproval.missingIntake';
    case 'invalid_translation':
      return 'registrationApproval.invalidTranslation';
    case 'not_permitted':
      return 'registrationApproval.notPermitted';
    default:
      return 'registrationApproval.unavailable';
  }
}
