import { notFound } from 'next/navigation';
import { Foundations } from './Foundations';

/** Dev-only foundations showcase (S91 W0-S1). 404 in production. */
export default function FoundationsPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <Foundations />;
}
