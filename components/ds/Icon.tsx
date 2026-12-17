import type { ComponentType, SVGProps } from 'react';

const sizes = { sm: 14, md: 16, lg: 20, xl: 24 } as const;

/** Icon sizing follows the --icon-* tokens (14/16/20/24). Decorative by default; pass `label` when it carries meaning. */
export function Icon({
  as: Glyph,
  size = 'md',
  label,
  ...props
}: {
  as: ComponentType<SVGProps<SVGSVGElement> & { size?: number | string }>;
  size?: keyof typeof sizes;
  label?: string;
} & SVGProps<SVGSVGElement>) {
  return (
    <Glyph
      width={sizes[size]}
      height={sizes[size]}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      strokeWidth={size === 'sm' ? 2 : 1.75}
      {...props}
    />
  );
}
