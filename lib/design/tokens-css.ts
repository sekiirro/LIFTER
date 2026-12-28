import type { BrandVariants } from './color';

/**
 * Workspace brand override (registration hero branding, F14). Only the brand-*
 * custom properties are emitted; every other token comes from the generated CSS
 * in app/design/. The default brand is the Apple tint.
 */
const brandKeys = {
  fill: 'fill',
  fillHover: 'fill-hover',
  onFill: 'on-fill',
  text: 'text',
  ring: 'ring',
} as const;

/** The unbranded scope follows the canonical semantic roles in either theme. */
export function defaultBrandCssVars(): Record<`--${string}`, string> {
  const vars: Record<`--${string}`, string> = {};
  const roles = {
    fill: 'tint-fill',
    'fill-hover': 'tint-fill-hover',
    'on-fill': 'on-tint',
    text: 'tint-text',
    ring: 'tint',
  };
  for (const mode of ['light', 'dark'] as const) {
    for (const [key, role] of Object.entries(roles))
      vars[`--brand-${key}-${mode}`] = `var(--${role})`;
  }
  return vars;
}

export function brandToCssVars(
  v: BrandVariants,
): Record<`--${string}`, string> {
  const vars: Record<`--${string}`, string> = {};
  for (const mode of ['light', 'dark'] as const) {
    for (const key of Object.keys(brandKeys) as (keyof typeof brandKeys)[]) {
      vars[`--brand-${brandKeys[key]}-${mode}`] = v[mode][key];
    }
  }
  return vars;
}

/**
 * A page that belongs to a workspace wears its colour: buttons, links and selected states read the tint, so the tint is
 * the brand's there. Set at the root, so dialogs and menus drawn outside the page follow too. LIFTER's own pages and a
 * preview inside a page never use this.
 */
export function brandPageCss(v: BrandVariants): string {
  const rule = (m: BrandVariants['light']) =>
    `--tint:${m.ring};--tint-fill:${m.fill};--tint-fill-hover:${m.fillHover};--on-tint:${m.onFill};--tint-text:${m.text}`;
  return [
    `html:root{${rule(v.light)}}`,
    `html:root[data-theme='dark']{${rule(v.dark)}}`,
    `@media (prefers-color-scheme:dark){html:root:not([data-theme='light']){${rule(v.dark)}}}`,
  ].join('');
}
