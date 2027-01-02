'use client';

/** The list as both owners and a coach get it. What differs is in the port and in the frame around it. */
import type { Country } from '../../../people-in/store';
import { SampleAdd } from '../../../people-in/showcase/SampleAdd';
import { CoachList } from '../../../tp/clients/CoachDirectory';
import { Directory } from '../Directory';
import type { readList } from './read';

export const SampleList = ({
  countries,
  coach = false,
  ...read
}: ReturnType<typeof readList> & { countries: Country[]; coach?: boolean }) =>
  coach && read.ws ? (
    <CoachList {...read} ws={read.ws} preferences={null} />
  ) : (
    <SampleAdd key={read.ws?.id} countries={countries}>
      <Directory {...read} preferences={null} />
    </SampleAdd>
  );
