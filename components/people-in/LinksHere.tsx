'use client';

/** What the registration links of one gym know, asked for when somebody first opens that tab and not before. */
import { useEffect, useState, type ReactNode } from 'react';
import { readLinksAction } from '../../app/(app)/po-registration-links';
import type { LinksFirst } from '../../lib/platform-owner/registration-links';
import { LinksProvider } from '../po/links/store';

function later() {
  let tell: (x: LinksFirst | null) => void = () => undefined;
  const first = new Promise<LinksFirst | null>((r) => {
    tell = r;
  });
  return { first, tell };
}
export function LinksHere({
  ws,
  children,
}: {
  ws: string;
  children: ReactNode;
}) {
  const [{ first, tell }] = useState(later);
  useEffect(() => {
    void readLinksAction(ws)
      .catch(() => null)
      .then(tell);
  }, [ws, tell]);
  return (
    <LinksProvider ws={ws} first={first}>
      {children}
    </LinksProvider>
  );
}
