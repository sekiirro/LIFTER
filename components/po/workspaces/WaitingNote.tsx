import { Clock } from 'lucide-react';

/** Honest "designed, waiting for backend" note (Stage A rule: never fake a saved mutation). */
export function WaitingNote({ title, body }: { title: string; body: string }) {
  return (
    <div className="po-waiting" role="note">
      <Clock size={16} aria-hidden className="po-waiting-icon" />
      <div className="min-w-0">
        <p className="m-0 text-subheadline font-semibold text-label">{title}</p>
        <p className="m-0 text-footnote text-label-secondary">{body}</p>
      </div>
    </div>
  );
}
