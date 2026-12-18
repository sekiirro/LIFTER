// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Release } from '../../../lib/platform-owner/releases';

const mocks = vi.hoisted(() => ({
  eligible: vi.fn(),
  record: vi.fn(),
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('../../../app/(app)/(gated)/studio/releases/actions', () => ({
  eligibleReleasesAction: mocks.eligible,
  recordReleaseStateAction: mocks.record,
}));
vi.mock('../../../components/releases/Announcement', () => ({
  Announcement: (props: {
    onEnd: (end: 'dismissed' | 'finished') => void;
    onAction: (action: { kind: 'open'; path: string }) => void;
  }) =>
    createElement(
      'section',
      { 'data-testid': 'announcement' },
      createElement(
        'button',
        { onClick: () => props.onEnd('dismissed') },
        'Dismiss',
      ),
      createElement(
        'button',
        {
          onClick: () =>
            props.onAction({ kind: 'open', path: 'https://evil.example/path' }),
        },
        'External',
      ),
    ),
}));
vi.mock('../../../components/tours/TourRunner', () => ({
  TourRunner: () => null,
  windowHost: (navigate: (path: string) => void) => ({ navigate }),
}));

import {
  isSafeReleasePath,
  newestAutomaticRelease,
  ReleaseHost,
} from '../../../components/releases/ReleaseHost';

const release = (
  id: string,
  publishAt: string,
  viewerState: Release['viewerState'] = null,
): Release => ({
  id,
  version: id,
  title: { en: id, ar: id },
  summary: { en: '', ar: '' },
  status: 'published',
  publishAt,
  portals: ['trainer'],
  contentMode: 'shared',
  screens: [{ id: 'screen', blocks: [] }],
  screensByPortal: {},
  audience: { scope: 'all' },
  presentation: 'modal',
  delivery: 'automatic',
  dismissal: 'until_finished',
  tourIds: [],
  template: 'simple',
  updatedAt: publishAt,
  viewerState,
});

let container: HTMLDivElement;
let root: Root | undefined;

async function renderHost(portal: 'trainer' | 'platform_owner' = 'trainer') {
  container = document.createElement('div');
  document.body.append(container);
  const activeRoot = createRoot(container);
  root = activeRoot;
  await act(async () => {
    activeRoot.render(
      <ReleaseHost portal={portal} workspaceId="workspace" locale="en" />,
    );
  });
}

beforeEach(() => {
  mocks.eligible.mockReset();
  mocks.record.mockReset().mockResolvedValue({ ok: true });
  mocks.push.mockReset();
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
});

describe('ReleaseHost', () => {
  it('selects the newest undismissed release', () => {
    const older = release('older', '2027-01-01T00:00:00Z');
    const dismissed = release('dismissed', '2027-01-04T00:00:00Z', {
      seenAt: null,
      dismissedAt: '2027-01-04T01:00:00Z',
      finishedAt: null,
      tourCompletedAt: null,
      lastStep: null,
    });
    const newest = release('newest', '2027-01-03T00:00:00Z');
    expect(newestAutomaticRelease([older, dismissed, newest])?.id).toBe(
      'newest',
    );
  });

  it('does not render releases already dismissed or finished', async () => {
    for (const viewerState of [
      {
        seenAt: null,
        dismissedAt: '2027-01-04T01:00:00Z',
        finishedAt: null,
        tourCompletedAt: null,
        lastStep: null,
      },
      {
        seenAt: null,
        dismissedAt: null,
        finishedAt: '2027-01-04T01:00:00Z',
        tourCompletedAt: null,
        lastStep: null,
      },
    ]) {
      mocks.eligible.mockResolvedValueOnce({
        ok: true,
        releases: [release('hidden', '2027-01-04T00:00:00Z', viewerState)],
        tours: [],
      });
      await renderHost();
      expect(
        container.querySelector('[data-testid="announcement"]'),
      ).toBeNull();
      await act(async () => root?.unmount());
      root = undefined;
    }
  });

  it('records seen on open and dismissed when the announcement ends', async () => {
    mocks.eligible.mockResolvedValue({
      ok: true,
      releases: [release('visible', '2027-01-04T00:00:00Z')],
      tours: [],
    });
    await renderHost();
    expect(mocks.record).toHaveBeenCalledWith('visible', 'seen');
    await act(async () => {
      container
        .querySelector('button')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(mocks.record).toHaveBeenCalledWith('visible', 'dismissed');
  });

  it('rejects absolute and external open paths', async () => {
    expect(isSafeReleasePath('/home')).toBe(true);
    expect(isSafeReleasePath('//evil.example/path')).toBe(false);
    expect(isSafeReleasePath('https://evil.example/path')).toBe(false);
    mocks.eligible.mockResolvedValue({
      ok: true,
      releases: [release('visible', '2027-01-04T00:00:00Z')],
      tours: [],
    });
    await renderHost();
    await act(async () => {
      container
        .querySelectorAll('button')[1]
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('does nothing for platform owners', async () => {
    await renderHost('platform_owner');
    expect(mocks.eligible).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe('');
  });
});
