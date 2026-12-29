'use client';

/** Home on invented people, for the pictures of product tours. It can be looked at and opened; nothing is ever sent. */
import { useMemo } from 'react';
import { sample } from '../day/samples';
import { DayProvider, type DayPort } from '../day/store';
import { Line } from '../light/Line';

const day = sample('busy');
const port: DayPort = {
  again: async () => day,
  after: async () => null,
  look: async (item) => item,
  approve: async () => 'denied',
  record: async () => 'denied',
  count: () => {},
};
export function TourDay({ workspace }: { workspace: string }) {
  const first = useMemo(
    () => ({ ...day, gym: { id: workspace } }),
    [workspace],
  );
  return (
    <DayProvider first={first} port={port} who="tour">
      <Line />
    </DayProvider>
  );
}
