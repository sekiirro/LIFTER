'use client';

/* A page beside the versions, or in their place: one template, or one version, with the way back and what can be done. */
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Scroll } from './Scroll';
import { useArrival } from './ui';

export function LookPage({
  title,
  says,
  back,
  onBack,
  actions,
  children,
  footer,
}: {
  title: ReactNode;
  says?: ReactNode;
  back: string;
  onBack: () => void;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const heading = useArrival<HTMLHeadingElement>();
  return (
    <section
      className="nx-lookpage"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.stopPropagation();
        onBack();
      }}
    >
      <header>
        <button
          type="button"
          className="nx-icon"
          aria-label={back}
          title={back}
          onClick={onBack}
        >
          <ChevronLeft size={18} className="nx-mirror" aria-hidden />
        </button>
        <div>
          <h4 ref={heading} tabIndex={-1}>
            {title}
          </h4>
          {says && <small>{says}</small>}
        </div>
        {actions}
      </header>
      <Scroll className="nx-lookpage-in">{children}</Scroll>
      {footer && <footer>{footer}</footer>}
    </section>
  );
}
