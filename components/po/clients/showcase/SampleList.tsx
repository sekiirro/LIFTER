'use client';

/** The list as both owners get it. What differs is in the port and in the frame around it. */
import type { Country } from '../../../people-in/store';
import { SampleAdd } from '../../../people-in/showcase/SampleAdd';
import { Directory } from '../Directory';
import type { readList } from './read';

export const SampleList = ({
  countries,
  ...read
}: ReturnType<typeof readList> & { countries: Country[] }) => (
  <SampleAdd key={read.ws?.id} countries={countries}>
    <Directory {...read} preferences={null} />
  </SampleAdd>
);
