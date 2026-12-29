'use client';

import { MotionConfig } from 'motion/react';
import { useState } from 'react';
import { livePort } from '../documents/live-port';
import type { BooksPort } from '../documents/port';
import { BooksProvider } from '../documents/store';
import type { StudioModel } from '../../../lib/platform-owner/workspace-studio-model';
import { useTyping } from '../settings/useTyping';
import { Glances } from './Glance';
import { Failed, Skeleton } from './states';
import { liveLook } from './live-look';
import type { StudioLookPort } from './look-port';
import { StudioProvider, useStudioFrame } from './store';
import { Year } from './Year';
import './studio.css';
import './glance.css';
import './year.css';
import './history.css';
import './seats.css';
import './team.css';
import './features.css';
import './look.css';

export function LiveStudio({
  id,
  first,
  books,
  look,
}: {
  id: string;
  first: Promise<StudioModel | null>;
  /** Where the plan books are kept, when it is not the server. */
  books?: BooksPort;
  look?: StudioLookPort;
}) {
  const [port] = useState(() => books ?? livePort(id));
  const [own] = useState(() => look ?? liveLook(id));
  return (
    <MotionConfig reducedMotion="user">
      <StudioProvider key={id} id={id} first={first} look={own}>
        <BooksProvider key={id} port={port}>
          <Page />
        </BooksProvider>
      </StudioProvider>
    </MotionConfig>
  );
}

/** The same page while its address is still opening. */
export function OpeningStudio() {
  return (
    <main className="st">
      <Skeleton />
    </main>
  );
}

function Page() {
  const { status, stale } = useStudioFrame();
  useTyping();
  return (
    <main className="st" data-stale={stale || undefined}>
      <Glances>
        {status === 'loading' ? (
          <Skeleton />
        ) : status === 'failed' ? (
          <Failed />
        ) : (
          <Year />
        )}
      </Glances>
    </main>
  );
}
