import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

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

import {
  FetchError,
  GhostNotFound,
  PermissionDenied,
} from '../../components/shell/wo/states';
import { WorkoutPrintView } from '../../components/workout-planner/WorkoutPrintView';
import { s91ShellAr } from '../../lib/i18n/messages/s91-shell.ar';
import { s91ShellEn } from '../../lib/i18n/messages/s91-shell.en';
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
  it('the Ghost 404 offers Back and Home in EN and AR copy', () => {
    const out = renderToStaticMarkup(<GhostNotFound />);
    expect(out).toContain('ghost-404.png');
    expect(out).toContain(s91ShellAr.notFoundBack);
    expect(s91ShellEn.notFoundBack).toBe('Go back');
    expect(out).toContain(s91ShellAr.notFoundHome);
    expect(s91ShellAr.notFoundBack).toBeTruthy();
    expect(s91ShellAr.notFoundBack).not.toMatch(/[A-Za-z]/);
  });
  it('global-error exists, renders its own html/body, and honours lifter_theme cookie (CRIT-06)', () => {
    const p = resolve(process.cwd(), 'app/global-error.tsx');
    expect(existsSync(p)).toBe(true);
    const src = readFileSync(p, 'utf8');
    expect(src).toContain('<html');
    expect(src).toContain('<body');
    expect(src).toContain('retry');
    expect(src).toContain('lifter_theme');
    expect(src).toContain(':root[data-theme="dark"]');
    expect(src).toContain(':root:not([data-theme])');
  });
  it('CRIT-04 & PDN-2: touch targets >=44px below 1024px and SidebarRail hidden below lg', () => {
    for (const out of [
      renderToStaticMarkup(<GhostNotFound />),
      renderToStaticMarkup(<PermissionDenied />),
      renderToStaticMarkup(<FetchError retry={() => {}} />),
    ]) {
      expect(out).toContain('max-lg:min-h-11');
      expect(out).toContain('max-lg:min-w-11');
    }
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
  it('R-P19W-NAV: an already-open submenu is forced visible on first paint', () => {
    expect(css('components/shell/wo/wo-shell.css')).toMatch(
      /\[data-first-paint-open\][^{]*collapsible-content[^{]*\{[^}]*opacity:\s*1\s*!important/s,
    );
    expect(css('components/shell/wo/WoSidebar.tsx')).toContain(
      'data-first-paint-open',
    );
  });
});
