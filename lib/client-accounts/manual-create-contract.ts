import { isUuid } from '../packages/validation';
import {
  exactKeys,
  parseSchedule,
  type Installment,
} from '../registration-links/validation';
import { signupFields, type SignupFields } from './validation';

export type ManualClientRequest = {
  workspaceId: string;
  packageVersionId: string;
  fields: SignupFields;
  installments: Installment[] | null;
};

export function parseManualClientRequest(
  value: unknown,
): ManualClientRequest | null {
  if (
    !exactKeys(value, [
      'workspaceId',
      'packageVersionId',
      'fields',
      'installments',
    ]) ||
    !isUuid(value.workspaceId) ||
    !isUuid(value.packageVersionId)
  )
    return null;
  const fields = signupFields(value.fields);
  const installments = parseSchedule(value.installments);
  if (!fields || installments === undefined) return null;
  return {
    workspaceId: value.workspaceId,
    packageVersionId: value.packageVersionId,
    fields,
    installments,
  };
}
