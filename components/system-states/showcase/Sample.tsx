'use client';

/** Invented gyms around every state. Development only. */
import type { ReactNode } from 'react';
import { OwnerFixtures } from '../../po/deck-showcase/OwnerFixtures';
import type { OwnerCase } from '../../po/deck-showcase/ownerCases';
import type { Look, Scene } from './SampleStates';
import { Try } from './Try';
import { Was } from './Was';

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
  const base = `/showcase/wo-states/${look}/${scene}/${kind}`;
  if (look !== 'was')
    return (
      <Try look={look} scene={scene} kind={kind} base={base}>
        {children}
      </Try>
    );
  const view = <Was scene={scene} />;
  if (scene === 'suspended' || scene === 'root') return view;
  return (
    <OwnerFixtures kind={kind} base={base}>
      {view}
      {children}
    </OwnerFixtures>
  );
}
