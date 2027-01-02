'use client';
/** The owners' head of a Lab, which also knows the clients a coach chose to go through. */
import type { ComponentProps } from 'react';
import { LabHead } from '../../po/clients/LabHead';
import { useChosenPlace } from '../clients/chosen';

export function CoachLabHead(head: ComponentProps<typeof LabHead>) {
  return (
    <LabHead {...head} place={useChosenPlace(head.list, head.id, head.place)} />
  );
}
