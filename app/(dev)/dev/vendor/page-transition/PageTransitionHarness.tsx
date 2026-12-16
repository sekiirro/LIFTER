'use client';

import { useState } from 'react';
import {
  PageTransition as UpstreamPageTransition,
  PageTransitionShared as UpstreamShared,
} from '../../../../../components/vendor/animate-ui__page-transition/page-transition';
import {
  PageTransition,
  PageTransitionShared,
} from '../../../../../components/animate-ui/page-transition';

const pages = [
  {
    title: 'Home',
    text: 'Animated primitives for Radix UI, Base UI and React Aria.',
  },
  { title: 'Docs', text: 'The selected transition is Fade.' },
  { title: 'Blog', text: 'Motion stays within the route content boundary.' },
] as const;

function Example({ adapted }: { adapted: boolean }) {
  const [page, setPage] = useState(0);
  const Transition = adapted ? PageTransition : UpstreamPageTransition;
  const Shared = adapted ? PageTransitionShared : UpstreamShared;
  const current = pages[page]!;
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-input bg-background">
      <nav
        aria-label={adapted ? 'LIFTER placement' : 'Upstream demo'}
        className="flex gap-1 border-b border-input p-2"
      >
        {pages.map((item, index) => (
          <button
            type="button"
            key={item.title}
            aria-current={index === page ? 'page' : undefined}
            className="rounded-lg px-3 py-2 text-sm transition-colors hover:bg-muted aria-[current=page]:bg-muted"
            onClick={() => setPage(index)}
          >
            {item.title}
          </button>
        ))}
      </nav>
      <Transition
        effect="fade"
        pageKey={page}
        className="relative flex min-h-56 flex-col justify-end gap-2 p-6"
      >
        {page < 2 ? (
          <Shared
            name={`page-transition-${adapted ? 'lifter' : 'upstream'}-cover`}
            className="absolute end-6 top-6 h-12 w-20 rounded-xl bg-primary"
          />
        ) : null}
        <h2 className="m-0 font-display text-2xl font-semibold">
          {current.title}
        </h2>
        <p className="m-0 max-w-prose text-sm leading-relaxed text-muted-foreground">
          {current.text}
        </p>
      </Transition>
    </section>
  );
}

export function PageTransitionHarness() {
  return (
    <main className="mx-auto grid w-full max-w-6xl gap-6 p-6 lg:grid-cols-2">
      <Example adapted={false} />
      <Example adapted />
    </main>
  );
}
