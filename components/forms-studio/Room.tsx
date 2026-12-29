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

/** How far down the list was when a form was opened from it: coming back lands there again. */
let listAt = 0;

/** Going somewhere: the drawings remember where they were, so the next page can bring them home. */
export function useGo() {
  const { go, page } = useStudio();
  return useCallback(
    (next: Partial<Place>) => {
      if (page === 'library' && (next.view ?? page) !== 'library')
        listAt = window.scrollY;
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
    const from = last.current.replace(/^form-/, '');
    last.current = place;
    window.scrollTo(0, place === 'library' ? listAt : 0);
    if (!root.current) return;
    arrive(root.current);
    // What was pressed went with the page it stood on: the keyboard goes on from the form's name, and back at its row.
    if (document.activeElement !== document.body) return;
    root.current
      .querySelector<HTMLElement>(
        place === 'library'
          ? `[data-surface="${CSS.escape(from)}"] h3 button`
          : 'h1',
      )
      ?.focus({ preventScroll: true });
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
