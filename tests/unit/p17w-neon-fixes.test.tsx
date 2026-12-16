import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { bilingualExerciseOptions } from '../../lib/catalog/exercise-options';

const pushMock = vi.fn();
const refreshMock = vi.fn();
const notFoundMock = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
    replace: vi.fn(),
    refresh: refreshMock,
  }),
  notFound: () => notFoundMock(),
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => ({ value: 'en' }),
  }),
}));

const requireActorMock = vi.fn();
vi.mock('../../lib/auth/actor', () => ({
  requireActor: () => requireActorMock(),
}));

const authoringWorkspacesMock = vi.fn();
const searchMock = vi.fn();
vi.mock('../../lib/catalog/server', () => ({
  authoringWorkspaces: (...args: unknown[]) => authoringWorkspacesMock(...args),
  search: (...args: unknown[]) => searchMock(...args),
}));

const saveExerciseActionMock = vi.fn();
vi.mock('../../app/(app)/exercise-library/actions', () => ({
  saveExerciseAction: (...args: unknown[]) => saveExerciseActionMock(...args),
  searchAlternativeOptionsAction: vi.fn(),
}));

import CatalogVariationsPage from '../../app/(app)/(gated)/catalog-variations/page';
import { ExercisePrivateEditPanel } from '../../components/exercise-library/ExercisePrivateEditPanel';
import { VideoThumbnail } from '../../components/ui/VideoThumbnail';
import { WorkspaceSwitch } from '../../components/exercise-library/WorkspaceSwitch';

const WS_A = '11111111-1111-4111-8111-111111111111';
const WS_B = '22222222-2222-4222-8222-222222222222';
const EX_ID = '33333333-3333-4333-8333-333333333333';

describe('P17W Neon fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('denies Sales on /catalog-variations with notFound (P17W-05)', async () => {
    requireActorMock.mockResolvedValue({
      userId: 'u-sales',
      role: 'sales',
      activeWorkspaceIds: [WS_A],
    });
    await expect(
      CatalogVariationsPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalled();
  });

  it('rejects an unavailable requested workspace on /catalog-variations instead of switching (SOL-P17W-21)', async () => {
    requireActorMock.mockResolvedValue({
      userId: 'u-trainer',
      role: 'trainer',
      activeWorkspaceIds: [WS_A],
    });
    authoringWorkspacesMock.mockResolvedValue({
      status: 'ok',
      data: [{ id: WS_A, name: 'P9 Cairo Studio' }],
    });
    searchMock.mockResolvedValue({
      status: 'ok',
      data: [
        {
          result_id: EX_ID,
          result_payload: { name_en: 'Bench Press', name_ar: 'ضغط الصدر' },
        },
      ],
    });
    await expect(
      CatalogVariationsPage({
        searchParams: Promise.resolve({ workspace: WS_B }),
      }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalled();
  });

  it('includes both EN and AR names in bilingualExerciseOptions searchText (P17W-12)', () => {
    const options = bilingualExerciseOptions(
      [
        {
          result_id: EX_ID,
          result_payload: { name_en: 'Bench Press', name_ar: 'ضغط الصدر' },
        },
      ],
      'ar',
    );
    expect(options).toEqual([
      {
        id: EX_ID,
        label: 'ضغط الصدر',
        searchText: 'ضغط الصدر Bench Press',
      },
    ]);
  });

  it('renders ExercisePrivateEditPanel with localized Arabic labels and visible taxonomy labels (P17W-01, P17W-09, P17W-10)', () => {
    const html = renderToStaticMarkup(
      <ExercisePrivateEditPanel
        locale="ar"
        workspaceId={WS_A}
        exerciseId={EX_ID}
        expectedVersion={3}
        exercise={{
          names: { en: 'P17W test', ar: 'تمرين اختبار' },
          primaryMuscle: 'chest',
          secondaryMuscles: [],
          equipment: 'dumbbell',
          description: 'Test desc',
          notes: 'Test note',
          lifecycleState: 'active',
        }}
        equipmentCodes={['dumbbell']}
        alternatives={[]}
        nextCursor={null}
      />,
    );
    expect(html).toContain('data-testid="exercise-private-edit"');
    expect(html).toContain('جرّب تاني');
    expect(html).not.toContain('Try again');
    expect(html).toContain('<label');
  });

  it('includes visible host in VideoThumbnail accessible name and separates dir=ltr onto inner bdi (SOL-P17W-23, P17W-08)', () => {
    const html = renderToStaticMarkup(
      <VideoThumbnail
        href="https://youtube.com/watch?v=abc"
        host="youtube.com"
        label="Open video reference"
      />,
    );
    // WCAG 2.5.3: the name is the link content (sr-only label + visible host), so it contains the visible text.
    expect(html).not.toContain('aria-label=');
    expect(html).toContain(
      '<span class="sr-only">Open video reference </span>',
    );
    expect(html).toContain('end-2');
    expect(html).toContain('<bdi dir="ltr">youtube.com</bdi>');
  });

  it('renders WorkspaceSwitch with scope and workspace options (P17W-14)', () => {
    const html = renderToStaticMarkup(
      <WorkspaceSwitch
        locale="en"
        exerciseId={EX_ID}
        scope="workspace"
        workspaceId={WS_A}
        allowNone={false}
        options={[
          { id: WS_A, name: 'Cairo Studio' },
          { id: WS_B, name: 'Alex Studio' },
        ]}
      />,
    );
    expect(html).toContain('Cairo Studio');
  });
});
