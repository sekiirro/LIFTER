import { preload } from 'react-dom';

/** The same file `Peep` reads once the page is alive. Asked for with the page itself, so people do not come in after their names. */
const PARTS = new URL('../../po/people/peeps.json', import.meta.url);
export const bringPeople = () => {
  const at = PARTS.pathname;
  /* Only where the address is one a browser can ask for. */
  if (at.startsWith('/_next/'))
    preload(at, { as: 'fetch', crossOrigin: 'anonymous' });
};
