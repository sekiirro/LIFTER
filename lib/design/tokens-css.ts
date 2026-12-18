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
