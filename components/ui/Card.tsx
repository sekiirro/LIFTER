import type { HTMLAttributes } from 'react';
import { Surface } from './Surface';

export function Card({
  as: Tag = 'div',
  elevated = false,
  className,
  ...props
}: HTMLAttributes<HTMLElement> & {
  as?: 'div' | 'article' | 'section';
  elevated?: boolean;
}) {
  return (
    <Surface
      as={Tag}
      {...props}
      tone={elevated ? 'raised' : 'default'}
      className={['p-4 sm:p-6', className].filter(Boolean).join(' ')}
    />
  );
}
