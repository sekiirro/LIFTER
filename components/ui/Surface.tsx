import { Surface as FlatSurface } from '../ds/Surface';
import type { ComponentProps } from 'react';

/**
 * Transitional shim for pages that are not rebuilt yet: forwards to the flat
 * Apple `Surface` (no paint filter, no squircle SVG). New code imports
 * `components/ds` directly.
 */
export function Surface({
  tone,
  ...props
}: ComponentProps<typeof FlatSurface> & { tone?: 'default' | 'raised' }) {
  void tone;
  return <FlatSurface {...props} />;
}
