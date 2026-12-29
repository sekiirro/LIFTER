'use client';

/** The list as both owners get it. What differs is in the port and in the frame around it. */
import { Directory } from '../Directory';
import type { readList } from './read';

export const SampleList = (read: ReturnType<typeof readList>) => (
  <Directory {...read} preferences={null} />
);
