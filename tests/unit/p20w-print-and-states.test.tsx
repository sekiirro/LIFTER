import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../app/(app)/actions', () => ({ signOut: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: () => {}, push: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', async () => {
  const React = await import('react');
  return {
    default: ({ href, children, ...rest }: Record<string, unknown>) =>
      React.createElement('a', { href, ...rest }, children as never),
  };
});

import { stateWords } from '../../components/system-states/words';
import {
  FetchError,
  GhostNotFound,
  PermissionDenied,
} from '../../components/shell/wo/states';
import { WorkoutPrintView } from '../../components/workout-planner/WorkoutPrintView';
import type { WorkoutExportPayload } from '../../lib/workout-planner/export-payload';

const css = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

const payload: WorkoutExportPayload = {
  planTitle: 'Plan',
  planIdentity: '3',
  days: [
    {
      kind: 'session',
      title: 'Push',
      items: [
        {
          name: 'Bench Press',
          alternatives: [{ name: 'Dips' }],
          reps: { min: 8, max: 10 },
          restSec: 90,
          sets: [
            { type: 'warmup', load: { mode: 'bodyweight' } },
            {
              type: 'working',
              load: { mode: 'added_weight', value: 20, unit: 'kg' },
            },
            {
              type: 'working',
              load: { mode: 'added_weight', value: 22.5, unit: 'kg' },
            },
          ],
        },
        { name: 'Plank', alternatives: [], sets: [] },
      ],
    },
  ],
} as unknown as WorkoutExportPayload;

describe('P20W print document structure', () => {
  const html = renderToStaticMarkup(
    <WorkoutPrintView payload={payload} locale="en" />,
  );

  it('groups each exercise in its own tbody so a page break never splits it', () => {
    expect((html.match(/<tbody/g) ?? []).length).toBe(2);
    expect(html).toContain('rowSpan="3"');
    // set-level cells repeat per set, exercise cells appear once
    expect((html.match(/Bench Press/g) ?? []).length).toBe(1);
    expect((html.match(/<tr/g) ?? []).length).toBe(1 + 3 + 1);
  });

  it('keeps 11 approved headings and a keyboard-focusable scroll region per day', () => {
    expect((html.match(/<th scope="col"/g) ?? []).length).toBe(11);
    expect(html).toMatch(/role="region"[^>]*tabindex="0"/);
  });

  it('dedupes the plan label and formats a numeric identity as a revision', () => {
    expect(html).not.toContain('workout.export.plan');
    expect(html).toContain('Revision 3');
  });

  it('print CSS: portrait-neutral page, repeating header, exercise groups never split', () => {
    const doc = css('components/workout-planner/WorkoutPrintView.module.css');
    expect(doc).not.toMatch(/size:\s*A4 landscape/);
    expect(doc).toMatch(/thead\s*\{[^}]*display:\s*table-header-group/s);
    expect(doc).toMatch(/\.exercise\s*\{[^}]*break-inside:\s*avoid/s);
  });
});

describe('P20W 404 / error pages', () => {
  it('the Ghost 404 says it in both languages and always has a way on', () => {
    const out = renderToStaticMarkup(<GhostNotFound />);
    expect(out).toContain('ghost-404.png');
    expect(out).toContain(stateWords.ar.lost.title);
    expect(out).toContain('href="/"');
    expect(stateWords.ar.lost.title).not.toMatch(/[A-Za-z]/);
    expect(stateWords.en.lost.title).toBeTruthy();
  });
  it('global-error renders its own html/body and styles, and honours the cookies without asking anybody (CRIT-06)', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'app/global-error.tsx'),
      'utf8',
    );
    expect(src).toContain('<html');
    expect(src).toContain('<body');
    expect(src).toContain('retry');
    expect(src).toContain('lifter_theme');
    expect(src).toContain('lifter_locale');
    expect(src).toContain('tokens.css');
    expect(src).not.toMatch(/fetch\(|supabase|requireActor/);
  });
  it('CRIT-04 & PDN-2: touch targets >=44px and SidebarRail hidden below lg', () => {
    const states = css('components/system-states/states.css');
    expect(states).toMatch(
      /\.sy-act,\s*\.sy-other\s*\{[^}]*min-block-size: 48px/,
    );
    for (const out of [
      renderToStaticMarkup(<GhostNotFound />),
      renderToStaticMarkup(<PermissionDenied />),
      renderToStaticMarkup(<FetchError retry={() => {}} />),
    ])
      expect(out).toContain('sy-act');
    const sidebarSrc = css('components/animate-ui/sidebar.tsx');
    expect(sidebarSrc).toMatch(/data-slot="sidebar-rail"[\s\S]*lg:flex/);
    expect(sidebarSrc).not.toMatch(/data-slot="sidebar-rail"[\s\S]*sm:flex/);
  });
  it('CRIT-07: WorkoutPrintView notesBlock uses logical border-radius for RTL mirroring', () => {
    const docCss = css(
      'components/workout-planner/WorkoutPrintView.module.css',
    );
    expect(docCss).toContain('border-start-end-radius: var(--radius-sm)');
    expect(docCss).toContain('border-end-end-radius: var(--radius-sm)');
    expect(docCss).not.toMatch(
      /\.notesBlock\s*\{[^}]*border-radius:\s*0\s+var\(--radius-sm\)/s,
    );
  });
});
