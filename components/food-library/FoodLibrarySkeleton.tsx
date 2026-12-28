import { Apple, ClipboardList } from 'lucide-react';
import { dirFor, type Locale } from '../../lib/design/preferences';
import { PageHeader } from '../ds/PageHeader';
import { Skeleton } from '../ds/Skeleton';
import './skeleton.css';

export function FoodLibrarySkeleton({
  title,
  status,
  locale = 'en',
  variant = 'foods',
  rows = 8,
}: {
  title: string;
  status: string;
  locale?: Locale;
  variant?: 'foods' | 'templates' | 'form';
  rows?: number;
}) {
  const directory = variant !== 'form';
  return (
    <main
      dir={dirFor(locale)}
      className="fl-skeleton"
      data-directory={directory || undefined}
    >
      <PageHeader
        icon={variant === 'templates' ? <ClipboardList /> : <Apple />}
        title={title}
        subtitle={<Skeleton className="h-4 w-64 max-w-full" />}
        actions={
          variant === 'foods' ? <Skeleton className="h-8 w-24" /> : undefined
        }
      />
      <span role="status" className="sr-only">
        {status}
      </span>
      <div
        aria-busy="true"
        aria-hidden
        className={directory ? 'fl-panels' : 'fl-author-grid'}
      >
        <div className="fl-card fl-list">
          {directory && (
            <>
              <div className="fl-toolbar">
                <Skeleton className="h-[38px] flex-1" />
                <Skeleton className="h-8 w-36" />
              </div>
              <div className="fl-filters">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-7 w-14" />
              </div>
            </>
          )}
          <div className="fl-scroll">
            {Array.from({ length: directory ? rows : 5 }, (_, index) => (
              <div
                key={index}
                className="flex min-h-[60px] items-center gap-4 px-4"
              >
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-4 w-48 max-w-full" />
                  <Skeleton className="h-3 w-32 max-w-full" />
                </div>
                <Skeleton className="h-4 w-14" />
                <Skeleton className="hidden h-4 w-14 sm:block" />
              </div>
            ))}
          </div>
        </div>
        <div className="fl-card fl-desktop-skeleton p-5">
          <Skeleton className="h-6 w-[70%]" />
          <Skeleton className="mt-2 h-3 w-[40%]" />
          <Skeleton className="mt-5 h-9 w-full" />
          <Skeleton className="mt-5 h-4 w-[65%]" />
          <Skeleton className="mt-5 h-32 w-full" />
        </div>
      </div>
    </main>
  );
}
