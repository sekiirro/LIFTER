'use client';

/** Registration links on invented records. Development only. */
import { useState } from 'react';
import { LiveLinks } from '../LiveLinks';
import type { Over } from '../RegistrationLinks';
import { firstFor, pageFor } from './samples';
import type { LinksQuery } from '../../../../lib/platform-owner/registration-links';

function answer(scene: string) {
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
}: {
  scene: string;
  start?: string;
  over?: Over;
}) {
  const [first] = useState(() => {
    if (typeof window !== 'undefined') answer(scene);
    return Promise.resolve(firstFor(scene));
  });
  return <LiveLinks ws="ws-nile" first={first} start={start} over={over} />;
}
