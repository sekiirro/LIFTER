'use client';
/** The coach's food requests on invented people, for product tours and the preview. `scenario`: busy, empty or error. */
import { usePathname, useSearchParams } from 'next/navigation';
import { FoodShown } from '../desk/samples/Shown';
import '../desk/desk.css';
import '../desk/review.css';
import '../desk/food.css';

export function TrainerShowcaseRequests() {
  const q = useSearchParams(),
    kase = q.get('scenario') ?? 'busy';
  return (
    <FoodShown
      key={kase}
      kase={kase === 'error' ? 'failed' : kase}
      base={(usePathname() ?? '').replace(/\/[^/]+$/, '')}
      start={{ open: q.get('open'), mine: false, find: '', item: null }}
    />
  );
}
