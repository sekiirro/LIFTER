'use client';

/*
 * Create workspace (P5-3). Ported from components/workspaces/WorkspacesView.tsx (P18W) keeping its
 * tested contract (tests/e2e/workspace-creation.spec.ts): approved copy keys, slug derivation, field
 * validation order, idempotent request id, dialog focus order, success status, generic error.
 * Added: a next-steps note (capacity, features, appearance are set in the studio; no staff are
 * created automatically) and an "Open workspace" link after success. Real mutation only on the
 * production route; in the showcase `preview` simulates success and says it was not saved.
 */
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type FormEvent, useEffect } from 'react';
import { createWorkspaceAction } from '../../../app/(app)/workspaces/actions';
import type { Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import { poCopy } from '../../../lib/platform-owner/copy';
import { workspaceSlugFromName } from '../../../lib/workspaces/slug';
import { Button } from '../../ds/Button';
import { TextField } from '../../ds/TextField';
import { AlertNotification } from '../../ui/AlertNotification';
import { LoadingButton, type AsyncActionStatus } from '../../ui/LoadingButton';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

export function CreateWorkspace({
  locale,
  preview = false,
}: {
  locale: Locale;
  preview?: boolean;
}) {
  const m = getMessages(locale);
  const t = poCopy(locale);
  const formRef = useRef<HTMLFormElement>(null);
  const requestId = useRef<string | null>(null);
  const slugEdited = useRef(false);
  // `?new=1` (from search) opens the dialog once; the flag is dropped so a reload doesn't reopen it.
  const [open, setOpen] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('new') === '1',
  );
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('new') !== '1') return;
    url.searchParams.delete('new');
    window.history.replaceState(window.history.state, '', url.toString());
  }, []);
  const [status, setStatus] = useState<AsyncActionStatus>('idle');
  const [name, setName] = useState('');
  const [nameInvalid, setNameInvalid] = useState(false);
  const [slug, setSlug] = useState('');
  const [slugInvalid, setSlugInvalid] = useState(false);
  const [feedback, setFeedback] = useState<'created' | 'error' | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'pending') return;
    if (name.trim().length === 0 || [...name].length > 120) {
      setNameInvalid(true);
      (
        formRef.current?.elements.namedItem('name') as HTMLInputElement | null
      )?.focus();
      return;
    }
    setNameInvalid(false);
    if (slug.length === 0 || slug.length > 50 || !SLUG_RE.test(slug)) {
      setSlugInvalid(true);
      (
        formRef.current?.elements.namedItem('slug') as HTMLInputElement | null
      )?.focus();
      return;
    }
    setSlugInvalid(false);
    if (!requestId.current) requestId.current = crypto.randomUUID();
    setStatus('pending');
    setFeedback(null);
    try {
      const result = preview
        ? ({
            status: 'created',
            workspace: { id: 'ws-preview-new' },
          } as const)
        : await createWorkspaceAction({ id: requestId.current, name, slug });
      if (result.status === 'created' || result.status === 'existing') {
        requestId.current = null;
        slugEdited.current = false;
        setCreatedId(result.workspace.id);
        setName('');
        setSlug('');
        setNameInvalid(false);
        setSlugInvalid(false);
        setOpen(false);
        setFeedback('created');
        setStatus('idle');
      } else {
        setFeedback('error');
        setStatus('error');
      }
    } catch {
      setFeedback('error');
      setStatus('error');
    }
  }

  const reset = () => {
    setFeedback(null);
    setNameInvalid(false);
    setSlugInvalid(false);
  };

  return (
    <>
      <Button
        size="lg"
        className="max-lg:min-h-11"
        onClick={() => {
          setFeedback(null);
          setStatus('idle');
          setNameInvalid(false);
          setSlugInvalid(false);
          setOpen(true);
        }}
      >
        <Plus className="size-4" aria-hidden="true" />
        {m['workspaces.new']}
      </Button>
      {feedback === 'created' ? (
        <div className="po-wd-created">
          <AlertNotification
            tone="success"
            title={
              preview
                ? `${m['workspaces.created']} ${t.notSaved}`
                : m['workspaces.created']
            }
            dismissLabel={m['auth.close']}
          />
          {createdId && !preview ? (
            <Link
              className="po-link-btn"
              href={`/workspaces/${encodeURIComponent(createdId)}`}
            >
              {t.wsOpenStudio}
            </Link>
          ) : null}
        </div>
      ) : null}
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (status === 'pending') return;
          setOpen(next);
          if (!next) reset();
        }}
        title={m['workspaces.createTitle']}
        description={m['workspaces.createDescription']}
        closeLabel={m['auth.close']}
      >
        <form
          ref={formRef}
          className="grid gap-4 pt-2"
          onSubmit={(event) => void submit(event)}
          noValidate
        >
          {feedback === 'error' ? (
            <AlertNotification
              tone="error"
              title={m['workspaces.error']}
              dismissible={false}
            />
          ) : null}
          <TextField
            label={m['workspaces.nameLabel']}
            error={nameInvalid ? m['workspaces.nameInvalid'] : undefined}
            name="name"
            value={name}
            maxLength={120}
            disabled={status === 'pending'}
            autoComplete="off"
            onChange={(event) => {
              setNameInvalid(false);
              setName(event.target.value);
              if (!slugEdited.current) {
                setSlugInvalid(false);
                setSlug(workspaceSlugFromName(event.target.value));
              }
            }}
          />
          <TextField
            label={m['workspaces.slugLabel']}
            hint={m['workspaces.slugHint']}
            error={slugInvalid ? m['workspaces.slugHint'] : undefined}
            name="slug"
            dir="ltr"
            value={slug}
            maxLength={50}
            disabled={status === 'pending'}
            autoComplete="off"
            onChange={(event) => {
              slugEdited.current = true;
              setSlugInvalid(false);
              setSlug(event.target.value);
            }}
          />
          <p className="m-0 rounded-lg bg-fill-quaternary px-3 py-2.5 text-footnote text-label-secondary">
            {t.wdNextSteps}
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button
              variant="gray"
              size="lg"
              className="max-lg:min-h-11"
              disabled={status === 'pending'}
              onClick={() => {
                setOpen(false);
                reset();
              }}
            >
              {m['dialog.cancel']}
            </Button>
            <LoadingButton
              onAction={() => formRef.current?.requestSubmit()}
              externalStatus={status}
              pendingLabel={m['workspaces.create']}
              successLabel={m['workspaces.created']}
              errorLabel={m['s93.ws.retry']}
            >
              {m['workspaces.create']}
            </LoadingButton>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
