import type { ReactNode } from 'react';

/** Page section: title + hint above, content below. Flat headings; the grouped surface is the content's own. */
export function SettingsSection({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="grid min-w-0 scroll-mt-24 gap-3"
    >
      <header className="grid gap-0.5 px-1">
        <h2 id={`${id}-title`} className="m-0 text-title-3 text-label">
          {title}
        </h2>
        {hint ? (
          <p className="m-0 text-footnote text-label-secondary">{hint}</p>
        ) : null}
      </header>
      {children}
    </section>
  );
}

export const settingsGroup =
  'grid min-w-0 gap-4 rounded-xl bg-grouped-secondary p-4 continuous sm:p-5';
