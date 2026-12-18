'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ToastProvider, useToast } from '../../../../components/ui/Toast';
import {
  ClientNotes,
  type ClientNote,
  type ClientNotesStatus,
} from '../../../../components/client-notes/ClientNotes';
import { dirFor, type Locale } from '../../../../lib/design/preferences';
import type { getMessages } from '../../../../lib/i18n';
import {
  createClientNoteAction,
  deleteClientNoteAction,
  loadClientNotesAction,
  searchClientNotesAction,
  setClientNotePinAction,
  updateClientNoteAction,
} from './actions';
import styles from './ClientDetailsTabs.module.css';

type Messages = ReturnType<typeof getMessages>;

type ClientDetailsTabsProps = {
  clientId: string;
  workspaceId: string;
  actorId: string;
  role: string;
  locale: Locale;
  messages: Messages;
  notes: readonly ClientNote[];
  hasMore: boolean;
  status: ClientNotesStatus;
  /** F24 Goals section (PO 2026-11-14), rendered above the tabs. */
  goals?: ReactNode;
  embedded?: boolean;
};

export function ClientDetailsTabs(props: ClientDetailsTabsProps) {
  return (
    <ToastProvider dismissLabel={props.messages['toast.dismiss']}>
      <ClientDetailsTabsContent {...props} />
    </ToastProvider>
  );
}

function ClientDetailsTabsContent({
  clientId,
  workspaceId,
  actorId,
  role,
  locale,
  messages,
  notes,
  hasMore,
  status,
  goals,
  embedded,
}: ClientDetailsTabsProps) {
  const router = useRouter();
  const toast = useToast();

  const Wrapper = embedded ? 'div' : 'main';
  return (
    <Wrapper
      className={embedded ? undefined : styles.page}
      dir={dirFor(locale)}
      lang={locale}
    >
      {goals}
      {!embedded && (
        <div
          className={styles.tabList}
          role="tablist"
          aria-label={messages['clientNotes.tab']}
        >
          <button
            className={styles.tab}
            type="button"
            role="tab"
            id="client-notes-tab"
            aria-controls="client-notes-panel"
            aria-selected="true"
            tabIndex={0}
          >
            {messages['clientNotes.tab']}
          </button>
        </div>
      )}
      <div
        className={embedded ? undefined : styles.panel}
        role={embedded ? undefined : 'tabpanel'}
        id={embedded ? undefined : 'client-notes-panel'}
        aria-labelledby={embedded ? undefined : 'client-notes-tab'}
        tabIndex={embedded ? undefined : 0}
      >
        <ClientNotes
          key={actorId}
          clientId={clientId}
          workspaceId={workspaceId}
          locale={locale}
          messages={messages}
          notes={notes}
          hasMore={hasMore}
          status={status}
          actorId={actorId}
          role={role}
          canCreate
          variant={embedded ? 'record' : 'default'}
          onSuccess={(action) =>
            toast.success(
              action === 'created'
                ? messages['clientNotes.createdToast']
                : action === 'edited'
                  ? messages['clientNotes.editedToast']
                  : messages['clientNotes.deletedToast'],
            )
          }
          onRetryLoad={() => router.refresh()}
          onLoadMore={(cursor) =>
            loadClientNotesAction({
              clientId,
              workspaceId,
              cursor,
            })
          }
          onSearch={(query) =>
            searchClientNotesAction({ clientId, workspaceId, query })
          }
          onPin={(noteId, pinned) => setClientNotePinAction({ noteId, pinned })}
          onCreate={(body, idempotencyKey) =>
            createClientNoteAction({
              clientId,
              workspaceId,
              body,
              idempotencyKey,
            })
          }
          onUpdate={(noteId, body) => updateClientNoteAction({ noteId, body })}
          onDelete={(noteId) => deleteClientNoteAction({ noteId })}
        />
      </div>
    </Wrapper>
  );
}
