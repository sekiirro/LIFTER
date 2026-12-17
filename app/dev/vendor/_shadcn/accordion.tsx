'use client';
import * as React from 'react';
import { Accordion as A } from 'radix-ui';
import { cn } from './utils';
export const Accordion = A.Root;
export const AccordionItem = React.forwardRef<React.ElementRef<typeof A.Item>, React.ComponentPropsWithoutRef<typeof A.Item>>(({ className, ...p }, r) => <A.Item ref={r} className={cn('border-b', className)} {...p} />);
export const AccordionTrigger = React.forwardRef<React.ElementRef<typeof A.Trigger>, React.ComponentPropsWithoutRef<typeof A.Trigger>>(({ className, children, ...p }, r) => <A.Header className="flex"><A.Trigger ref={r} className={cn('flex flex-1 items-center justify-between py-4 text-sm font-medium', className)} {...p}>{children}</A.Trigger></A.Header>);
export const AccordionContent = React.forwardRef<React.ElementRef<typeof A.Content>, React.ComponentPropsWithoutRef<typeof A.Content>>(({ className, children, ...p }, r) => <A.Content ref={r} className="overflow-hidden text-sm" {...p}><div className={cn('pb-4 pt-0', className)}>{children}</div></A.Content>);
