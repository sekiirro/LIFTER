'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { confirmTrainerFollowupAction } from '../../../workforce/check-ins/actions';
import { ActionButton } from '../../../../../components/client-record/ActionButton';
import { AlertConfirm } from '../../../../../components/client-record/AlertConfirm';
import { getMessages } from '../../../../../lib/i18n';

export function FollowupButton({
  workspaceId,
  assignmentId,
  status,
  locale,
}: {
  workspaceId: string;
  assignmentId: string;
  status: string;
  locale: 'en' | 'ar';
}) {
  const m = getMessages(locale);
  const router = useRouter();
  const trigger = useRef<HTMLButtonElement>(null);
  const running = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const close = () => {
    if (running.current) return;
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  async function confirm() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const result = await confirmTrainerFollowupAction({
        workspaceId,
        assignmentId,
        currentFollowupStatus: status,
      });
      if (result.status !== 'ok') {
        setFailed(true);
        return;
      }
      setDone(true);
      setOpen(false);
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  if (done)
    return (
      <p
        role="status"
        className="m-0 text-subheadline font-medium text-green-text"
      >
        {m['workforce.checkin.followUp.success']}
      </p>
    );
  return (
    <>
      <ActionButton
        ref={trigger}
        tone="filled"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        {m['workforce.checkin.followUp.action']}
      </ActionButton>
      <AlertConfirm
        open={open}
        title={m['workforce.checkin.followUp.confirmTitle']}
        description={m['workforce.checkin.followUp.confirmBody']}
        confirmLabel={m['workforce.checkin.followUp.action']}
        cancelLabel={m['dialog.cancel']}
        onConfirm={confirm}
        onCancel={close}
        loading={busy}
      >
        {failed && (
          <p role="alert" className="m-0 text-subheadline text-red-text">
            {m['workforce.checkin.followUp.error']}
          </p>
        )}
      </AlertConfirm>
    </>
  );
}
