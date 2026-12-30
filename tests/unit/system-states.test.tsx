import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ path: '/', query: '' }));
const mocks = vi.hoisted(() => ({ actor: vi.fn(), session: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => at.path,
  useSearchParams: () => new URLSearchParams(at.query),
}));
vi.mock('../../app/(app)/actions', () => ({ signOut: vi.fn() }));
vi.mock('../../lib/auth/actor', () => ({
  getActor: mocks.actor,
  getCachedActor: mocks.actor,
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));

import {
  FailedPage,
  LostPage,
  NoGym,
  NoNet,
} from '../../components/system-states/live';
import { askGyms } from '../../components/system-states/ask';
import { stoppedAt } from '../../components/system-states/gyms.server';
import { stateWords } from '../../components/system-states/words';
import { loadSupportContact, supportNumber } from '../../lib/support/contact';

const OPEN = '11111111-1111-4111-8111-111111111111';
const STOPPED = '22222222-2222-4222-8222-222222222222';
const OTHERS = '33333333-3333-4333-8333-333333333333';

afterEach(() => {
  at.path = '/';
  at.query = '';
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe('LIFTER on WhatsApp', () => {
  it('is nowhere while no number is set, and only a real international number counts', async () => {
    for (const raw of [
      undefined,
      '',
      ' ',
      'TODO',
      '0100 123 4567',
      '123',
      '+20-x',
      'https://wa.me/2010',
    ])
      expect(supportNumber(raw)).toBeNull();
    expect(supportNumber('+20 (100) 000-0000')).toBe('201000000000');
    vi.stubEnv('LIFTER_SUPPORT_WHATSAPP', '');
    expect(await loadSupportContact()).toBeNull();
    const html = renderToStaticMarkup(
      <NoGym kind="suspended" contact={null} />,
    );
    expect(html).not.toMatch(/wa\.me|whatsapp|واتساب/i);
  });
  it('is one quiet link once there is a number, with nothing about the reader in it', () => {
    const html = renderToStaticMarkup(
      <NoGym
        kind="suspended"
        who="Hossam"
        contact={{ whatsapp: '201000000000' }}
      />,
    );
    expect(html).toContain('href="https://wa.me/201000000000"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});

describe('who is told about a stopped gym', () => {
  const session = (names: { id: string; name: string }[]) => ({
    rpc: async () => ({ data: names, error: null }),
    from: () => {
      const chain = {
        select: () => chain,
        in: () => chain,
        order: () => chain,
        limit: async () => ({ data: [{ id: OPEN, name: 'Open Gym' }] }),
      };
      return chain;
    },
  });
  const owner = {
    userId: 'me',
    role: 'workspace_owner',
    activeWorkspaceIds: [OPEN],
    suspendedWorkspaceIds: [STOPPED],
  };
  it('only a member of it who has another gym open', async () => {
    mocks.session.mockResolvedValue(
      session([{ id: STOPPED, name: 'Stopped Gym' }]),
    );
    mocks.actor.mockResolvedValue(owner);
    expect(await stoppedAt(STOPPED)).toEqual({
      stopped: { id: STOPPED, name: 'Stopped Gym' },
      open: { id: OPEN, name: 'Open Gym' },
    });
    for (const asked of [OTHERS, OPEN, 'nonsense', '', null])
      expect(await stoppedAt(asked)).toBeNull();
    for (const role of ['sales', 'platform_owner', null]) {
      mocks.actor.mockResolvedValue({ ...owner, role });
      expect(await stoppedAt(STOPPED)).toBeNull();
    }
    mocks.actor.mockResolvedValue(null);
    expect(await stoppedAt(STOPPED)).toBeNull();
  });
  it('names nothing when the name cannot be read', async () => {
    mocks.session.mockResolvedValue({
      ...session([]),
      rpc: async () => ({ data: null, error: { message: 'x' } }),
    });
    mocks.actor.mockResolvedValue({
      ...owner,
      suspendedWorkspaceIds: [STOPPED],
      userId: 'me-2',
    });
    expect((await stoppedAt(STOPPED))?.stopped.name).toBe('');
  });
  it('a question that could not be answered is not "still stopped"', async () => {
    mocks.actor.mockResolvedValue(null);
    expect(await askGyms()).toBeNull();
  });
});

describe('ways on', () => {
  it('a coach on a dead client link gets the list, elsewhere Home', () => {
    at.path = '/clients/nothing';
    expect(renderToStaticMarkup(<LostPage coach />)).toContain(
      'href="/clients"',
    );
    /* A client or a sales person has no such list. */
    expect(renderToStaticMarkup(<LostPage />)).not.toContain('href="/clients"');
    at.path = '/nowhere';
    const html = renderToStaticMarkup(<LostPage coach />);
    expect(html).toContain('href="/"');
    expect(html).not.toContain('href="/clients"');
  });
  it('outside the app nothing but Home is offered and nobody is named', () => {
    const html = renderToStaticMarkup(<LostPage alone />);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="/"');
  });
  it('a failed Home does not send anybody Home', () => {
    expect(renderToStaticMarkup(<FailedPage retry={() => {}} />)).not.toContain(
      'href=',
    );
    at.path = '/team';
    expect(renderToStaticMarkup(<FailedPage retry={() => {}} />)).toContain(
      'href="/"',
    );
  });
  it('sending is never repeated: a retry only asks for the page', () => {
    const src = readFileSync(resolve(process.cwd(), 'next.config.ts'), 'utf8');
    expect(src).not.toContain('useOffline');
  });
});

describe('the frame round every page', () => {
  it('adds nothing to the page while there is a connection', () => {
    expect(
      renderToStaticMarkup(
        <NoNet>
          <p>page</p>
        </NoNet>,
      ),
    ).toBe('<p>page</p>');
  });
});

describe('both languages', () => {
  it('have every sentence, and Arabic names LIFTER only in Latin letters', () => {
    const flat = (o: object): string[] =>
      Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : flat(v)));
    expect(Object.keys(stateWords.ar)).toEqual(Object.keys(stateWords.en));
    for (const text of flat(stateWords.ar))
      expect(text.replace(/LIFTER/g, '')).not.toMatch(/[A-Za-z]/);
  });
  it('the ghost keeps its picture and its note about the licence', () => {
    expect(existsSync(resolve('public/assets/ghost-404.png'))).toBe(true);
    expect(
      readFileSync(
        'components/vendor/xubohuah__ghost-404-page/PROVENANCE.md',
        'utf8',
      ),
    ).toContain('UNSTATED-UPSTREAM');
  });
});
