'use client';

/** Invented gyms around every state. Development only. */
import type { ReactNode } from 'react';
import type { OwnerCase } from '../../po/deck-showcase/ownerCases';
import type { Look, Scene } from './SampleStates';
import { Try } from './Try';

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
  return (
    <Try scene={scene} kind={kind} base={base}>
      {children}
    </Try>
  );
}
