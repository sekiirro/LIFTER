'use client';

/** Registration links on invented records. Development only. */
import { useState } from 'react';
import { LiveLinks } from '../LiveLinks';
import type { Over } from '../RegistrationLinks';
import { firstFor, OFFERS, pageFor } from './samples';
import type { LinkOffer } from '../../../../lib/registration-links/list-model';
import type { LinksQuery } from '../../../../lib/platform-owner/registration-links';

export function answerLinks(scene: string) {
  const real = window.fetch as typeof fetch & { links?: true };
  if (real.links) return;
  window.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.includes('/api/po-registration-links')) return real(input, init);
      const { query } = JSON.parse(String(init?.body)) as { query: LinksQuery };
      await new Promise((r) => setTimeout(r, 220));
      return Response.json(pageFor(scene, query));
    },
    { links: true as const },
  );
}

export function SampleLinks({
  scene,
  start,
  over,
  offers,
}: {
  scene: string;
  start?: string;
  over?: Over;
  /** What is on sale on the page that asks. */
  offers?: LinkOffer[];
}) {
  const [first] = useState(() => {
    if (typeof window !== 'undefined') {
      answerLinks(scene);
      /* The tests answer for the server, with the very package that was asked for. */
      Object.assign(window, { sampleOffers: offers ?? OFFERS });
    }
    const first = firstFor(scene);
    return Promise.resolve(first && offers ? { ...first, offers } : first);
  });
  return <LiveLinks ws="ws-nile" first={first} start={start} over={over} />;
}
