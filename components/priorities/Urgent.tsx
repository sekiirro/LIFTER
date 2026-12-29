/**
 * The last 72 hours of a subscription. One mark for Home, Priorities and the bell: a clock and words, so it never depends on
 * its colour. It changes how the one notice looks; it is never a second one.
 */
import { AlarmClock } from 'lucide-react';
import type { ReactNode } from 'react';
import './urgent.css';

export function Urgent({ children }: { children: ReactNode }) {
  return (
    <span className="urgent-mark">
      <AlarmClock size={14} strokeWidth={2.5} aria-hidden />
      <span>{children}</span>
    </span>
  );
}
