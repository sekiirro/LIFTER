'use client';

/*
 * P18W /workspaces (platform owner, inside the WO shell). Flat list of every workspace (C55 item rows) with a
 * create flow in a dialog / sheet (C25 ResponsiveDialog + C41 loading button). Create is the only workspace mutation
 * that exists (spec 003, lib/workspaces/create.ts); edit / activate have no schema or RPC (BE-GAP-WS-1).
 */
import { Building2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { createWorkspaceAction } from '../../app/(app)/workspaces/actions';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { workspaceSlugFromName } from '../../lib/workspaces/slug';
import { Button, buttonVariants } from '../ds/Button';
import { TextField } from '../ds/TextField';
import { AlertNotification } from '../ui/AlertNotification';
import { Bidi } from '../ui/Bidi';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '../ui/Item';
import { LoadingButton, type AsyncActionStatus } from '../ui/LoadingButton';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import { EmptyState } from '../ui/States';

export type WorkspaceRow = {
  id: string;
  name: string;
  slug: string;
  createdAt: string | null;
};

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

export function WorkspacesView({
  locale,
  workspaces,
}: {
  locale: Locale;
  workspaces: WorkspaceRow[];
}) {
  const m = getMessages(locale);
  const formRef = useRef<HTMLFormElement>(null);
  const requestId = useRef<string | null>(null);
  const slugEdited = useRef(false);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<AsyncActionStatus>('idle');
  const [name, setName] = useState('');
  const [nameInvalid, setNameInvalid] = useState(false);
  const [slug, setSlug] = useState('');
  const [slugInvalid, setSlugInvalid] = useState(false);
  const [feedback, setFeedback] = useState<'created' | 'error' | null>(null);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(50);
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? workspaces.filter(
        (w) =>
          w.name.toLowerCase().includes(needle) ||
          w.slug.toLowerCase().includes(needle),
      )
    : workspaces;
  const visible = filtered.slice(0, shown);
  const dateFormat = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    { dateStyle: 'medium' },
  );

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
      const result = await createWorkspaceAction({
        id: requestId.current,
        name,
        slug,
      });
      if (result.status === 'created' || result.status === 'existing') {
        requestId.current = null;
        slugEdited.current = false;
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

  const count =
    workspaces.length === 1
      ? m['s93.ws.countOne']
      : m['s93.ws.count'].replace('{count}', String(workspaces.length));

  return (
    <main
      className="mx-auto grid w-full max-w-4xl min-w-0 gap-6 px-4 pt-6 pb-24 sm:px-6 md:pb-6"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-workspaces-page=""
    >
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="grid gap-1">
          <h1 className="m-0 text-title-1 text-label">
            {m['workspaces.title']}
          </h1>
          <p className="m-0 text-subheadline text-label-secondary">
            {m['s93.ws.subtitle']}
          </p>
          {workspaces.length > 0 ? (
            <p className="m-0 text-footnote text-label-secondary tabular-nums">
              {count}
            </p>
          ) : null}
        </div>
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
      </header>
      {feedback === 'created' ? (
        <AlertNotification
          tone="success"
          title={m['workspaces.created']}
          dismissLabel={m['auth.close']}
        />
      ) : null}
      {workspaces.length === 0 ? (
        <EmptyState
          headingLevel="h2"
          title={m['s93.ws.empty']}
          description={m['s93.ws.emptyBody']}
          actionLabel={m['workspaces.new']}
          onAction={() => setOpen(true)}
        />
      ) : (
        <>
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(50);
            }}
            aria-label={m['s93.ws.search']}
            placeholder={m['s93.ws.search']}
            className="h-11 w-full rounded-lg bg-fill-quaternary px-3 text-body text-label placeholder:text-label-secondary"
          />
          {filtered.length === 0 ? (
            <EmptyState
              headingLevel="h2"
              title={m['states.noResults.title']}
              description={m['s93.lb.noWorkspaceMatch']}
              actionLabel={m['s93.food.clear']}
              onAction={() => {
                setQuery('');
                setShown(50);
              }}
            />
          ) : (
            <ItemGroup aria-label={m['s93.ws.list']} className="gap-1">
              {visible.map((workspace) => (
                <Item key={workspace.id} data-workspace-id={workspace.id}>
                  <ItemMedia>
                    <Building2
                      className="size-5 text-label-secondary"
                      aria-hidden="true"
                    />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>
                      <Bidi>{workspace.name}</Bidi>
                    </ItemTitle>
                    <ItemDescription>
                      <bdi dir="ltr">{workspace.slug}</bdi>
                      {workspace.createdAt ? (
                        <>
                          {' · '}
                          {m['s93.ws.created'].replace(
                            '{date}',
                            dateFormat.format(new Date(workspace.createdAt)),
                          )}
                        </>
                      ) : null}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <Link
                      href={`/settings?workspace=${encodeURIComponent(workspace.id)}`}
                      className={buttonVariants({
                        variant: 'gray',
                        size: 'md',
                        className: 'max-lg:min-h-11',
                      })}
                    >
                      {m['s93.ws.settings']}
                    </Link>
                    <Link
                      href={`/branding?workspace=${encodeURIComponent(workspace.id)}`}
                      className={buttonVariants({
                        variant: 'gray',
                        size: 'md',
                        className: 'max-lg:min-h-11',
                      })}
                    >
                      {m['s93.ws.branding']}
                    </Link>
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          )}
          {filtered.length > shown ? (
            <Button
              variant="gray"
              size="md"
              className="max-lg:min-h-11"
              onClick={() => setShown((n) => n + 50)}
            >
              {m['s93.ws.more'].replace(
                '{count}',
                String(filtered.length - shown),
              )}
            </Button>
          ) : null}
        </>
      )}
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (status === 'pending') return;
          setOpen(next);
          if (!next) {
            setFeedback(null);
            setNameInvalid(false);
            setSlugInvalid(false);
          }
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
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button
              variant="gray"
              size="lg"
              className="max-lg:min-h-11"
              disabled={status === 'pending'}
              onClick={() => {
                setOpen(false);
                setFeedback(null);
                setNameInvalid(false);
                setSlugInvalid(false);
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
    </main>
  );
}
