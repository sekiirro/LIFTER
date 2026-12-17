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

import { PrintFrame } from '../../components/print/PrintFrame';
import {
  FetchError,
  GhostNotFound,
  PermissionDenied,
} from '../../components/shell/wo/states';
import { NutritionPrintView } from '../../components/plans/nutrition/NutritionPrintView';
import { WorkoutPrintView } from '../../components/workout-planner/WorkoutPrintView';
import type { NutritionExportProjection } from '../../lib/plans/nutrition/export';
import { s91ShellAr } from '../../lib/i18n/messages/s91-shell.ar';
import { s91ShellEn } from '../../lib/i18n/messages/s91-shell.en';
import { getMessages } from '../../lib/i18n';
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

  it('print CSS: portrait-neutral page, repeating header, exercise groups never split, toolbar hidden', () => {
    const doc = css('components/workout-planner/WorkoutPrintView.module.css');
    expect(doc).not.toMatch(/size:\s*A4 landscape/);
    expect(doc).toMatch(/thead\s*\{[^}]*display:\s*table-header-group/s);
    expect(doc).toMatch(/\.exercise\s*\{[^}]*break-inside:\s*avoid/s);
    const frame = css('components/print/PrintFrame.module.css');
    expect(frame).toMatch(/@page\s*\{[^}]*margin/s);
    expect(frame).not.toMatch(/[\s{;]size\s*:/);
    expect(frame).toMatch(
      /@media print[\s\S]*\.toolbar,\s*\.hint\s*\{\s*display:\s*none/,
    );
    expect(frame).toMatch(/color-scheme:\s*light/);
  });
});

describe('P20W PrintFrame', () => {
  for (const locale of ['en', 'ar'] as const) {
    it(`renders back, print control, hint and a sheet in ${locale}`, () => {
      const m = getMessages(locale);
      const out = renderToStaticMarkup(
        <PrintFrame locale={locale} kind="workout" revisionLabel="r1">
          <p>doc</p>
        </PrintFrame>,
      );
      expect(out).toContain(m['s93.print.back']);
      expect(out).toContain(m['s93.print.action']);
      expect(out).toContain(m['s93.print.hint']);
      expect(out).toContain(`dir="${locale === 'ar' ? 'rtl' : 'ltr'}"`);
      expect(out).toContain('href="/clients"');
      expect(out).toContain('data-print-sheet');
      expect(out).toContain('data-icon-mirror');
    });
  }
  it('AR print copy carries no Latin letters', () => {
    const m = getMessages('ar');
    for (const key of [
      's93.print.back',
      's93.print.action',
      's93.print.hint',
      's93.print.workoutTitle',
      's93.print.nutritionTitle',
      's93.print.previewLabel',
    ] as const)
      expect(m[key]).not.toMatch(/[A-Za-z]/);
  });
  it('nutrition print view owns no print button and no nested main landmark', () => {
    const src = css('components/plans/nutrition/NutritionPrintView.tsx');
    expect(src).not.toContain('BrowserPrintButton');
    expect(src).not.toContain('<main');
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
    const frameCss = css('components/print/PrintFrame.module.css');
    expect(frameCss).toMatch(
      /@media\s*\(max-width:\s*1023px\)[\s\S]*min-block-size:\s*44px[\s\S]*min-inline-size:\s*44px/s,
    );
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
  it('CRIT-08: NutritionPrintView localizes basis g/ml units using approved copy in AR', () => {
    const nutritionProj = {
      plan: { id: 'p1', workspaceId: 'w1', clientId: 'c1', title: 'Plan' },
      revision: { id: 'r1', revisionNumber: 1, publishedAt: null },
      content: {
        document: {
          schemaVersion: 1,
          structure: 'single_day',
          implicitDayTypeId: 'dt',
          dayTypes: [
            {
              id: 'dt',
              name: { ar: 'راحة', en: 'Rest' },
              trainingDay: false,
              targets: null,
            },
          ],
          meals: [
            {
              id: 'm1',
              name: { ar: 'فطور', en: 'Breakfast' },
              items: [
                {
                  id: 'i1',
                  foodId: 'f1',
                  foodVersion: 1,
                  quantity: {
                    value: '50',
                    unit: { kind: 'basis', value: 'g' },
                  },
                  alternatives: [],
                },
                {
                  id: 'i2',
                  foodId: 'f2',
                  foodVersion: 1,
                  quantity: {
                    value: '200',
                    unit: { kind: 'basis', value: 'ml' },
                  },
                  alternatives: [],
                },
              ],
            },
          ],
        },
        computedValues: {
          totals: { kcal: '100', protein: '10', carbs: '10', fat: '2' },
          days: { '0': { kcal: '100', protein: '10', carbs: '10', fat: '2' } },
          meals: { m1: { kcal: '100', protein: '10', carbs: '10', fat: '2' } },
          items: {
            i1: { kcal: '50', protein: '5', carbs: '5', fat: '1' },
            i2: { kcal: '50', protein: '5', carbs: '5', fat: '1' },
          },
        },
        snapshotMap: {
          'food:f1@1#basis:g': {
            kind: 'basis',
            foodId: 'f1',
            version: 1,
            names: { ar: 'شوفان', en: 'Oats' },
            basis: 'g',
            productIdentity: 'oats',
            preparationIdentity: 'raw',
            weighingState: 'raw',
            per100: {
              kcal: '100',
              protein: '10',
              carbs: '10',
              fat: '2',
              fiber: null,
            },
          },
          'food:f2@1#basis:ml': {
            kind: 'basis',
            foodId: 'f2',
            version: 1,
            names: { ar: 'حليب', en: 'Milk' },
            basis: 'ml',
            productIdentity: 'milk',
            preparationIdentity: 'raw',
            weighingState: 'raw',
            per100: {
              kcal: '50',
              protein: '5',
              carbs: '5',
              fat: '1',
              fiber: null,
            },
          },
        },
      },
      selection: [],
      selectedAlternativeIds: {},
      selectedValues: null,
    } as unknown as NutritionExportProjection;

    const arHtml = renderToStaticMarkup(
      <NutritionPrintView
        projection={nutritionProj}
        locale="ar"
        brand={{ name: 'Cairo' }}
      />,
    );
    const mAr = getMessages('ar');
    expect(arHtml).toContain(`50 ${mAr['nutritionAlternatives.grams']}`);
    expect(arHtml).toContain(`200 ${mAr['nutritionAlternatives.milliliters']}`);
    expect(arHtml).not.toMatch(/50\s+g\b/);
    expect(arHtml).not.toMatch(/200\s+ml\b/);

    const enHtml = renderToStaticMarkup(
      <NutritionPrintView
        projection={nutritionProj}
        locale="en"
        brand={{ name: 'Cairo' }}
      />,
    );
    expect(enHtml).toContain('50 g');
    expect(enHtml).toContain('200 ml');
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
