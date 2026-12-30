import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
  links: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: Record<string, unknown>) =>
    createElement('a', { href, ...rest }, children as never),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('../../components/ui/Select', () => import('./helpers/select-double'));
vi.mock('../../lib/auth/actor', () => ({ requireCachedActor: mocks.actor }));
vi.mock('../../lib/route-gate', () => ({ enforceRouteGate: async () => {} }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('../../lib/registration-links/read', () => ({
  loadRegistrationLinks: mocks.links,
}));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AddClientPage from '../../app/(app)/clients/add/page';
import { FlowBack, MultiStepFlow } from '../../components/ui/MultiStepFlow';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { phoneCountryOptions } from '../../lib/client-accounts/phone';

const ws = '00000000-0000-0000-0000-0000000000a1';

describe('P19W MultiStepFlow (C32 adapter)', () => {
  const steps = [
    { id: 'a', label: 'One' },
    { id: 'b', label: 'Two' },
    { id: 'c', label: 'Three' },
  ];
  const html = (current: number, dir: 'ltr' | 'rtl' = 'ltr') =>
    renderToStaticMarkup(
      <MultiStepFlow
        steps={steps}
        current={current}
        onStepChange={() => undefined}
        dir={dir}
        navLabel="Steps"
        stepOfLabel={`Step ${current + 1} of 3`}
      >
        <p>body</p>
      </MultiStepFlow>,
    );

  it('marks the current step, exposes progress, and disables upcoming steps', () => {
    const out = html(1);
    expect(out).toContain('aria-label="Steps"');
    expect(out).toContain('aria-current="step"');
    expect(out).toMatch(/role="progressbar"[^>]*aria-valuenow="2"/);
    expect(out).toContain('aria-valuemax="3"');
    // upcoming step button disabled, past step enabled
    const buttons = out.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).not.toContain(' disabled=""');
    expect(buttons[2]).toContain(' disabled=""');
    expect(out).toContain('<h2');
    expect(out).toContain('Step 2 of 3');
  });

  it('keeps a 44px minimum target on step buttons and mirrors the back arrow in RTL', () => {
    expect(html(0)).toContain('min-h-11');
    const ltr = renderToStaticMarkup(
      createElement(FlowBack, { label: 'Back', onClick: () => undefined }),
    );
    const rtl = renderToStaticMarkup(
      createElement(FlowBack, {
        label: 'Back',
        dir: 'rtl',
        onClick: () => undefined,
      }),
    );
    expect(ltr).not.toContain('rotate-180');
    expect(rtl).toContain('rotate-180');
  });

  it('CRIT-01: step buttons omit conflicting aria-label and keep sr-only labels in DOM', () => {
    const out = html(1);
    const buttons = out.match(/<button[^>]*>/g) ?? [];
    for (const btn of buttons) {
      expect(btn).not.toContain('aria-label=');
    }
    expect(out).toContain('sr-only text-subheadline sm:not-sr-only');
    expect(out).toContain('One');
    expect(out).toContain('Two');
    expect(out).toContain('Three');
  });
});

describe('P19W PhoneInput (C37 adapter)', () => {
  it('renders the dial code, an accessible country control and the invalid state', () => {
    const countries = phoneCountryOptions('en')
      .slice(0, 3)
      .map((c) => ({
        code: c.code,
        name: c.name,
        dialCode: `+${c.callingCode}`,
        flag: '',
      }));
    const out = renderToStaticMarkup(
      createElement(PhoneInput, {
        label: 'Phone',
        countries,
        country: countries[0]!.code,
        onCountryChange: () => undefined,
        value: '',
        onChange: () => undefined,
        countryLabel: 'Country',
        searchLabel: 'Search',
        clearLabel: 'Clear',
        invalid: true,
      } as never),
    );
    expect(out).toContain(`<bdi dir="ltr">${countries[0]!.dialCode}</bdi>`);
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('Country');
    // CRIT-01 / CRIT-03: trigger accessible name includes visible dial code without conflicting aria-label
    const triggerMatch = out.match(/<button[^>]*aria-haspopup="listbox"[^>]*>/);
    expect(triggerMatch?.[0]).not.toContain('aria-label=');
    expect(out).toContain('<span class="sr-only">Country </span>');
  });

  it('CRIT-14: uses canonical Apple DS typography/color tokens without upstream text-sm/text-xs/text-muted-foreground', () => {
    const src = readFileSync(
      join(__dirname, '../../components/ui/PhoneInput.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(
      /\b(?:text-sm|text-xs|text-muted-foreground|text-primary)\b/,
    );
  });
});

describe('P19W primitives.module.css password toggle target (CRIT-04)', () => {
  it('enforces 44px touch target on .passwordControl .iconButton below 1024px', () => {
    const css = readFileSync(
      join(__dirname, '../../components/ui/primitives.module.css'),
      'utf8',
    );
    expect(css).toMatch(/@media\s*\(max-width:\s*1023px\)/);
    expect(css).toMatch(
      /\.passwordControl\s+\.iconButton\s*\{[^}]*inline-size:\s*var\(--hit-min,\s*44px\)/s,
    );
  });
});

describe('P19W /clients/add page gate', () => {
  beforeEach(() => {
    mocks.actor.mockReset();
    mocks.cookies.mockResolvedValue({ get: () => undefined });
    mocks.session.mockReset();
    mocks.links.mockReset();
    mocks.session.mockResolvedValue(null);
  });

  it('404s for a missing or malformed workspace id', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    await expect(
      AddClientPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(
      AddClientPage({ searchParams: Promise.resolve({ workspace: 'nope' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('404s for an unknown method and for a role without approve_registration', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    await expect(
      AddClientPage({
        searchParams: Promise.resolve({ workspace: ws, method: 'other' }),
      }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    for (const role of ['trainer', 'sales']) {
      mocks.actor.mockResolvedValue({
        userId: ws,
        role,
        activeWorkspaceIds: [ws],
      });
      await expect(
        AddClientPage({ searchParams: Promise.resolve({ workspace: ws }) }),
      ).rejects.toThrow('NEXT_NOT_FOUND');
    }
    expect(mocks.links).not.toHaveBeenCalled();
  });

  it('404s for a workspace outside the actor scope', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: ['00000000-0000-0000-0000-0000000000b2'],
    });
    await expect(
      AddClientPage({ searchParams: Promise.resolve({ workspace: ws }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('opens the window over the list, for this gym and nothing else', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq']) q[m] = vi.fn(() => q);
    q.maybeSingle = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: ws }, error: null })
      .mockResolvedValueOnce({ data: { id: ws }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    mocks.session.mockResolvedValue({ from: () => q });
    for (const method of [undefined, 'manual'])
      await expect(
        AddClientPage({
          searchParams: Promise.resolve({
            workspace: ws,
            method,
            next: 'https://elsewhere.example',
          } as never),
        }),
      ).rejects.toThrow(`NEXT_REDIRECT /clients?workspace=${ws}&add=client`);
    /* A gym that is not there is not found. */
    await expect(
      AddClientPage({ searchParams: Promise.resolve({ workspace: ws }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
