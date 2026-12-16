import { describe, expect, it } from 'vitest';
import { parseManualClientRequest } from '../../lib/client-accounts/manual-create-contract';

const fields = {
  name: 'Manual Client Three',
  dateOfBirth: '1990-04-12',
  username: 'manual_client',
  telegramUsername: '',
  email: 'manual@example.test',
  phone: '+201012345678',
  password: 'Manual9!SyntheticPassword',
};

describe('manual Add Client input contract', () => {
  it('accepts all standard signup fields and an exact ordered F10 schedule', () => {
    expect(
      parseManualClientRequest({
        workspaceId: '7dff593a-070e-493d-9ddf-3e5be228c256',
        packageVersionId: '41cbdc17-f088-45e9-acdf-eb007b6121a1',
        fields,
        installments: [
          { seq: 1, amountMinor: '400', dueOffsetDays: 0 },
          { seq: 2, amountMinor: '800', dueOffsetDays: 30 },
        ],
      }),
    ).toEqual({
      workspaceId: '7dff593a-070e-493d-9ddf-3e5be228c256',
      packageVersionId: '41cbdc17-f088-45e9-acdf-eb007b6121a1',
      fields,
      installments: [
        { seq: 1, amountMinor: '400', dueOffsetDays: 0 },
        { seq: 2, amountMinor: '800', dueOffsetDays: 30 },
      ],
    });
  });

  it('rejects missing or additional signup fields and malformed installment terms', () => {
    expect(
      parseManualClientRequest({
        workspaceId: '7dff593a-070e-493d-9ddf-3e5be228c256',
        packageVersionId: '41cbdc17-f088-45e9-acdf-eb007b6121a1',
        fields: { ...fields, password: undefined },
        installments: null,
      }),
    ).toBeNull();
    expect(
      parseManualClientRequest({
        workspaceId: '7dff593a-070e-493d-9ddf-3e5be228c256',
        packageVersionId: '41cbdc17-f088-45e9-acdf-eb007b6121a1',
        fields: { ...fields, unexpected: 'value' },
        installments: null,
      }),
    ).toBeNull();
    expect(
      parseManualClientRequest({
        workspaceId: '7dff593a-070e-493d-9ddf-3e5be228c256',
        packageVersionId: '41cbdc17-f088-45e9-acdf-eb007b6121a1',
        fields,
        installments: [
          { seq: 1, amountMinor: '400', dueOffsetDays: 0 },
          { seq: 3, amountMinor: '800', dueOffsetDays: 30 },
        ],
      }),
    ).toBeNull();
  });
});
