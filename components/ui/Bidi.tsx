import type { ReactNode } from 'react';

export function Bidi({
  children,
  dir = 'auto',
  className,
}: {
  children: ReactNode;
  dir?: 'ltr' | 'rtl' | 'auto';
  className?: string;
}) {
  return (
    <bdi dir={dir} className={className}>
      {children}
    </bdi>
  );
}
