'use client';

/** The studio on made-up tours. Saving is pretended here, in this tab only: slow, refused or fine, by scene. */
import { useSearchParams } from 'next/navigation';
import { useMemo, useRef } from 'react';
import { useShellCopy } from '../../shell/wo/hooks';
import {
  CROWD,
  RELEASES,
  REDESIGN,
  REDESIGN_ADDS,
  toursFor,
  type Scene,
} from './fixtures';
import { known, knownWithout } from './known';
import { Studio } from './Studio';
import type { ToursPort, Written } from './store';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ToursShowcase({ scene }: { scene: Scene }) {
  const { locale } = useShellCopy();
  const params = useSearchParams();
  const data = useMemo(() => toursFor(scene, locale), [scene, locale]);
  const refused = useRef(0);
  const port = useMemo<ToursPort>(() => {
    const save = async (_: unknown, revision: number): Promise<Written> => {
      await wait(scene === 'slow' ? 4000 : 350);
      if (scene === 'clash' && refused.current < 1) {
        refused.current += 1;
        return { ok: false, code: 'conflict' };
      }
      if (scene === 'savefail' && refused.current < 3) {
        refused.current += 1;
        return { ok: false, code: 'unavailable' };
      }
      return {
        ok: true,
        revision: revision + 1,
        updatedAt: new Date().toISOString(),
      };
    };
    return {
      save,
      draft: save,
      discard: save,
      read: async (id) => {
        const was = data.tours.find((t) => t.id === id);
        if (scene !== 'clash' || !was)
          return {
            ok: false,
            code: scene === 'clash' ? 'gone' : 'unavailable',
          };
        const title = {
          en: 'Words from the other window',
          ar: 'كلام من الشاشة التانية',
        };
        const steps = was.steps.map((s, i) => (i ? s : { ...s, title }));
        return {
          ok: true,
          tour: { ...was, steps, revision: 9, draft: null },
        };
      },
      remove: async (id) => {
        await wait(scene === 'slow' ? 3000 : 300);
        if (scene === 'savefail') return { ok: false, code: 'unavailable' };
        const held = RELEASES.some(
          (r) =>
            r.tourIds.includes(id) &&
            (r.status === 'published' || r.status === 'scheduled'),
        );
        return held ? { ok: false, code: 'tour_in_use' } : { ok: true };
      },
    };
  }, [scene, data]);
  const redesign = useMemo(
    () =>
      scene === 'redesign' ? { gone: REDESIGN, adds: REDESIGN_ADDS } : null,
    [scene],
  );
  return (
    <Studio
      key={scene}
      locale={locale}
      tours={data.tours}
      releases={data.releases}
      load={
        scene === 'loading' ? 'loading' : scene === 'error' ? 'error' : 'ready'
      }
      onReload={() => window.location.reload()}
      port={port}
      known={redesign ? knownWithout(redesign.gone, redesign.adds) : known}
      keep={`lifter.showcase.tours.${scene}`}
      redesign={redesign}
      brand={params.get('brand')}
      roles={scene === 'crowd' ? CROWD : undefined}
      releasesHref={`/showcase/product-tours/${scene}/studio/releases`}
    />
  );
}
