'use client';

/*
 * Sort dropdown. Motion ported from 21st.dev "Great UI Animated Select" (#23394, MIT):
 * spring chevron path morph and staggered spring items. Menu behaviour (keyboard, focus,
 * RTL, dismissal) stays on the shared Radix menu; colours and radii are LIFTER tokens.
 */
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { Menu, MenuContent, MenuTrigger } from '../ds/Overlays';

const spring = { type: 'spring', stiffness: 260, damping: 22 } as const;

export function SortMenu<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const reduce = Boolean(useReducedMotion());
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);
  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger asChild>
        <button
          type="button"
          className="fl-sort ds-press"
          aria-label={`${label}: ${current?.label ?? ''}`}
        >
          <span>{current?.label}</span>
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <motion.path
              initial={false}
              animate={{ d: open ? 'M 6 14 L 12 8' : 'M 6 10 L 12 16' }}
              transition={reduce ? { duration: 0 } : spring}
            />
            <motion.path
              initial={false}
              animate={{ d: open ? 'M 12 8 L 18 14' : 'M 12 16 L 18 10' }}
              transition={reduce ? { duration: 0 } : spring}
            />
          </svg>
        </button>
      </MenuTrigger>
      <MenuContent align="end" className="min-w-48">
        <DropdownMenu.RadioGroup
          value={value}
          onValueChange={(next) => onChange(next as T)}
        >
          {options.map((option, index) => (
            <DropdownMenu.RadioItem
              key={option.value}
              value={option.value}
              asChild
            >
              <motion.div
                className="fl-sort-item"
                initial={reduce ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...spring, delay: index * 0.035 }}
              >
                <span>{option.label}</span>
                <DropdownMenu.ItemIndicator>
                  <Check aria-hidden size={15} />
                </DropdownMenu.ItemIndicator>
              </motion.div>
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
      </MenuContent>
    </Menu>
  );
}
