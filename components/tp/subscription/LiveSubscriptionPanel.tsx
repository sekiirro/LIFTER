'use client';

/* Binds the Subscription panel to the server actions (idempotent, refreshed after writes). */
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import {
  applyFreezeAction,
  clientRecoveryLinkAction,
  confirmRenewalAction,
  removeFreezeAction,
  stopFreezeAction,
} from '../../../app/(app)/subscription-actions';
import type { SubscriptionActionResult } from '../../../lib/subscriptions/staff-operations';
import { useShellCopy } from '../../shell/wo/hooks';
import {
  SubscriptionPanel,
  type ActionAvailability,
  type ActionOutcome,
  type SubscriptionModel,
} from './SubscriptionPanel';

const MESSAGES = {
  en: {
    conflict:
      'The subscription changed in the meantime. It has been reloaded — check it and try again.',
    invalid: 'That request isn’t valid. Reload the page and try again.',
    forbidden: 'You don’t have permission for this action.',
    unavailable: 'That didn’t go through. Try again.',
    rateLimited:
      'Too many recovery links for now. Try again later or ask the workspace owner.',
  },
  ar: {
    conflict: 'الاشتراك اتغيّر في النص. حدّثناه — راجعه وجرّب تاني.',
    invalid: 'الطلب ده مش مظبوط. حدّث الصفحة وجرّب تاني.',
    forbidden: 'معندكش صلاحية للإجراء ده.',
    unavailable: 'العملية ما تمّتش. جرّب تاني.',
    rateLimited:
      'اتعمل لينكات استرجاع كتير دلوقتي. جرّب بعدين أو كلّم صاحب الجيم.',
  },
} as const;

/** RFC 4122 v4; randomUUID alone is missing on plain-HTTP LAN origins. */
function requestKey() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function LiveSubscriptionPanel({
  model,
  availability,
  target,
}: {
  model: SubscriptionModel;
  availability: {
    freeze: ActionAvailability;
    renewal: ActionAvailability;
    recovery: ActionAvailability;
  };
  target: {
    workspaceId: string;
    clientId: string;
    subscriptionId: string;
    revision: number;
    renewalRevision: number;
    offerId: string;
  };
}) {
  const router = useRouter();
  const { locale } = useShellCopy();
  const m = MESSAGES[locale === 'ar' ? 'ar' : 'en'];
  // One key per intent: a retry after a lost response replays instead of repeating.
  const keys = useRef(new Map<string, string>());
  const keyFor = (intent: string) => {
    const key = keys.current.get(intent) ?? requestKey();
    keys.current.set(intent, key);
    return key;
  };
  const settle = (result: SubscriptionActionResult): ActionOutcome => {
    if (result.status === 'ok' || result.status === 'conflict')
      router.refresh();
    return result.status === 'ok'
      ? { status: 'ok' }
      : { status: 'error', message: m[result.status] };
  };
  const { workspaceId, clientId, subscriptionId, revision } = target;
  const freezeInput = (intent: string) => ({
    workspaceId,
    clientId,
    subscriptionId,
    expectedRevision: revision,
    requestKey: keyFor(`${intent}:${subscriptionId}:${revision}`),
  });

  return (
    <SubscriptionPanel
      model={model}
      actions={{
        ...availability,
        onApply: async (days) =>
          settle(
            await applyFreezeAction({
              ...freezeInput(`apply:${days}`),
              days,
            }),
          ),
        onStop: async (freezeId) =>
          settle(
            await stopFreezeAction({
              ...freezeInput(`stop:${freezeId}`),
              freezeId,
            }),
          ),
        onRemove: async (freezeId) =>
          settle(
            await removeFreezeAction({
              ...freezeInput(`remove:${freezeId}`),
              freezeId,
            }),
          ),
        onRenew: async (offerId) => {
          const selectedOfferId = offerId ?? target.offerId;
          return settle(
            await confirmRenewalAction({
              workspaceId,
              clientId,
              subscriptionId,
              offerId: selectedOfferId,
              expectedRevision: target.renewalRevision,
              requestKey: keyFor(
                `renew:${selectedOfferId}:${target.renewalRevision}`,
              ),
              paymentReceived: true,
            }),
          );
        },
        onRecovery: async () => {
          const result = await clientRecoveryLinkAction({
            workspaceId,
            clientId,
          });
          if (result.status === 'ok') return result;
          return {
            status: 'error',
            message: result.reason ? m.rateLimited : m[result.status],
          };
        },
      }}
    />
  );
}
