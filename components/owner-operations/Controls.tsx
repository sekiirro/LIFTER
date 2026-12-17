'use client';

import { useRouter } from 'next/navigation';
import { useTransition, type ReactNode } from 'react';
import { SegmentedControl, TabPanel, Tabs } from '../ui/InteractiveControls';
import MorphingPageDots from '../ui/MorphingPageDots';

type Props = {
  options: { value: string; label: string; href: string }[];
  value: string;
  label: string;
  loadingLabel: string;
  dir: 'rtl' | 'ltr';
};

export function RouteControl({
  options,
  value,
  label,
  loadingLabel,
  dir,
  children,
}: Props & { children?: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const change = (next: string) => {
    const target = options.find((option) => option.value === next);
    if (target)
      startTransition(() => router.push(target.href, { scroll: false }));
  };
  const control = { options, value, label, dir, onValueChange: change };
  return (
    <>
      {children ? (
        <Tabs {...control}>
          <TabPanel value={value} aria-busy={pending} className="mt-6">
            {children}
          </TabPanel>
        </Tabs>
      ) : (
        <SegmentedControl {...control} />
      )}
      {pending && (
        <span className="sr-only" role="status">
          {loadingLabel}
        </span>
      )}
    </>
  );
}

export function OperationsPager({
  links,
  page,
  label,
  previousLabel,
  nextLabel,
  pageLabel,
}: {
  links: string[];
  page: number;
  label: string;
  previousLabel: string;
  nextLabel: string;
  pageLabel: string;
}) {
  const router = useRouter();
  return (
    <MorphingPageDots
      page={page}
      total={links.length}
      label={label}
      previousLabel={previousLabel}
      nextLabel={nextLabel}
      pageLabel={(count) => pageLabel.replace('{count}', String(count))}
      onPageChange={(next) => {
        if (links[next]) router.push(links[next], { scroll: false });
      }}
    />
  );
}
