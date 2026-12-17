'use server';

import {
  searchPayrollEmployees,
  type PayrollEmployeeSearchResult,
} from '../../../lib/workforce/payroll-search';

export async function searchPayrollEmployeesAction(input: {
  text?: string | null;
  cursor?: string | null;
}): Promise<PayrollEmployeeSearchResult> {
  return await searchPayrollEmployees({
    text: typeof input?.text === 'string' ? input.text : null,
    cursor: typeof input?.cursor === 'string' ? input.cursor : null,
  });
}
