'use client';

/**
 * While a phone's keyboard is up, the shell's floating card and tabs step aside (`html[data-typing]`), so nothing
 * stands between a field and the keyboard. Both ways a browser makes room are seen: the page shrinks, or only what is
 * visible of it does. Where neither happens (a tablet with its own keyboard) the shell stays.
 */
import { useEffect } from 'react';
import './typing.css';

const FIELDS =
  'input:not([type=radio],[type=checkbox],[type=file],[type=range],[type=color],[type=button]),textarea';

export function useTyping() {
  useEffect(() => {
    const root = document.documentElement;
    const view = window.visualViewport;
    let tall = window.innerHeight;
    let wide = window.innerWidth;
    const read = () => {
      /* Turned over: what was tall before says nothing now. */
      if (window.innerWidth !== wide) {
        wide = window.innerWidth;
        tall = window.innerHeight;
      }
      tall = Math.max(tall, window.innerHeight);
      const zoomed = (view?.scale ?? 1) > 1.02;
      const left = zoomed ? tall : (view?.height ?? window.innerHeight);
      const writing = document.activeElement?.matches(FIELDS) ?? false;
      root.toggleAttribute('data-typing', writing && tall - left > 120);
    };
    /* After the browser has moved the focus. */
    const later = () => window.setTimeout(read, 0);
    window.addEventListener('resize', read);
    view?.addEventListener('resize', read);
    document.addEventListener('focusin', read);
    document.addEventListener('focusout', later);
    return () => {
      window.removeEventListener('resize', read);
      view?.removeEventListener('resize', read);
      document.removeEventListener('focusin', read);
      document.removeEventListener('focusout', later);
      root.removeAttribute('data-typing');
    };
  }, []);
}
