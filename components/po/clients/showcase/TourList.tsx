'use client';

/** The clients list as product tours point at it: a gym's owner, invented people, nothing that reaches a server. */
import { useMemo, type ComponentProps } from 'react';
import { ListPortContext } from '../../../clients-table/port';
import { Directory } from '../Directory';
import { samplePort } from './Sample';

export function TourList(list: ComponentProps<typeof Directory>) {
  const port = useMemo(() => samplePort('plain', 'day'), []);
  return (
    <ListPortContext value={port}>
      <Directory {...list} />
    </ListPortContext>
  );
}
