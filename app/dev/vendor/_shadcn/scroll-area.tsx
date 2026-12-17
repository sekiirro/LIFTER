'use client';
import * as React from 'react';
import { ScrollArea as S } from 'radix-ui';
import { cn } from './utils';
export const ScrollArea = React.forwardRef<React.ElementRef<typeof S.Root>, React.ComponentPropsWithoutRef<typeof S.Root>>(({ className, children, ...p }, r) => (
  <S.Root ref={r} className={cn('relative overflow-hidden', className)} {...p}><S.Viewport className="size-full rounded-[inherit]">{children}</S.Viewport><S.Scrollbar orientation="vertical" className="flex w-2.5 touch-none p-px"><S.Thumb className="relative flex-1 rounded-full bg-border" /></S.Scrollbar><S.Corner /></S.Root>
));
export const ScrollBar = S.Scrollbar;
