import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cn } from '../../lib/utils';
import { deriveBrand } from '../../lib/design/color';
import { brandToCssVars } from '../../lib/design/tokens-css';
import { modes } from '../../lib/design/tokens';
import { rows } from '../../scripts/check-token-contrast.mjs';

const root = join(__dirname, '../..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
const generated = [
  'app/design/tokens.css',
  'app/design/tailwind-theme.css',
  'app/design/shadcn-theme.css',
  'app/design/legacy-aliases.css',
];

describe('canonical Apple token source', () => {
  it('generated files match design-system/tokens.source.mjs (no drift)', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/generate-design-tokens.mjs', '--check'],
      { cwd: root, encoding: 'utf8' },
    );
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('declares the HIG semantic contract in light and dark', () => {
    const css = read('app/design/tokens.css');
    for (const name of [
      'bg',
      'bg-secondary',
      'bg-grouped',
      'label',
      'label-2',
      'label-3',
      'label-4',
      'fill',
      'fill-2',
      'fill-3',
      'fill-4',
      'separator',
      'separator-opaque',
      'tint',
      'tint-fill',
      'ring',
      'sys-red',
      'sys-green',
      'sys-blue',
      'sys-purple',
      'sys-gray6',
      'type-large-title-size',
      'type-caption-2-size',
      'duration-base',
      'ease-out',
      'radius-capsule',
      'control-md',
    ])
      expect(css).toContain(`--${name}:`);
    expect(css).toContain(":root[data-theme='dark']");
    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(css).toContain('color-scheme: light;');
    expect(css).toContain('color-scheme: dark;');
    expect(css).toContain('prefers-reduced-motion: reduce');
  });

  it('carries no Lime, glass, shader or removed font names', () => {
    for (const rel of [...generated, 'app/globals.css']) {
      const css = read(rel).toLowerCase();
      expect(css, rel).not.toMatch(/b8f349|abf127|b4f33f|b8f24b|b8f34a/);
      expect(css, rel).not.toContain('backdrop-filter');
      expect(css, rel).not.toContain('lifter-surface');
      expect(css, rel).not.toContain('inter tight');
      expect(css, rel).not.toContain('thmanyah');
      expect(css, rel).not.toContain('nofex');
      expect(css, rel).not.toContain('shader');
      expect(css, rel).not.toContain('base44');
    }
    const rootLayout = read('app/layout.tsx');
    expect(rootLayout).not.toContain('glisse');
    expect(rootLayout).not.toContain('legacy-aliases');
  });

  it('preserves canonical text-size utilities alongside semantic text-color utilities in cn()', () => {
    const merged = cn('bg-tint-fill text-on-tint', 'text-subheadline');
    expect(merged).toContain('text-on-tint');
    expect(merged).toContain('text-subheadline');
    const tinted = cn('bg-blue-tinted text-[var(--tint-text)]', 'text-body');
    expect(tinted).toContain('text-[var(--tint-text)]');
    expect(tinted).toContain('text-body');
  });

  it('every semantic text pair passes its WCAG minimum (light + dark)', () => {
    expect(rows.length).toBeGreaterThan(150);
    expect(rows.filter((r: { pass: boolean }) => !r.pass)).toEqual([]);
  });

  it('keeps the brand facade in step with the canonical source', () => {
    expect(modes.light.bg).toBe('#FFFFFF');
    expect(modes.dark.bg).toBe('#000000');
  });

  it('exports only the ten scoped brand values', () => {
    const brand = deriveBrand('#FFFF00');
    const vars = brandToCssVars(brand);
    expect(Object.keys(vars)).toHaveLength(10);
    for (const mode of ['light', 'dark'] as const) {
      expect(vars[`--brand-fill-${mode}`]).toBe(brand[mode].fill);
      expect(vars[`--brand-fill-hover-${mode}`]).toBe(brand[mode].fillHover);
      expect(vars[`--brand-on-fill-${mode}`]).toBe(brand[mode].onFill);
      expect(vars[`--brand-text-${mode}`]).toBe(brand[mode].text);
      expect(vars[`--brand-ring-${mode}`]).toBe(brand[mode].ring);
    }
  });
});

describe('Font binary policy', () => {
  it('tracks only the approved Apple font binaries outside document fonts', () => {
    const out = spawnSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' });
    if (out.status !== 0) return; // not a git checkout (e.g. exported tree)
    const tracked = out.stdout
      .split(/\r?\n/)
      .filter(
        (f) =>
          /\.(ttf|otf|ttc|woff2?)$/i.test(f) &&
          !f.startsWith('public/fonts/documents/'),
      );
    expect(tracked).toEqual([
      'public/fonts/apple/SF-Arabic-Rounded.woff2',
      'public/fonts/apple/SF-Arabic.woff2',
      'public/fonts/apple/SF-Pro-Italic.woff2',
      'public/fonts/apple/SF-Pro-Rounded-Bold.woff2',
      'public/fonts/apple/SF-Pro-Rounded-Medium.woff2',
      'public/fonts/apple/SF-Pro-Rounded-Regular.woff2',
      'public/fonts/apple/SF-Pro-Rounded-Semibold.woff2',
      'public/fonts/apple/SF-Pro.woff2',
    ]);
  });
});
