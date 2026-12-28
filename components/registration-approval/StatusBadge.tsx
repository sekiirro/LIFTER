import type { Messages } from '../../lib/i18n';
import { AnimatedBadge, type AnimatedBadgeStatus } from '../ui/AnimatedBadge';

/** Approval/payment state -> C42 animated badge status (pending info, approved/recorded success, rejected danger, unpaid warning). */
const TONES: Record<string, AnimatedBadgeStatus> = {
  pending: 'info',
  approved: 'success',
  rejected: 'danger',
  paid: 'success',
  unpaid: 'warning',
};

export function StatusBadge({
  status,
  messages,
  size = 'sm',
}: {
  status: string;
  messages: Messages;
  size?: 'sm' | 'md';
}) {
  const normalized = status === 'pending-approval' ? 'pending' : status;
  const key = `registrationApproval.${normalized}` as keyof Messages;
  const label = messages[key] ?? messages['registrationApproval.unavailable'];
  return (
    <span data-status={status} className="inline-flex">
      <AnimatedBadge
        status={TONES[normalized] ?? 'neutral'}
        size={size}
        className={
          normalized === 'rejected'
            ? '[&_[data-badge-label]]:text-label'
            : undefined
        }
      >
        {label}
      </AnimatedBadge>
    </span>
  );
}
