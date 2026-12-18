'use client';

import * as Radio from '@radix-ui/react-radio-group';
import * as Switch from '@radix-ui/react-switch';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  useId,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/utils';

const control =
  'relative isolate min-h-11 min-w-11 rounded-lg border-0 bg-transparent px-3 font-medium text-foreground';
type Option = { value: string; label: ReactNode };
type Selection = {
  options: readonly Option[];
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  dir?: 'ltr' | 'rtl';
};

export function Tooltip({
  trigger,
  label,
}: {
  trigger: ReactElement;
  label: string;
}) {
  return (
    <TooltipPrimitive.Provider>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{trigger}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            sideOffset={6}
            className="z-[var(--z-popover)] rounded-lg border border-input bg-popover px-3 py-2 text-sm text-popover-foreground"
          >
            {label}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

export function Tabs({
  options,
  value,
  onValueChange,
  label,
  dir,
  children,
}: Selection & { children: ReactNode }) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <TabsPrimitive.Root value={value} onValueChange={onValueChange} dir={dir}>
      <TabsPrimitive.List
        aria-label={label}
        className="flex max-w-full gap-1 overflow-auto border-b border-input"
      >
        <LayoutGroup id={id}>
          {options.map((option) => (
            <TabsPrimitive.Trigger
              key={option.value}
              value={option.value}
              className={control}
            >
              {option.label}
              {option.value === value && (
                <motion.span
                  layoutId={reduce ? undefined : 'indicator'}
                  className="absolute inset-x-1 bottom-0 h-0.5 rounded bg-ring"
                />
              )}
            </TabsPrimitive.Trigger>
          ))}
        </LayoutGroup>
      </TabsPrimitive.List>
      {children}
    </TabsPrimitive.Root>
  );
}
export const TabPanel = TabsPrimitive.Content;

export function SegmentedControl({
  options,
  value,
  onValueChange,
  label,
  dir,
}: Selection) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <Radio.Root
      aria-label={label}
      value={value}
      onValueChange={onValueChange}
      dir={dir}
      className="ui-glass inline-flex flex-wrap gap-1 rounded-xl p-1"
    >
      <LayoutGroup id={id}>
        {options.map((option) => (
          <Radio.Item
            key={option.value}
            value={option.value}
            className={cn(
              control,
              option.value === value && 'text-primary-foreground',
            )}
          >
            {option.value === value && (
              <motion.span
                layoutId={reduce ? undefined : 'thumb'}
                className="absolute inset-0 -z-10 rounded-lg bg-primary"
              />
            )}
            {option.label}
          </Radio.Item>
        ))}
      </LayoutGroup>
    </Radio.Root>
  );
}

export function Toggle({
  className,
  ...props
}: ComponentProps<typeof Switch.Root>) {
  return (
    <Switch.Root
      {...props}
      className={cn(
        'ui-glass grid min-h-11 w-20 items-center rounded-full px-1 text-foreground data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground',
        className,
      )}
    >
      <Switch.Thumb className="size-8 rounded-full border border-input bg-background transition-[margin] data-[state=checked]:ms-8" />
    </Switch.Root>
  );
}

export function FloatingToolbar({
  label,
  children,
  detail,
}: {
  label: string;
  children: ReactNode;
  detail?: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      role="group"
      aria-label={label}
      layout={!reduce}
      className="ui-glass inline-flex max-w-full flex-col gap-2 rounded-2xl p-2 text-foreground"
    >
      {detail && (
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
        >
          {detail}
        </motion.div>
      )}
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </motion.div>
  );
}
