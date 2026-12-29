'use client';
/** The clients list as a gym's owner gets it: the shared list behind their own door. */
import type { ComponentProps } from 'react';
import { GYM, ListPortContext } from '../../clients-table/port';
import { Directory } from './Directory';

export const GymDirectory = (list: ComponentProps<typeof Directory>) => (
  <ListPortContext value={GYM}>
    <Directory {...list} />
  </ListPortContext>
);
