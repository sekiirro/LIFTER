'use client';

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { ResponsiveDialog } from '../../../components/ui/ResponsiveDialog';

export function ExerciseEditorDialog({
  title,
  closeLabel,
  href,
  children,
}: {
  title: string;
  closeLabel: string;
  href: string;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open) router.replace(href);
      }}
      title={title}
      closeLabel={closeLabel}
    >
      {children}
    </ResponsiveDialog>
  );
}
