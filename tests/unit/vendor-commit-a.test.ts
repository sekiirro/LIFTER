import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const vendor = join(__dirname, '../../components/vendor');
// AR-W9-4: pre-W9 vendor slugs keep the exact 2026-12-05 retrieval needle.
const preW9Slugs = new Set([
  '0xUrvish__day-picker',
  '0xUrvish__inline-edit',
  'Astryxdesign__astryx-tokenizer',
  'Codehagen__pricing',
  'abushaidislam7__fitness-bento-grid',
  'adit-firdaus__sheet',
  'animate-ui__base-ui-sidebar',
  'animate-ui__flip-button',
  'animate-ui__page-transition',
  'animate-ui__typing-text',
  'arihantcodes__table-empty',
  'bencho__label-input',
  'beui__motion-table',
  'cnippet-dev__settings-page-skeleton',
  'ddoemonn__loading-button',
  'deepraj21__glass-date-picker',
  'dhxwhy__expiring-badge',
  'gughigug__liquid-glass-navbar',
  'ibelick__morphing-popover',
  'isaiahbjork__leads-data-table',
  'jatin-yadav05__mini-chart',
  'jatin-yadav05__multistep-form',
  'kavikatiyar__stats-card-1',
  'kokonutd__activity-card',
  'lifter__language-switcher',
  'ln-dev7__animated-navigation-tabs',
  'mohitsapat__phone-input',
  'motiondotdev__motion-copy-button',
  'moumensoliman__expanding-search-dock-shadcnui',
  'moumensoliman__unlimited-nested-menu',
  'my__approval-queue',
  'originui__alert-dialog',
  'originui__input',
  'rafa-porto__command-palette',
  'rafa-porto__publish-button',
  'ravikatiyar162__dashboard-1',
  'ravikatiyar162__project-data-table',
  'rhllom__cinematic-theme-switcher',
  'ruixen.ui__avatar-notifications',
  's87__404-page-not-found',
  's87__be-ui-animated-badge',
  's87__coin-plan-picker',
  's87__morphing-page-dots',
  's87__profile-dropdown',
  's87__profile-selector',
  's87__select',
  's87__settings-sidebar-accordion',
  's87__smoke-login',
  's87__toast-save',
  'sean0205__data-grid-table__base-demo',
  'sean0205__table-loading-skeleton',
  'serafimcloud__alert',
  'skiper__skiper106',
  'uiable__table-skeleton',
  'uiable__tooltip-status',
  'uniquesonu__animated-staggered-dropdown',
  'uvain__notification-panel',
  'vamsiy78__api-key-field',
  'xubohuah__ghost-404-page',
]);
const manifest = readFileSync(
  join(vendor, 'MANIFEST-S93-ADDITIONS.md'),
  'utf8',
);
const slugs = readdirSync(vendor).filter((s) =>
  existsSync(join(vendor, s, 'commit-a')),
);

describe('vendor Commit A (G-CF byte identity + provenance)', () => {
  it('covers the manifest set', () => {
    expect(slugs.length).toBeGreaterThanOrEqual(54);
  });
  it.each(slugs)('%s has PROVENANCE and byte-identical upstream', (slug) => {
    const prov = readFileSync(join(vendor, slug, 'PROVENANCE.md'), 'utf8');
    const preW9 = preW9Slugs.has(slug);
    const w9Addition = prov.includes('Manifest status: S93-PO-11 addition');
    for (const needle of ['Source URL', 'Licence', 'Pinned npm dependencies'])
      expect(prov).toContain(needle);
    if (preW9) expect(prov).toContain('Retrieved: 2026-12-05');
    else {
      const date = /Retrieved: (\d{4}-\d{2}-\d{2})/.exec(prov)?.[1];
      expect(date).toBeDefined();
      const parsed = new Date(`${date!}T00:00:00.000Z`);
      expect(Number.isNaN(parsed.getTime())).toBe(false);
      // Exact UTC-date round trip rejects impossible dates such as 2027-02-31 (R01-S06).
      expect(parsed.toISOString().slice(0, 10)).toBe(date);
      expect(date! >= '2026-12-05').toBe(true);
      if (w9Addition) {
        expect(date && date >= '2026-12-05').toBeTruthy();
      } else {
        const row = manifest.split(/\r?\n/).find((l) => l.includes(slug));
        expect(row).toContain('S93-PO-11 addition');
        const canonicalManifestPath =
          'C:/Users/NEW LAP/.lifter/p9/s91/COMPONENT-MANIFEST.md';
        if (existsSync(canonicalManifestPath)) {
          const canonical = readFileSync(canonicalManifestPath, 'utf8');
          const canonicalRow = canonical
            .split(/\r?\n/)
            .find((l) => l.includes(slug));
          expect(canonicalRow).toContain('S93-PO-11 addition');
        }
      }
    }
    const get = join(vendor, slug, 'commit-a/source/get.json');
    if (existsSync(get)) {
      const j = JSON.parse(readFileSync(get, 'utf8'));
      const component = join(vendor, slug, 'commit-a/upstream/component.tsx');
      expect(readFileSync(component, 'utf8')).toBe(j.component.componentCode);
      const demo = join(vendor, slug, 'commit-a/upstream/demo.tsx');
      expect(readFileSync(demo, 'utf8')).toBe(j.component.demoCode ?? '');
    }
  });
});
