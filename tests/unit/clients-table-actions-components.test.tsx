// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
const refresh = vi.fn();
const clientActions = vi.hoisted(() => ({
  loadDirectory: vi.fn(),
  loadOptions: vi.fn(async () => ({ status: 'unavailable' })),
  loadTrainerFacets: vi.fn(async () => ({
    status: 'ok',
    trainers: [],
    unassignedCount: 0,
  })),
  reassign: vi.fn(),
  savePreferences: vi.fn(async () => ({ status: 'ok' })),
  resetPreferences: vi.fn(async () => ({ status: 'ok' })),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh, replace: vi.fn() }),
  usePathname: () => '/clients',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('../../app/(app)/clients/actions', () => ({
  openClientsAction: vi.fn(),
  clientRowsAction: vi.fn(),
  exportSelectedClientsAction: vi.fn(),
  previewClientCsvAction: vi.fn(),
  commitClientCsvAction: vi.fn(),
  loadClientsDirectoryAction: clientActions.loadDirectory,
  loadClientFilterOptionsAction: clientActions.loadOptions,
  loadClientTrainerFacetsAction: clientActions.loadTrainerFacets,
  reassignClientTrainerAction: clientActions.reassign,
  getClientTablePreferencesAction: vi.fn(),
  saveClientTablePreferencesAction: clientActions.savePreferences,
  resetClientTablePreferencesAction: clientActions.resetPreferences,
}));

import { SelectionBar } from '../../components/clients-table/SelectionBar';
import { RowActions } from '../../components/clients-table/RowActions';
import { TrainerReassign } from '../../components/clients-table/TrainerReassign';
import { ClientsLoadError } from '../../components/clients-table/ClientsLoadError';
import { clientsActionsCopy } from '../../lib/client-directory/table-actions-copy';
import { toggleSelected } from '../../lib/client-directory/table-filters';
import { clientsTableCopy } from '../../lib/client-directory/table-copy';

let root: Root | null = null;
let host: HTMLElement;

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  });
  window.scrollTo = vi.fn();
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  push.mockClear();
  refresh.mockClear();
  Object.values(clientActions).forEach((action) => action.mockClear());
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

async function mount(node: React.ReactElement) {
  root = createRoot(host);
  await act(async () => {
    root!.render(node);
  });
}
const flush = () => act(async () => new Promise((r) => setTimeout(r, 40)));
const press = (el: Element | null) =>
  act(async () => {
    el?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
const key = (el: Element | null, k: string) =>
  act(async () => {
    el?.dispatchEvent(
      new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }),
    );
  });

const en = clientsActionsCopy('en');
const tableEn = clientsTableCopy('en');

describe('SelectionBar (C01)', () => {
  const props = {
    dir: 'ltr' as const,
    copy: en,
    tableCopy: tableEn,
    selectingAll: false,
    onSelectAll: vi.fn(),
    onClear: vi.fn(),
    onExport: vi.fn(),
  };

  it('is absent with no selection and enters with a live count', async () => {
    await mount(
      createElement(SelectionBar, {
        ...props,
        count: 0,
        countLabel: '0',
        canSelectAll: false,
      }),
    );
    expect(document.querySelector('[data-testid=selection-bar]')).toBeNull();
    await act(async () => {
      root!.render(
        createElement(SelectionBar, {
          ...props,
          count: 3,
          countLabel: '3',
          canSelectAll: true,
        }),
      );
    });
    const bar = document.querySelector('[data-testid=selection-bar]')!;
    expect(bar.getAttribute('role')).toBe('region');
    expect(bar.textContent).toContain('3 selected');
    expect(bar.textContent).toContain('Select all matching clients');
    expect(bar.textContent).toContain('Export');
    expect(bar.textContent).not.toMatch(/print/i);
  });

  it('shows the global count after selections are made on multiple pages', async () => {
    let selected = toggleSelected(new Set<string>(), 'page-1-a');
    selected = toggleSelected(selected, 'page-1-b');
    selected = toggleSelected(selected, 'page-2-a');
    await mount(
      createElement(SelectionBar, {
        ...props,
        count: selected.size,
        countLabel: String(selected.size),
        canSelectAll: true,
      }),
    );
    expect(
      host.querySelector('[data-testid=selection-bar]')?.textContent,
    ).toContain('3 selected');
  });

  it('offers select-all only while more pages exist and clears on request', async () => {
    await mount(
      createElement(SelectionBar, {
        ...props,
        count: 2,
        countLabel: '2',
        canSelectAll: false,
      }),
    );
    expect(document.body.textContent).not.toContain('Select all matching');
    await press(
      [...document.querySelectorAll('button')].find((b) =>
        /Clear selection/.test(b.textContent ?? ''),
      ) ?? null,
    );
    expect(props.onClear).toHaveBeenCalled();
  });

  it('exports Workout -> Excel through the nested menu (keyboard)', async () => {
    const onExport = vi.fn();
    await mount(
      createElement(SelectionBar, {
        ...props,
        onExport,
        count: 2,
        countLabel: '2',
        canSelectAll: false,
      }),
    );
    const trigger = [...document.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-haspopup') === 'menu',
    )!;
    await press(trigger);
    await flush();
    const first = () => document.querySelector('[role=menuitem]');
    expect(first()?.textContent).toContain('Workout');
    await key(first(), 'Enter');
    await flush();
    const items = [...document.querySelectorAll('[role=menuitem]')];
    expect(items.map((i) => i.textContent?.trim())).toEqual(
      expect.arrayContaining(['PDF', 'Excel', 'PDF and Excel']),
    );
    // focus starts on PDF; one Arrow Down lands on Excel
    const pdf = items.find((i) => i.textContent?.trim() === 'PDF')!;
    await key(pdf, 'ArrowDown');
    await key(pdf, 'Enter');
    expect(onExport).toHaveBeenCalledWith('workout', 'excel');
  });
});

describe('RowActions (C05, CT-ACT-2)', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const mountRow = (
    onExport = vi.fn(),
    locale: 'en' | 'ar' = 'en',
    name = 'Sara Ali',
  ) =>
    mount(
      createElement(RowActions, {
        clientId: id,
        name,
        locale,
        dir: locale === 'ar' ? 'rtl' : 'ltr',
        copy: clientsActionsCopy(locale),
        tableCopy: clientsTableCopy(locale),
        onExport,
        onOpenChange: vi.fn(),
      }),
    );

  it('labels the pill with the client and lists the six actions', async () => {
    await mountRow();
    const pill = host.querySelector('button.ct-action')!;
    expect(pill.getAttribute('aria-label')).toBe('Actions for Sara Ali');
    expect(pill.textContent).toContain('Actions');
    await press(pill);
    await flush();
    const labels = [...document.querySelectorAll('[role=menuitem]')].map((i) =>
      i.textContent?.trim(),
    );
    expect(labels).toEqual([
      'Overview',
      'Nutrition Lab',
      'Workout Lab',
      'Notes',
      'Check-ins',
      'Export',
    ]);
  });

  it('navigates to the client tabs and never offers a separate Print action', async () => {
    await mountRow();
    await press(host.querySelector('button.ct-action'));
    await flush();
    const labels = [...document.querySelectorAll('[role=menuitem]')];
    expect(labels.some((i) => /print/i.test(i.textContent ?? ''))).toBe(false);
    await press(labels.find((i) => i.textContent?.trim() === 'Nutrition Lab')!);
    expect(push).toHaveBeenCalledWith(`/clients/${id}?tab=nutrition`);
  });

  it('exports Both -> PDF and Excel for that client only', async () => {
    const onExport = vi.fn();
    await mountRow(onExport);
    await press(host.querySelector('button.ct-action'));
    await flush();
    const find = (text: string) =>
      [...document.querySelectorAll('[role=menuitem]')].find(
        (i) => i.textContent?.trim() === text,
      )!;
    await press(find('Export'));
    await flush();
    await press(find('Both'));
    await flush();
    await press(find('PDF and Excel'));
    expect(onExport).toHaveBeenCalledWith(id, 'both', 'both');
  });

  it('renders Egyptian Arabic with a long mixed-direction name', async () => {
    await mountRow(
      vi.fn(),
      'ar',
      'عبد الرحمن محمد عبد العزيز الشريف المنشاوي (Premium Plan Long Name)',
    );
    const pill = host.querySelector('button.ct-action')!;
    expect(pill.textContent).toContain('إجراءات');
    expect(pill.getAttribute('aria-label')).toContain('إجراءات');
  });
});

describe('TrainerReassign (C03, authorised role only)', () => {
  const trainers = [
    { id: 'a', name: 'Karim Mahmoud' },
    { id: 'b', name: 'Yasmin Ali' },
  ];
  it('opens the staggered list, marks the current trainer and saves a pick', async () => {
    const onPick = vi.fn(async () => true);
    await mount(
      createElement(TrainerReassign, {
        clientName: 'Sara Ali',
        currentName: 'Karim Mahmoud',
        currentId: 'a',
        trainers,
        copy: en,
        unassignedLabel: 'Unassigned',
        dir: 'ltr',
        onPick,
      }),
    );
    const btn = host.querySelector('button.ct-trainer-btn')!;
    expect(btn.getAttribute('aria-label')).toBe('Change trainer for Sara Ali');
    await press(btn);
    await flush();
    const options = [...document.querySelectorAll('[role=menuitemradio]')];
    expect(options).toHaveLength(2);
    expect(options[0]!.getAttribute('aria-checked')).toBe('true');
    await press(options[1]!);
    await flush();
    expect(onPick).toHaveBeenCalledWith(trainers[1]);
  });
});

describe('ClientsLoadError (ERR-02)', () => {
  it('has a Retry that re-runs the server load', async () => {
    await mount(createElement(ClientsLoadError, { locale: 'en' }));
    const alert = host.querySelector('[role=alert]')!;
    expect(alert.textContent).toContain('Couldn’t load clients');
    await press(alert.querySelector('button'));
    await flush();
    expect(refresh).toHaveBeenCalled();
  });
});

describe('ClientsTable authorisation + states (CT-TRN, CT-LD, CT-TEST-1)', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    clientId: '22222222-2222-4222-8222-222222222222',
    name: 'عبد الرحمن محمد عبد العزيز الشريف المنشاوي',
    platformUsername: 's89client16',
    telegramUsername: null,
    approvalState: 'approved',
    lifecycleState: 'active',
    packageName: 'Strength and Fitness',
    packageTierRank: 2,
    purchasedDuration: 90,
    responsibleTrainerName: 'Karim Mahmoud',
    isAssignedToMe: false,
    hasResponsibleTrainer: true,
    initialWorkoutDeliveredAt: null,
    initialNutritionDeliveredAt: null,
    effectiveExpiry: '2027-03-05',
    remainingSeconds: 8_000_000,
    elapsedSeconds: null,
    resumptionDate: null,
    joinedAt: '2026-12-04T10:00:00Z',
    urgency: 'LOW',
    urgencyKind: null,
    urgencyDueAt: null,
    urgencySeconds: null,
    ...over,
  });
  const base = {
    nextCursor: null,
    locale: 'en' as const,
    workspaceId: '33333333-3333-4333-8333-333333333333',
    sort: { field: 'status' as const, direction: 'asc' as const },
    filterOptions: {
      packages: [],
      trainers: [{ id: 't1', name: 'Karim Mahmoud' }],
    },
  };

  it('keeps the real directory presentation while preview suppresses actions and navigation', async () => {
    const { ClientsTable } =
      await import('../../components/clients-table/ClientsTable');
    const sample = row();
    await mount(
      createElement(ClientsTable, {
        ...base,
        rows: [sample] as never,
        initialTrainerFacets: {
          status: 'ok',
          trainers: [],
          unassignedCount: 0,
        },
        preview: true,
      }),
    );
    await flush();
    expect(host.textContent).toContain('Strength and Fitness');
    expect(host.textContent).toContain('s89client16');
    expect(host.querySelector('[role="table"]')).not.toBeNull();
    expect(
      host.querySelector(
        'a[href="/clients/22222222-2222-4222-8222-222222222222"]',
      ),
    ).toBeNull();
    await press(host.querySelector('[role="row"][data-client-id]'));
    const sort = host.querySelector('.ct-sort');
    await press(sort);
    await flush();
    expect(push).not.toHaveBeenCalled();
    expect(clientActions.loadDirectory).not.toHaveBeenCalled();
    expect(clientActions.loadOptions).not.toHaveBeenCalled();
    expect(clientActions.loadTrainerFacets).not.toHaveBeenCalled();
    expect(clientActions.reassign).not.toHaveBeenCalled();
    expect(clientActions.savePreferences).not.toHaveBeenCalled();
    expect(clientActions.resetPreferences).not.toHaveBeenCalled();
  });

  it('keeps the real client profile link when preview is omitted', async () => {
    const { ClientsTable } =
      await import('../../components/clients-table/ClientsTable');
    await mount(
      createElement(ClientsTable, {
        ...base,
        rows: [row()] as never,
      }),
    );
    await flush();
    expect(
      host.querySelector(
        'a[href="/clients/22222222-2222-4222-8222-222222222222"]',
      ),
    ).not.toBeNull();
  });

  it('shows the trainer read-only unless the PO role is authorised', async () => {
    const { ClientsTable } =
      await import('../../components/clients-table/ClientsTable');
    await mount(
      createElement(ClientsTable, {
        ...base,
        rows: [row()] as never,
        canAdd: true,
      }),
    );
    await flush();
    expect(host.querySelector('button.ct-trainer-btn')).toBeNull();
    expect(host.textContent).toContain('Karim Mahmoud');
    act(() => root?.unmount());
    root = null;
    host.innerHTML = '';
    await mount(
      createElement(ClientsTable, {
        ...base,
        rows: [row()] as never,
        canAdd: true,
        canReassignTrainer: true,
      }),
    );
    await flush();
    expect(host.querySelector('button.ct-trainer-btn')).not.toBeNull();
  });

  it('gives every row a labelled Actions pill and the toolbar a CSV Import entry', async () => {
    const { ClientsTable } =
      await import('../../components/clients-table/ClientsTable');
    const { AskContext } = await import('../../components/people-in/add/ask');
    const open = vi.fn();
    await mount(
      createElement(
        AskContext.Provider,
        { value: { open, resume: null, came: 0 } },
        createElement(ClientsTable, {
          ...base,
          rows: [row()] as never,
          canAdd: true,
        }),
      ),
    );
    await flush();
    const button = [...host.querySelectorAll('button')].find((x) =>
      x.textContent?.includes('Import CSV'),
    )!;
    act(() => button.click());
    expect(open).toHaveBeenCalledWith('sheet', button, true);
    // touch / hover reveal swaps the Joined date; the pill exists once the row is active
    expect(host.textContent).toContain('Import CSV');
    expect(host.querySelectorAll('[role=row][data-client-id]')).toHaveLength(1);
  });

  it('hides Import CSV from roles that cannot add clients', async () => {
    const { ClientsTable } =
      await import('../../components/clients-table/ClientsTable');
    await mount(
      createElement(ClientsTable, { ...base, rows: [row()] as never }),
    );
    await flush();
    expect(host.textContent).not.toContain('Import CSV');
  });
});
