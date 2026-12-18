'use client';

/*
 * WO Exercise library frame (P17W, W9 from scratch): flat page header (back link, title, one-line context, actions) and
 * the C35 Exercises | Templates tabs (WO only). Tabs navigate by URL (?tab=), always keeping ?workspace=.
 */
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { dirFor, type Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { libraryHref } from '../../lib/exercise-library/model';
import { AnimatedNavTabs } from '../ui/AnimatedNavTabs';

export type ExerciseTab = 'exercises' | 'templates';

export function ExerciseLibraryFrame({
  locale,
  workspaceId,
  tab,
  title,
  subtitle,
  actions,
  back,
  children,
}: {
  locale: Locale;
  workspaceId: string | null;
  /** null = no tab bar (detail, add, variations). */
  tab: ExerciseTab | null;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
  children: ReactNode;
}) {
  const m = getMessages(locale);
  const router = useRouter();
  const dir = dirFor(locale);
  return (
    <main
      dir={dir}
      lang={locale}
      className="mx-auto flex w-full max-w-[var(--content-width)] min-w-0 scroll-pb-24 flex-col gap-5 px-4 pt-6 pb-24 md:px-5 md:py-8"
    >
      <header className="flex min-w-0 flex-col gap-3">
        {back}
        <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="grid min-w-0 gap-1">
            <h1 className="m-0 text-title-1 text-label [overflow-wrap:anywhere]">
              {title}
            </h1>
            {subtitle ? (
              <p className="m-0 max-w-[60ch] text-subheadline text-label-secondary">
                {subtitle}
              </p>
            ) : null}
          </div>
          {actions ? (
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              {actions}
            </div>
          ) : null}
        </div>
      </header>
      {tab ? (
        <AnimatedNavTabs
          dir={dir}
          label={m['s93.ex.sections']}
          value={tab}
          onValueChange={(next) =>
            router.push(
              libraryHref({
                workspaceId,
                tab: next === 'templates' ? 'templates' : null,
              }),
              { scroll: false },
            )
          }
          items={[
            { id: 'exercises', label: m['s93.ex.tabExercises'] },
            { id: 'templates', label: m['s93.ex.tabTemplates'] },
          ]}
          panelContent={
            <div className="grid min-w-0 gap-4 pt-2">{children}</div>
          }
        />
      ) : (
        children
      )}
    </main>
  );
}
