import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { NobodyAnswers } from '../../components/system-states/live';
import { UNAVAILABLE_HEADER } from '../../lib/auth/session';

export const metadata: Metadata = { title: 'LIFTER' };

/**
 * In place of any page while the question "who is this" gets no answer. The address stays, nothing is read, nothing is
 * said about the account. By itself it is no page.
 */
export default async function Unavailable() {
  if ((await headers()).get(UNAVAILABLE_HEADER) !== '1') notFound();
  return <NobodyAnswers />;
}
