import { beforeEach, expect, it, vi } from 'vitest';
import { saveBrandingDraftAction } from '../../app/(dashboard)/branding/actions';
import { BrandingServiceError } from '../../lib/branding/service';
import { BrandingValidationError } from '../../lib/branding/validation';

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  authorize: vi.fn(),
  createBrandingService: vi.fn(),
  createSessionClient: vi.fn(),
  saveDraft: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('../../lib/auth/actor', () => ({
  requireActor: mocks.requireActor,
}));
vi.mock('../../lib/auth/authorize', () => ({ authorize: mocks.authorize }));
vi.mock('../../lib/branding/service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../lib/branding/service')>();
  return {
    ...actual,
    createBrandingService: mocks.createBrandingService,
  };
});
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.createSessionClient,
}));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireActor.mockResolvedValue({ userId: 'user-1', role: 'owner' });
  mocks.authorize.mockReturnValue(true);
  mocks.createSessionClient.mockResolvedValue({});
  mocks.createBrandingService.mockReturnValue({
    saveDraft: mocks.saveDraft,
  });
  mocks.saveDraft.mockResolvedValue({ revision: 4 });
});

const draft = ({ ar = '', en = '' } = {}) => ({
  workspaceId: 'workspace-1',
  expectedRevision: 3,
  nameAr: 'اسم المساحة',
  nameEn: 'Workspace name',
  color: '#123456',
  bannerAltAr: ar,
  bannerAltEn: en,
});

it.each([
  {
    label: 'Arabic only',
    ar: '  وصف اللافتة  ',
    en: '',
    expected: { ar: 'وصف اللافتة', en: '' },
  },
  {
    label: 'English only',
    ar: '',
    en: '  Banner description  ',
    expected: { ar: '', en: 'Banner description' },
  },
  {
    label: 'both locales',
    ar: '  وصف اللافتة  ',
    en: '  Banner description  ',
    expected: { ar: 'وصف اللافتة', en: 'Banner description' },
  },
])(
  'forwards trimmed $label banner alt text with the existing revision',
  async ({ ar, en, expected }) => {
    await expect(saveBrandingDraftAction(draft({ ar, en }))).resolves.toEqual({
      ok: true,
      status: 'saved',
      revision: 4,
    });

    expect(mocks.saveDraft).toHaveBeenCalledWith({
      actor: { id: 'user-1', role: 'owner' },
      workspaceId: 'workspace-1',
      expectedRevision: 3,
      fields: {
        names: { ar: 'اسم المساحة', en: 'Workspace name' },
        color: '#123456',
        bannerAltText: expected,
      },
    });
  },
);

it('clearing both banner alt fields clears saved alt text', async () => {
  await saveBrandingDraftAction(draft());

  expect(mocks.saveDraft).toHaveBeenCalledWith(
    expect.objectContaining({
      expectedRevision: 3,
      fields: {
        names: { ar: 'اسم المساحة', en: 'Workspace name' },
        color: '#123456',
        bannerAltText: { ar: '', en: '' },
      },
    }),
  );
});

it.each([
  ['stale', new BrandingServiceError('Draft is stale', 'stale_revision')],
  ['invalid', new BrandingValidationError('Branding fields are invalid')],
  ['unavailable', new Error('down')],
])('answers %s and never throws', async (code, error) => {
  mocks.saveDraft.mockRejectedValue(error);
  await expect(saveBrandingDraftAction(draft())).resolves.toEqual({
    ok: false,
    code,
  });
});

it('writes nothing for somebody who may not manage the branding', async () => {
  mocks.authorize.mockReturnValue(false);
  await expect(saveBrandingDraftAction(draft())).resolves.toEqual({
    ok: false,
    code: 'unavailable',
  });
  expect(mocks.saveDraft).not.toHaveBeenCalled();
});
