// @vitest-environment jsdom
// Role neutrality (audit §4 step 4), M16 brand colour, M19 workspace switching.
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  $,
  button,
  draft,
  fakeAdapter,
  installDom,
  key,
  openForm,
  render,
  snapshotOf,
  unmount,
} from './harness';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
describe('forms studio roles', () => {
  beforeAll(installDom);
  afterEach(async () => {
    await unmount();
    push.mockClear();
  });

  it.each(['po', 'wo', 'trainer'] as const)(
    'gives %s the same authoring controls',
    async (role) => {
      await render(fakeAdapter(snapshotOf([draft])), { role });
      expect(button('New form')).toBeDefined();
      await openForm('f-draft');
      expect(button('Publish')).toBeDefined();
      expect(button('Save')).toBeDefined();
    },
  );

  it('switches workspace under the given base path', async () => {
    await render(fakeAdapter(snapshotOf([draft])), {
      basePath: '/forms',
      workspaces: [
        { id: 'w1', name: 'One' },
        { id: 'w 2', name: 'Two' },
      ],
    });
    await key($('[aria-label="Workspace: One"]') as HTMLButtonElement, 'Enter');
    await act(async () => {
      const workspace = Array.from(
        document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
      ).find((item) => item.textContent?.includes('Two'));
      workspace?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(push).toHaveBeenCalledWith('/forms?workspace=w%202');
  });

  it('shows no workspace selector for a single workspace', async () => {
    await render(fakeAdapter(snapshotOf([draft])), {
      workspaces: [{ id: 'w1', name: 'One' }],
    });
    expect($('[aria-label^="Workspace:"]')).toBeNull();
  });

  it('applies the published workspace colour', async () => {
    const resolvePublishedColor = vi.fn(async () => '#0a7d5a');
    await render(fakeAdapter(snapshotOf([draft])), {
      brandSource: { resolvePublishedColor },
    });
    expect(resolvePublishedColor).toHaveBeenCalledWith('w1');
    expect($('[data-brand-scope]')).not.toBeNull();
  });
});
