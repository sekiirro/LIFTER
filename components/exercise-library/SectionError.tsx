'use client';

import { TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '../ds/Button';

/** Inline fetch-error for one section (header and tabs stay). Distinct from permission-denied and not-found (ERR-01/02). */
export function SectionError({
  title,
  body,
  retryLabel,
}: {
  title: string;
  body: string;
  retryLabel: string;
}) {
  const router = useRouter();
  return (
    <div
      role="alert"
      className="flex min-w-0 flex-col items-start gap-3 rounded-xl bg-fill-quaternary p-5"
    >
      <TriangleAlert
        aria-hidden
        className="size-6 text-[var(--sys-orange-text)]"
      />
      <div className="grid gap-1">
        <h2 className="m-0 text-headline text-label">{title}</h2>
        <p className="m-0 text-subheadline text-label-secondary">{body}</p>
      </div>
      <Button variant="tinted" size="lg" onClick={() => router.refresh()}>
        {retryLabel}
      </Button>
    </div>
  );
}
