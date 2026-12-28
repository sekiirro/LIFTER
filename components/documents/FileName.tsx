'use client';

import { useEffect } from 'react';

/**
 * The plan's name as the page's title: browsers offer it as the name of the saved file. It is set here and not in the
 * page's metadata, because reading the plan is an audited export and must happen once. The app's own title arrives a
 * moment later and would replace it, so the head is watched while the book is open.
 */
export function FileName({ children: name }: { children: string }) {
  useEffect(() => {
    let app = '';
    const keep = () => {
      if (document.title === name) return;
      app = document.title || app;
      document.title = name;
    };
    keep();
    const head = new MutationObserver(keep);
    head.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      head.disconnect();
      if (app) document.title = app;
    };
  }, [name]);
  return null;
}
