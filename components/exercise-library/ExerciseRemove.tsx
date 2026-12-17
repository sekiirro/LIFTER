'use client';

/*
 * Remove from catalog (spec 016 FR-011 / US4 sc.4). Quiet destructive action with a C34 confirm; cancel leaves the exercise
 * unchanged. `removeExerciseAction` is unchanged: client UUIDv4 operation key reused on retry, compare-and-swap on the
 * lifecycle revision. Removing never touches client plans. No Restore or Merge control exists in the exercise UI.
 */
import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { removeExerciseAction } from '../../app/(app)/exercise-library/actions';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { libraryHref } from '../../lib/exercise-library/model';
import { Button } from '../ds/Button';
import { Alert } from '../ui/Alert';
import { AlertDialog } from '../ui/AlertDialog';

export function ExerciseRemove({
  locale,
  scope,
  workspaceId,
  libraryWorkspaceId,
  exerciseId,
  exerciseName,
  expectedRevision,
}: {
  locale: Locale;
  scope: 'global' | 'workspace';
  workspaceId: string | null;
  libraryWorkspaceId: string | null;
  exerciseId: string;
  exerciseName: string;
  expectedRevision: number;
}) {
  const m = getMessages(locale);
  const router = useRouter();
  const key = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    key.current ??= crypto.randomUUID();
    try {
      const result = await removeExerciseAction({
        scope,
        workspaceId,
        exerciseId,
        expectedRevision,
        operationKey: key.current,
      });
      if (result.status === 'ok') {
        setOpen(false);
        router.replace(libraryHref({ workspaceId: libraryWorkspaceId }));
        router.refresh();
        return;
      }
      setFailed(true);
      setOpen(false);
    } catch {
      setFailed(true);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      {failed ? (
        <Alert tone="error" title={m['s93.ex.removeFailedTitle']}>
          <p className="m-0 pt-1 text-subheadline">
            {m['s93.ex.removeFailedBody']}
          </p>
        </Alert>
      ) : null}
      <div>
        <Button
          variant="gray"
          destructive
          size="lg"
          disabled={busy}
          onClick={() => setOpen(true)}
        >
          <Trash2 aria-hidden className="size-4" />
          {m['catalog.editorRemove']}
        </Button>
      </div>
      <AlertDialog
        open={open}
        busy={busy}
        onOpenChange={(next) => {
          if (!next && !busy) setOpen(false);
        }}
        title={m['s93.ex.removeTitle']}
        description={m['s93.ex.removeBody'].replace('{name}', exerciseName)}
        confirmLabel={busy ? m['s93.ex.removing'] : m['catalog.editorRemove']}
        cancelLabel={m['dialog.cancel']}
        onConfirm={() => void confirm()}
      />
    </div>
  );
}
