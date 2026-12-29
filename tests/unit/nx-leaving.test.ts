// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NutritionDocumentV1 } from '../../lib/plans/nutrition/types';

const server = vi.hoisted(() => ({
  doc: null as unknown,
  version: 0,
  saves: 0,
  fails: false,
}));
vi.mock('server-only', () => ({}));
vi.mock('../../components/plans/nutrition/nutrition-lab-actions', () => ({
  writeNutritionLab: vi.fn(
    async (input: { version: number; document: unknown }) => {
      if (server.fails) return { status: 'unavailable' };
      if (input.version !== server.version) return { status: 'stale_version' };
      server.doc = input.document;
      server.version += 1;
      server.saves += 1;
      return { status: 'ok', version: server.version };
    },
  ),
}));
vi.mock('../../components/plans/nutrition/nx/actions', () => ({
  loadDraft: vi.fn(async () => ({
    doc: server.doc,
    entries: [],
    version: server.version,
  })),
  loadClientProfile: vi.fn(async () => null),
  loadLabResources: vi.fn(async () => Promise.reject(new Error('offline'))),
  loadMoreFoods: vi.fn(async () => null),
}));

import { hasUnsaved } from '../../components/po/deck/unsaved';
import {
  createLab,
  type LabInit,
} from '../../components/plans/nutrition/nx/store';
import { setTitle } from '../../lib/nutrition-lab/ops';

const doc = (title: string): NutritionDocumentV1 =>
  ({
    schemaVersion: 1,
    structure: 'single_day',
    title: { ar: title, en: title },
    notes: null,
    implicitDayTypeId: 'every',
    dayTypes: [
      { id: 'every', name: { ar: 'كل يوم', en: 'Every day' }, targets: null },
    ],
    meals: [],
  }) as unknown as NutritionDocumentV1;
/** One answer of the server. The browser's Back shows the very same one again. */
const page = (stamp: string): LabInit => ({
  locale: 'en',
  workspaceId: 'w',
  clientId: 'c',
  clientName: 'Someone',
  userId: 'u',
  base: '/clients/c?tab=nutrition',
  stamp,
  planId: 'p',
  doc: doc('before'),
  entries: [],
  version: 1,
  revisions: [],
  plans: [],
  profile: null as never,
});
const titleOf = (lab: ReturnType<typeof createLab>) => lab.get().doc.title?.en;
const rename = (lab: ReturnType<typeof createLab>, title: string) =>
  lab.edit((d) => setTitle(d, title), { label: 'title' });
const settle = () => vi.advanceTimersByTimeAsync(50);

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(server, {
    doc: doc('before'),
    version: 1,
    saves: 0,
    fails: false,
  });
  window.localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe('leaving the lab inside the app', () => {
  it('does not make the owner’s shell ask about an edit that is about to be saved', async () => {
    const lab = createLab(page('a1'));
    const stop = lab.start();
    rename(lab, 'after');
    expect(lab.get().save).toBe('dirty');
    expect(hasUnsaved()).toBe(false);
    await settle();
    expect(server.saves).toBe(1);
    stop();
  });
  it('still asks when the edit cannot be saved', async () => {
    const lab = createLab(page('a2'));
    const stop = lab.start();
    server.fails = true;
    rename(lab, 'after');
    await lab.flush();
    expect(lab.get().save).toBe('failed');
    expect(hasUnsaved()).toBe(true);
    stop();
  });
  it('shows the saved plan when the browser’s Back brings the old page', async () => {
    const lab = createLab(page('a3'));
    const stop = lab.start();
    rename(lab, 'after');
    stop();
    await settle();
    expect(server.saves).toBe(1);
    const back = createLab(page('a3'));
    expect(titleOf(back)).toBe('after');
    expect(back.draftVersion()).toBe(2);
    /* The next edit is an ordinary one: nothing to combine, nobody to ask. */
    const end = back.start();
    rename(back, 'later');
    await back.flush();
    expect(server.saves).toBe(2);
    expect(back.get().dialog).toBeNull();
    end();
  });
  it('and takes what another tab saved meanwhile', async () => {
    const lab = createLab(page('a4'));
    lab.start()();
    await settle();
    server.doc = doc('elsewhere');
    server.version = 7;
    const back = createLab(page('a4'));
    const stop = back.start();
    await settle();
    expect(titleOf(back)).toBe('elsewhere');
    expect(back.draftVersion()).toBe(7);
    stop();
  });
  it('a new answer of the server is shown as it is', () => {
    const lab = createLab(page('a5'));
    lab.start()();
    expect(titleOf(createLab({ ...page('a6'), doc: doc('newer') }))).toBe(
      'newer',
    );
  });
});

describe('a link to one tool', () => {
  it.each([
    ['answers', 'client'],
    ['client', 'client'],
    ['calc-goal', 'calc'],
    ['equal', 'calc'],
    ['versions', 'plans'],
  ])('%s opens it also where its column is a rail', (show, tool) => {
    window.history.replaceState(null, '', `/clients/c?show=${show}`);
    const lab = createLab(page(`link-${show}`));
    const stop = lab.start();
    expect(lab.get()).toMatchObject({ tool, open: tool });
    stop();
    window.history.replaceState(null, '', '/');
  });
});
