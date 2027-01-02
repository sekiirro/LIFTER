'use client';
/** The coach's check-ins on invented people, for product tours and the preview. `scenario`: busy, empty or error. */
import { usePathname, useSearchParams } from 'next/navigation';
import { CheckinsShown } from '../desk/samples/Shown';
import '../desk/desk.css';
import '../desk/review.css';

export function TrainerShowcaseReview() {
  const q = useSearchParams(),
    kase = q.get('scenario') ?? 'busy';
  return (
    <CheckinsShown
      key={kase}
      kase={kase === 'error' ? 'failed' : kase}
      base={(usePathname() ?? '').replace(/\/[^/]+$/, '')}
      start={{ open: q.get('open'), mine: false, find: '', from: null }}
    />
  );
}
