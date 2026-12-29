'use client';

/** Invented gyms around every state. Development only. */
import type { ReactNode } from 'react';
import { OwnerFixtures } from '../../po/deck-showcase/OwnerFixtures';
import type { OwnerCase } from '../../po/deck-showcase/ownerCases';
import type { Look, Scene } from './SampleStates';
import { Was } from './Was';
import { Try } from './Try';

const BARE: readonly Scene[] = ['suspended', 'root', 'none'];

export function SampleStates({
  look,
  scene,
  kind,
  children,
}: {
  look: Look;
  scene: Scene;
  kind: OwnerCase;
  children: ReactNode;
}) {
  const view = look === 'was' ? <Was scene={scene} /> : <Try look={look} scene={scene} />;
  if (BARE.includes(scene) && !(look === 'was' && scene === 'none')) return view;
  return (
    <OwnerFixtures
      kind={kind}
      base={`/showcase/wo-states/${look}/${scene}/${kind}`}
    >
      {view}
      {children}
    </OwnerFixtures>
  );
}
