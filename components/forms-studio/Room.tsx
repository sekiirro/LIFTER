'use client';

/** The page itself: the list of forms, or one form with its sending and its replies. Whoever stands behind it is not its concern. */
import { MotionConfig } from 'motion/react';
import { Tooltip } from 'radix-ui';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { Editor } from './Editor';
import { GlyphPaint } from './glyphs';
import { Library } from './Library';
import { arrive, depart } from './move';
import { useStudio, type Place } from './shared/studio';
import { Toasts } from './ui';

/** Going somewhere: the drawings remember where they were, so the next page can bring them home. */
export function useGo() {
  const { go, page } = useStudio();
  return useCallback(
    (next: Partial<Place>) => {
      depart(((next.view ?? page) === 'library') !== (page === 'library'));
      go(next);
    },
    [go, page],
  );
}

export function Room() {
  const { page, form, dir, load } = useStudio();
  const place =
    form && load === 'ready' && page !== 'library'
      ? `form-${form.draft.id}`
      : 'library';
  const root = useRef<HTMLDivElement>(null);
  const last = useRef(place);
  useLayoutEffect(() => {
    if (last.current === place) return;
    last.current = place;
    window.scrollTo(0, 0);
    if (root.current) arrive(root.current);
  }, [place]);
  return (
    <MotionConfig reducedMotion="user">
      <Tooltip.Provider delayDuration={380} skipDelayDuration={250}>
        <main
          ref={root}
          className="fr-studio fr-page"
          dir={dir}
          data-tour="forms-studio"
        >
          <GlyphPaint />
          {place === 'library' ? (
            <Library />
          ) : (
            <Editor key={form!.draft.id} form={form!} />
          )}
          <Toasts />
        </main>
      </Tooltip.Provider>
    </MotionConfig>
  );
}
