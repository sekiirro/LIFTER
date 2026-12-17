import type { CSSProperties, HTMLAttributes } from 'react';
import { deriveBrand } from '../../lib/design/color';
import { brandToCssVars } from '../../lib/design/tokens-css';
import {
  CORNER_RADIUS,
  SURFACE_TINT,
  type CornerStyle,
  type SurfaceTone,
} from '../../lib/platform-owner/themes';

export function BrandScope({
  color,
  children,
  style,
  cornerStyle,
  backgroundTone,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  color?: string;
  cornerStyle?: CornerStyle;
  backgroundTone?: SurfaceTone;
}) {
  const radius = cornerStyle ? CORNER_RADIUS[cornerStyle] : undefined;
  const surface = backgroundTone ? SURFACE_TINT[backgroundTone] : undefined;
  return (
    <div
      {...props}
      data-brand-scope=""
      data-workspace-corners={cornerStyle}
      data-workspace-tone={backgroundTone}
      style={
        {
          ...style,
          ...brandToCssVars(deriveBrand(color)),
          ...(radius
            ? {
                '--radius-sm': `${Math.max(4, radius - 6)}px`,
                '--radius-md': `${Math.max(6, radius - 4)}px`,
                '--radius-lg': `${Math.max(8, radius - 2)}px`,
                '--radius-xl': `${radius}px`,
                '--radius-2xl': `${radius + 4}px`,
                '--radius-3xl': `${radius + 8}px`,
              }
            : {}),
          ...(surface
            ? {
                '--bg-secondary': `light-dark(${surface.light}, ${surface.dark})`,
                '--bg-grouped-secondary': `light-dark(${surface.light}, ${surface.dark})`,
              }
            : {}),
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}
