/* Who is told who saved a workout template: both owners by name, a coach only about their own. */
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const OWN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  ME = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  OTHER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  names: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({ requireActor: mocks.actor }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'en' }) }),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('404');
  },
}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => {
    const asked: Record<string, unknown> = {};
    for (const k of ['select', 'order', 'eq', 'in', 'limit'])
      asked[k] = () => asked;
    asked.then = (done: (x: unknown) => unknown) =>
      Promise.resolve({ data: [{ id: OWN, name: 'Gym' }], error: null }).then(
        done,
      );
    /* Itself no promise: awaiting it would already ask. */
    return { from: () => asked };
  },
}));
vi.mock('../../../lib/trainer-portal/workspace', () => ({
  resolveTrainerWorkspace: async () => OWN,
}));
vi.mock('../../../components/po/deck/ChooseWorkspace', () => ({
  ChooseWorkspace: () => null,
}));
vi.mock('../../../components/workout-lab/WorkoutLab', () => ({
  WorkoutLab: () => null,
}));
vi.mock('../../../components/workout-lab/server/load', () => ({
  readLibrary: async () => [],
  readWorkoutLabTemplate: vi.fn(),
}));
vi.mock('../../../components/workout-templates/Templates', () => ({
  Templates: () => null,
}));
vi.mock('../../../components/workout-templates/data', () => ({
  readNames: mocks.names,
  readTemplates: async () => ({
    unreadable: 0,
    templates: [ME, OTHER].map((createdBy, i) => ({
      id: `t${i}`,
      version: 1,
      title: `Template ${i}`,
      updatedAt: '2026-12-01T00:00:00Z',
      document: {},
      createdBy,
    })),
  }),
}));

import Route from '../../../app/(app)/(gated)/workout-templates/page';
import {
  lexiconOf,
  read,
} from '../../../components/workout-templates/find/conds';
import {
  YOU,
  type Rec,
} from '../../../components/workout-templates/find/program';
import { sayOf } from '../../../components/workout-templates/find/say';

type Sent = { packed: string; me: string | null };
/** What the page hands to the browser. */
async function sent(role: string): Promise<Sent> {
  mocks.actor.mockResolvedValue({
    userId: ME,
    role,
    activeWorkspaceIds: [OWN],
  });
  const page = (await Route({
    searchParams: Promise.resolve({ workspace: OWN }),
  })) as unknown as {
    type: (p: unknown) => Promise<ReactElement<Sent>>;
    props: unknown;
  };
  return (await page.type(page.props)).props;
}
const by = (x: Sent) => (JSON.parse(x.packed) as Rec[]).map((r) => r.by);

beforeEach(() => {
  mocks.names.mockReset();
  mocks.names.mockResolvedValue(
    new Map([
      [ME, 'Karim Adel'],
      [OTHER, 'Sara Nabil'],
    ]),
  );
});

describe('who saved a template', () => {
  it('a coach: "you" for their own, nothing for others, and no name is even read', async () => {
    const got = await sent('trainer');
    expect(by(got)).toEqual([YOU, null]);
    expect(got.me).toBe(YOU);
    expect(mocks.names).not.toHaveBeenCalled();
    expect(JSON.stringify(got)).not.toMatch(new RegExp(`Sara|Karim|${OTHER}`));
  });
  it.each(['workspace_owner', 'platform_owner'])(
    '%s: names, as before',
    async (role) => {
      const got = await sent(role);
      expect(by(got)).toEqual(['Karim Adel', 'Sara Nabil']);
      expect(got.me).toBe('Karim Adel');
      expect(mocks.names.mock.calls[0]![1]).toEqual([ME, ME, OTHER]);
    },
  );
  it('is said as "you" in both languages, and names stay names', () => {
    expect(sayOf('en').by(YOU)).toBe('Saved by you');
    expect(sayOf('ar').by(YOU)).toBe('إنت اللي حفظته');
    expect(sayOf('en').by('Sara Nabil')).toBe('Saved by Sara Nabil');
    expect(sayOf('ar').by('Sara Nabil')).toBe('حفظه Sara Nabil');
  });
  it('a colleague’s name in the search asks for nobody; an owner’s search still knows it', () => {
    const asks = (people: string[], text: string) =>
      JSON.stringify(read(text, lexiconOf(people, [])));
    expect(asks([YOU], 'Sara')).not.toContain('"k":"by"');
    expect(asks([YOU], 'can you find a plan')).not.toContain('"k":"by"');
    expect(asks(['Sara Nabil'], 'Sara')).toContain('"k":"by"');
  });
});
