'use client';

import type { LinksFirst } from '../../../lib/platform-owner/registration-links';
import { RegistrationLinks } from './RegistrationLinks';
import { LinksProvider } from './store';
import './base.css';
import './links.css';
import './dialog.css';
import './story.css';
import './filter.css';

export function LiveLinks({
  ws,
  first,
  start,
  onLeave,
}: {
  ws: string;
  /** Streamed by the page, so the list is on its way before this code has loaded. */
  first: Promise<LinksFirst | null>;
  /** A package chosen on another page: a link for it is begun as soon as the page is ready. */
  start?: string;
  /** Where to go when that link isn't made after all. */
  onLeave?: () => void;
}) {
  return (
    <LinksProvider key={ws} ws={ws} first={first}>
      <RegistrationLinks start={start} onLeave={onLeave} />
    </LinksProvider>
  );
}

/** The same page while its address is still opening. */
const LATER = new Promise<null>(() => {});
export const OpeningLinks = () => <LiveLinks ws="" first={LATER} />;
