'use client';

// C42 s87 settings-sidebar-accordion (21st @cnippet-dev 24875). Structure unchanged; P18W deltas: canonical Apple tokens.
import * as Accordion from '@radix-ui/react-accordion';
import {
  Building2,
  ChevronDown,
  SlidersHorizontal,
  User,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '../../lib/utils';

export type SettingsNavItem = {
  id: string;
  label: string;
  href: string;
};

export type SettingsNavSection = {
  value: string;
  label: string;
  icon: 'branding' | 'preferences' | 'account';
  items: SettingsNavItem[];
};

const ICONS: Record<SettingsNavSection['icon'], LucideIcon> = {
  branding: Building2,
  preferences: SlidersHorizontal,
  account: User,
};

export function SettingsSidebarAccordion({
  title,
  navLabel,
  sections,
  activeItem,
  onSelectItem,
}: {
  title?: string;
  navLabel: string;
  sections: SettingsNavSection[];
  activeItem: string;
  onSelectItem?: (id: string) => void;
}) {
  return (
    <aside aria-label={navLabel} className="w-full lg:max-w-xs">
      {title && (
        <p className="mb-3 px-2 text-footnote font-semibold text-label-secondary">
          {title}
        </p>
      )}
      <Accordion.Root
        type="multiple"
        defaultValue={sections.map((section) => section.value)}
        className="space-y-1"
      >
        {sections.map(({ icon, label, value, items }) => {
          const Icon = ICONS[icon];
          return (
            <Accordion.Item className="border-none" key={value} value={value}>
              <Accordion.Header asChild>
                <h2 className="m-0">
                  <Accordion.Trigger className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border-0 bg-transparent px-2 py-2 text-start text-label transition-colors duration-150 hover:bg-fill-quaternary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]">
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className="size-4 shrink-0 text-label-secondary"
                        aria-hidden="true"
                      />
                      <span className="text-subheadline font-medium">
                        {label}
                      </span>
                    </span>
                    <ChevronDown
                      className="size-4 shrink-0 text-label-secondary transition-transform duration-200 motion-reduce:transition-none group-data-[state=open]:rotate-180"
                      aria-hidden="true"
                    />
                  </Accordion.Trigger>
                </h2>
              </Accordion.Header>
              <Accordion.Content className="overflow-hidden pb-1 transition-opacity duration-150 data-[state=closed]:opacity-0 data-[state=open]:opacity-100 motion-reduce:transition-none">
                <ul className="m-0 flex list-none flex-col gap-0.5 p-0 ps-6">
                  {items.map((item) => {
                    const isActive = item.id === activeItem;
                    return (
                      <li key={item.id}>
                        <a
                          href={item.href}
                          aria-current={isActive ? 'location' : undefined}
                          onClick={() => onSelectItem?.(item.id)}
                          className={cn(
                            'flex min-h-11 items-center rounded-md px-2 py-1.5 text-subheadline no-underline transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] lg:min-h-9',
                            isActive
                              ? 'bg-fill-quaternary font-medium text-label'
                              : 'text-label-secondary hover:text-label',
                          )}
                        >
                          {item.label}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </Accordion.Content>
            </Accordion.Item>
          );
        })}
      </Accordion.Root>
    </aside>
  );
}
