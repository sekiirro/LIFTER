import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { s93P19wAr } from '../../lib/i18n/messages/s93-p19w.ar';
import { s93P19wEn } from '../../lib/i18n/messages/s93-p19w.en';

const read = (path: string) => readFileSync(path, 'utf8');

describe('UI-1 overlay layering (F02-002)', () => {
  it('floating layers use the shared popover layer above every modal scrim', () => {
    const css = read('app/globals.css');
    const layer = Number(/--z-popover:\s*(\d+)/.exec(css)?.[1]);
    expect(layer).toBeGreaterThan(100);
    for (const file of [
      'components/ui/Select.tsx',
      'components/ds/Overlays.tsx',
    ])
      expect(read(file)).toContain('z-[var(--z-popover)]');
    expect(read('components/ui/Select.tsx')).not.toMatch(/z-50/);
  });
});

describe('UI-1 Arabic copy', () => {
  it('uses الاستمارات, never الفورمز/فورم, for form navigation and copy', () => {
    for (const file of [
      'components/tp/forms-studio/studio-copy.ts',
      'lib/client-portal/copy.ts',
      'lib/platform-owner/features.ts',
      'lib/trainer-portal/copy.ts',
      'lib/i18n/messages/ar.ts',
    ])
      expect(read(file), file).not.toMatch(/الفورمز|فورمات|فورم(?! الدخول)/);
    expect(read('components/tp/forms-studio/studio-copy.ts')).toContain(
      'دوّر في الاستمارات',
    );
    expect(read('components/tp/forms-studio/studio-copy.ts')).toContain(
      'الاستمارات ماتحمّلتش',
    );
  });
  it('uses Western digits in approvals studio copy', () => {
    expect(read('components/approvals/studio/copy.ts')).not.toMatch(/[٠-٩۰-۹]/);
  });
  it('phone placeholder is an example number, per-field duplicate copy exists', () => {
    expect(s93P19wEn['s93.add.phonePlaceholder']).toBe('e.g. 010 1234 5678');
    expect(s93P19wAr['s93.add.phonePlaceholder']).toContain('010 1234 5678');
    for (const key of [
      'dupPhone',
      'dupEmail',
      'dupUsername',
      'dupGeneric',
    ] as const) {
      expect(s93P19wEn[`s93.add.${key}`]).toBeTruthy();
      expect(s93P19wAr[`s93.add.${key}`]).toBeTruthy();
    }
  });
});

describe('UI-1 duplicate mapping (ARCH-002)', () => {
  it('returns the colliding field when the database names it', async () => {
    vi.resetModules();
    vi.doMock('server-only', () => ({}));
    const rpc = vi.fn();
    vi.doMock('../../lib/auth/actor', () => ({
      getActor: async () => ({
        role: 'platform_owner',
        activeWorkspaceIds: [],
      }),
    }));
    vi.doMock('../../lib/client-accounts/phone', () => ({
      normalizePhone: (value: unknown) => value,
    }));
    vi.doMock('../../lib/client-accounts/manual-create-contract', () => ({
      parseManualClientRequest: (value: { workspaceId: string }) => ({
        workspaceId: value.workspaceId,
        packageVersionId: 'p',
        fields: {},
      }),
    }));
    vi.doMock('../../lib/auth/authorize', () => ({ authorize: () => true }));
    vi.doMock('../../lib/supabase/server', () => ({
      createSessionClient: async () => ({ rpc }),
    }));
    const { createManualClient } =
      await import('../../lib/client-accounts/manual-create');
    const input = {
      workspaceId: '7dff593a-070e-493d-9ddf-3e5be228c256',
      packageVersionId: '41cbdc17-f088-45e9-acdf-eb007b6121a1',
      fields: {
        name: 'Manual Client',
        dateOfBirth: '1990-04-12',
        username: 'manual_client',
        telegramUsername: '',
        email: 'manual@example.test',
        phone: '+201012345678',
        password: 'Manual9!SyntheticPassword',
      },
    };
    rpc.mockResolvedValueOnce({
      data: { status: 'duplicate', field: 'email' },
      error: null,
    });
    expect(await createManualClient(input)).toEqual({
      status: 'duplicate',
      field: 'email',
    });
    rpc.mockResolvedValueOnce({
      data: { status: 'duplicate' },
      error: null,
    });
    expect(await createManualClient(input)).toEqual({ status: 'duplicate' });
    vi.doUnmock('../../lib/auth/actor');
    vi.doUnmock('../../lib/auth/authorize');
    vi.doUnmock('../../lib/client-accounts/phone');
    vi.doUnmock('../../lib/client-accounts/manual-create-contract');
    vi.doUnmock('../../lib/supabase/server');
  });
});

describe('UI-1 accessible names (WCAG 2.5.3)', () => {
  it('check-in row name starts with the visible client name and username', () => {
    const en = read('lib/i18n/messages/s95-checkins.en.ts');
    expect(en).toContain("'{client} {username}, open check-in'");
    expect(
      read('components/workforce/checkins-board/CheckinsBoard.tsx'),
    ).toContain('username: row.username');
  });
  it('client card trigger keeps visible initials in its accessible name', () => {
    const src = read('components/client-record/ClientHeader.tsx');
    expect(src).not.toMatch(/<span aria-hidden>\{initials\}<\/span>/);
  });
  it('mobile text inputs are at least 16px', () => {
    expect(read('components/exercise-library-wo/board.module.css')).toContain(
      'font-size: max(16px, 1em);',
    );
    expect(read('components/ds/TextField.tsx')).toContain(
      'max-lg:[font-size:max(16px,var(--type-body-size))]',
    );
  });
});
