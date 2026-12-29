'use client';

import { useRef } from 'react';
import { gymPageCss, deriveGymLight } from '../../../lib/design/gym-light';
import { RouteLoading } from '../../shell/wo/RouteLoading';
import { StateView, type Kind, type Lay } from '../StateView';
import type { Look, Scene } from './SampleStates';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const KIND: Partial<Record<Scene, Kind>> = {
  root: 'lost',
  lost: 'lost',
  denied: 'denied',
  failed: 'failed',
  suspended: 'suspended',
  none: 'none',
};

/** Invented answers: the first two tries fail, the third brings the page. */
export function Try({ look, scene }: { look: Look; scene: Scene }) {
  const n = useRef(0);
  const kind = KIND[scene];
  if (!kind) return <RouteLoading />;
  const alone = scene === 'root' || scene === 'suspended' || scene === 'none';
  return (
    <>
      {alone ? (
        <style>{gymPageCss(deriveGymLight(null))}</style>
      ) : null}
      <StateView
        kind={kind}
        lay={look as Lay}
        alone={alone}
        ask={async () => {
          await wait(1500);
          return ++n.current > 2;
        }}
      />
    </>
  );
}
