import type { CSSProperties, HTMLAttributes } from 'react';
import { deriveBrand, parseHex } from '../../lib/design/color';
import { deriveGymLight, gymPageCss } from '../../lib/design/gym-light';
import {
  brandPageCss,
  brandToCssVars,
  defaultBrandCssVars,
} from '../../lib/design/tokens-css';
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
  page = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  color?: string;
  cornerStyle?: CornerStyle;
  backgroundTone?: SurfaceTone;
  /** The whole page belongs to this workspace, so its buttons, links and dialogs wear the colour as well. */
  page?: boolean;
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
          ...(color && parseHex(color)
            ? brandToCssVars(deriveBrand(color))
            : defaultBrandCssVars()),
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
          /* The tone is the page behind the cards. Cards keep their own surface, so they still stand out. */
          ...(surface
            ? {
                '--bg-grouped': `light-dark(${surface.light}, ${surface.dark})`,
                /* The staff pages paint this one. Untinted, they keep the shell's own ground. */
                ...(backgroundTone === 'neutral'
                  ? {}
                  : {
                      '--workspace-canvas': `light-dark(${surface.light}, ${surface.dark})`,
                    }),
              }
            : {}),
        } as CSSProperties
      }
    >
      {page && color && parseHex(color) ? (
        <style>
          {brandPageCss(deriveBrand(color)) + gymPageCss(deriveGymLight(color))}
        </style>
      ) : null}
      {children}
    </div>
  );
}
