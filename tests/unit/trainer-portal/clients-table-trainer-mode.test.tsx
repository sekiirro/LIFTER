// @vitest-environment jsdom
/**
 * TP-PO-1 R1: the Trainer Portal Clients directory IS the shared WO ClientsTable (no fork) in
 * trainer mode: all workspace clients (Decision A), a My clients scope backed by the self-only
 * Assignment filter, a marker on the trainer's own rows, and no other trainers' identities,
 * import or reassignment.
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const actions = vi.hoisted(() => ({
  load: vi.fn(),
  facets: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/clients',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('../../../app/(app)/clients/actions', () => ({
  openClientsAction: vi.fn(),
  clientRowsAction: vi.fn(),
  exportSelectedClientsAction: vi.fn(),
  previewClientCsvAction: vi.fn(),
  commitClientCsvAction: vi.fn(),
  loadClientsDirectoryAction: actions.load,
  loadClientFilterOptionsAction: vi.fn(async () => ({ status: 'unavailable' })),
  loadClientTrainerFacetsAction: actions.facets,
  reassignClientTrainerAction: vi.fn(),
  getClientTablePreferencesAction: vi.fn(),
  saveClientTablePreferencesAction: vi.fn(async () => ({ status: 'ok' })),
  resetClientTablePreferencesAction: vi.fn(async () => ({ status: 'ok' })),
}));

import { ClientsTable } from '../../../components/clients-table/ClientsTable';

const SELF = '11111111-1111-4111-8111-111111111111';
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
  actions.load.mockReset();
  actions.facets.mockReset();
  actions.load.mockResolvedValue({ status: 'ok', rows: [], nextCursor: null });
  window.history.replaceState(null, '', '/clients');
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
  await act(async () => new Promise((r) => setTimeout(r, 40)));
}
const press = (el: Element | null) =>
  act(async () => {
    el?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 400));
  });

const row = (id: string, over: Record<string, unknown> = {}) => ({
  clientId: id,
  name: `Client ${id.slice(0, 4)}`,
  platformUsername: `user${id.slice(0, 4)}`,
  telegramUsername: null,
  approvalState: 'approved',
  lifecycleState: 'active',
  packageName: 'Strength',
  packageTierRank: 1,
  purchasedDuration: 90,
  responsibleTrainerName: null,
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
const MINE = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const base = {
  nextCursor: null,
  workspaceId: '44444444-4444-4444-8444-444444444444',
  sort: { field: 'status' as const, direction: 'asc' as const },
  filterOptions: { packages: [], trainers: [] },
  viewer: { role: 'trainer' as const, userId: SELF },
};

describe('Trainer Clients = shared ClientsTable, trainer mode (TP-PO-1 R1)', () => {
  it('renders the shared table engine (same row/toolbar markup as the WO table)', async () => {
    await mount(
      createElement(ClientsTable, {
        ...base,
        locale: 'en',
        rows: [row(MINE, { isAssignedToMe: true }), row(OTHER)] as never,
      }),
    );
    expect(
      host.querySelector('[data-testid="client-directory-results"]'),
    ).not.toBeNull();
    expect(host.querySelectorAll('[role=row][data-client-id]')).toHaveLength(2);
    expect(host.querySelector('[data-testid="clients-scope"]')).not.toBeNull();
  });

  it('marks only the trainer’s own clients and never shows another trainer’s identity', async () => {
    await mount(
      createElement(ClientsTable, {
        ...base,
        locale: 'en',
        rows: [
          row(MINE, { isAssignedToMe: true }),
          // Defence in depth: even if a name leaked into the row, trainer mode never renders it.
          row(OTHER, { responsibleTrainerName: 'Other Coach' }),
        ] as never,
      }),
    );
    const mine = host.querySelector(`[data-client-id="${MINE}"]`);
    const other = host.querySelector(`[data-client-id="${OTHER}"]`);
    expect(mine?.getAttribute('data-mine')).toBe('true');
    expect(mine?.querySelector('.ct-mine')?.textContent).toBe('You');
    expect(other?.hasAttribute('data-mine')).toBe(false);
    expect(other?.querySelector('.ct-mine')).toBeNull();
    expect(host.textContent).not.toContain('Other Coach');
    expect(host.querySelector('button.ct-trainer-btn')).toBeNull();
    expect(host.textContent).toContain('Coach');
  });

  it('offers no import, no reassignment and never loads the workspace trainer list', async () => {
    await mount(
      createElement(ClientsTable, {
        ...base,
        locale: 'en',
        canAdd: false,
        rows: [row(MINE, { isAssignedToMe: true })] as never,
      }),
    );
    expect(host.textContent).not.toContain('Import CSV');
    expect(actions.facets).not.toHaveBeenCalled();
  });

  it('switches between My clients and All clients through the self-only Assignment filter', async () => {
    await mount(
      createElement(ClientsTable, {
        ...base,
        locale: 'en',
        initialMine: true,
        rows: [row(MINE, { isAssignedToMe: true })] as never,
      }),
    );
    const [all, mine] = Array.from(
      host.querySelectorAll('[data-testid="clients-scope"] button'),
    );
    expect(mine?.getAttribute('aria-pressed')).toBe('true');
    expect(all?.getAttribute('aria-pressed')).toBe('false');

    await press(all!);
    expect(all?.getAttribute('aria-pressed')).toBe('true');
    const allRequest = actions.load.mock.calls.at(-1)?.[0] as {
      filters: { trainerIds?: string[] };
      workspaceId: string;
    };
    expect(allRequest.workspaceId).toBe(base.workspaceId);
    expect(allRequest.filters.trainerIds ?? []).toEqual([]);
    expect(window.location.search).toContain('scope=all');

    await press(mine!);
    const mineRequest = actions.load.mock.calls.at(-1)?.[0] as {
      filters: { trainerIds?: string[] };
    };
    expect(mineRequest.filters.trainerIds).toEqual([SELF]);
    expect(window.location.search).not.toContain('scope=all');
  });

  it('localises the trainer mode in Egyptian Arabic', async () => {
    await mount(
      createElement(ClientsTable, {
        ...base,
        locale: 'ar',
        initialMine: true,
        rows: [row(MINE, { isAssignedToMe: true })] as never,
      }),
    );
    expect(host.textContent).toContain('عملائي');
    expect(host.textContent).toContain('كل العملاء');
    expect(host.querySelector('.ct-mine')?.textContent).toBe('إنت');
  });

  it('leaves the owner table unchanged when no viewer is given', async () => {
    await mount(
      createElement(ClientsTable, {
        ...base,
        viewer: null,
        locale: 'en',
        filterOptions: {
          packages: [],
          trainers: [{ id: 't1', name: 'Karim Mahmoud' }],
        },
        rows: [row(MINE, { responsibleTrainerName: 'Karim Mahmoud' })] as never,
      }),
    );
    expect(host.querySelector('[data-testid="clients-scope"]')).toBeNull();
    expect(host.querySelector('[data-mine]')).toBeNull();
    expect(host.textContent).toContain('Karim Mahmoud');
  });
});
