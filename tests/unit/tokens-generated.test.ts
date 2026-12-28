import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import postcss from 'postcss';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BrandScope } from '../../components/ui/BrandScope';
import { cn } from '../../lib/utils';
import { deriveBrand } from '../../lib/design/color';
import {
  brandToCssVars,
  defaultBrandCssVars,
} from '../../lib/design/tokens-css';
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

// RC2: effects require demonstrated value, legibility, performance and a static
// fallback. Static analysis can check scoping and fallback, not demonstrated value.
function effectViolations(css: string): string[] {
  const root = postcss.parse(css);
  const violations: string[] = [];
  root.walkRules((rule) => {
    const effects =
      rule.nodes?.filter(
        (node) =>
          node.type === 'decl' &&
          ((/^(?:-webkit-)?backdrop-filter$/i.test(node.prop) &&
            node.value !== 'none') ||
            /shader/i.test(node.prop + ' ' + node.value)),
      ) ?? [];
    if (!effects.length) return;
    const selectors = rule.selector
      .split(',')
      .map((selector) => selector.trim());
    if (
      selectors.some(
        (selector) =>
          !/[.#\[]/.test(selector) ||
          /(?:^|[ >+~])(?:html|body|:root)(?=[.#:\[]|$)[^ >+~]*$/i.test(
            selector,
          ),
      )
    )
      violations.push('effect must be scoped to a component or named surface');
    const hasFallback = rule.nodes?.some(
      (node) =>
        node.type === 'decl' &&
        ((/^background(?:-color)?$/i.test(node.prop) &&
          !/^(?:none|transparent)$/i.test(node.value)) ||
          (/^(?:-webkit-)?backdrop-filter$/i.test(node.prop) &&
            node.value === 'none')),
    );
    let mediaFallback = false;
    root.walkRules((other) => {
      if (
        other.selector !== rule.selector ||
        other.parent?.type !== 'atrule' ||
        !/prefers-reduced-(?:motion|transparency)|supports/i.test(
          other.parent.params,
        )
      )
        return;
      if (
        other.nodes?.some(
          (node) =>
            node.type === 'decl' &&
            ((/^(?:-webkit-)?backdrop-filter$/i.test(node.prop) &&
              node.value === 'none') ||
              (/^background(?:-color)?$/i.test(node.prop) &&
                !/^(?:none|transparent)$/i.test(node.value))),
        )
      )
        mediaFallback = true;
    });
    if (!hasFallback && !mediaFallback)
      violations.push('effect needs a static fallback');
  });
  return violations;
}

function layoutEffectViolations(source: string): string[] {
  const effect = /<\s*(?:[\w.]*shader[\w.]*|[\w.]*glisse[\w.]*)\b/gi;
  const effects = [...source.matchAll(effect)];
  if (!effects.length) return [];
  // Static markup provides a named surface and a fallback inside that surface.
  const surface =
    /<(?!body\b|html\b)([a-z][\w.]*)\b[^>]*\bdata-(?:surface|component)(?:=|\s|>)[^>]*>([\s\S]*?)<\/\1\s*>/gi;
  const candidates = [...source.matchAll(surface)].filter((match) =>
    /<[^>]+data-(?:static|reduced-motion|reduced-transparency)-fallback(?:=|\s|>)/i.test(
      match[2] ?? '',
    ),
  );
  return effects.every((match) =>
    candidates.some(
      (candidate) =>
        match.index! >= candidate.index! &&
        match.index! < candidate.index! + candidate[0].length,
    ),
  )
    ? []
    : [
        'effect must be scoped to a component or named surface with a static fallback',
      ];
}

describe('canonical Apple token source', () => {
  it('generated files match design-system/tokens.source.mjs (no drift)', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/generate-design-tokens.mjs', '--check'],
      { cwd: root, encoding: 'utf8' },
    );
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  }, 60_000); // starts Node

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

  it('keeps lime and removed font names out of token CSS', () => {
    for (const rel of [...generated, 'app/globals.css']) {
      const css = read(rel).toLowerCase();
      expect(css, rel).not.toMatch(/b8f349|abf127|b4f33f|b8f24b|b8f34a/);
      for (const name of ['inter tight', 'thmanyah', 'nofex', 'base44'])
        expect(css, rel).not.toContain(name);
      expect(effectViolations(css), rel).toEqual([]);
    }
    const rootLayout = read('app/layout.tsx');
    expect(layoutEffectViolations(rootLayout)).toEqual([]);
    expect(rootLayout).not.toContain('legacy-aliases');
  });

  it('requires a scoped effect and a static fallback', () => {
    expect(
      effectViolations(
        'body.app { background: white; backdrop-filter: blur(8px); }',
      ),
    ).not.toEqual([]);
    expect(
      layoutEffectViolations(
        '<body data-surface><Shader /><div data-static-fallback /></body>',
      ),
    ).not.toEqual([]);
    expect(
      effectViolations(
        'body { background: white; backdrop-filter: blur(8px); }',
      ),
    ).not.toEqual([]);
    expect(
      effectViolations('.panel { backdrop-filter: blur(8px); }'),
    ).not.toEqual([]);
    expect(
      effectViolations(
        '.panel { background: white; backdrop-filter: blur(8px); }',
      ),
    ).toEqual([]);
    expect(layoutEffectViolations('<body><Shader /></body>')).not.toEqual([]);
    expect(
      layoutEffectViolations(
        '<div data-surface><Shader /><div data-static-fallback /></div>',
      ),
    ).toEqual([]);
    expect(
      effectViolations(
        '.panel { backdrop-filter: blur(8px); } @media (prefers-reduced-transparency: reduce) { .panel { backdrop-filter: none; } }',
      ),
    ).toEqual([]);
  });

  it('uses semantic tint roles for an unset brand and preserves custom colours', () => {
    const fallback = defaultBrandCssVars();
    const unbranded = renderToStaticMarkup(createElement(BrandScope, null));
    expect(unbranded).toContain('--brand-fill-light:var(--tint-fill)');
    expect(unbranded).toContain('--brand-fill-dark:var(--tint-fill)');
    for (const color of ['#336699', '#059669']) {
      const html = renderToStaticMarkup(createElement(BrandScope, { color }));
      for (const mode of ['light', 'dark'] as const)
        expect(html).toContain(
          `--brand-fill-${mode}:${deriveBrand(color)[mode].fill}`,
        );
    }
    for (const mode of ['light', 'dark'] as const) {
      expect(fallback[`--brand-fill-${mode}`]).toBe('var(--tint-fill)');
      expect(fallback[`--brand-text-${mode}`]).toBe('var(--tint-text)');
      expect(fallback[`--brand-ring-${mode}`]).toBe('var(--tint)');
      expect(deriveBrand(null).source).toBe('#0071E3');
      expect(deriveBrand('#336699').source).toBe('#336699');
      expect(deriveBrand('#059669').source).toBe('#059669');
      expect(
        brandToCssVars(deriveBrand('#059669'))[`--brand-fill-${mode}`],
      ).toBe(deriveBrand('#059669')[mode].fill);
    }
  });

  it('keeps emerald branding literals out of component focus and selection CSS', () => {
    const files = (directory: string): string[] =>
      readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        if (entry.name === 'vendor') return [];
        const path = join(directory, entry.name);
        return entry.isDirectory()
          ? files(path)
          : path.endsWith('.css')
            ? [path]
            : [];
      });
    const emerald =
      /#(?:059669|10b981|047857|34d399)\b|rgba?\(\s*(?:5\s*[, ]\s*150\s*[, ]\s*105|16\s*[, ]\s*185\s*[, ]\s*129)/i;
    for (const file of files(join(root, 'components'))) {
      const tree = postcss.parse(readFileSync(file, 'utf8'));
      tree.walkRules((rule) => {
        if (/focus|selected|aria-current|data-active/i.test(rule.selector))
          expect(rule.toString(), file).not.toMatch(emerald);
      });
    }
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
  }, 60_000); // starts git
});
