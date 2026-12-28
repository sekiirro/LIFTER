'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { PlansFirst } from '../../lib/plan-discovery/library.server';
import type { Match, PlanEntry } from '../../lib/plan-discovery/types';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { AssignWindow } from './AssignWindow';
import { ShareWindow } from './ShareWindow';
import { usePhone } from './bits';
import { Editor } from './Editor';
import { Room } from './Room';
import { useActions, useNotices, type Notice } from './use-actions';
import { useLibrary } from './use-library';
import { useUnified } from './use-unified';
import './styles';

type Opened = { m: Match; from: DOMRect | null } | null;
type Given = { entry: PlanEntry; from: DOMRect | null } | null;

/** Nutrition templates. `first` is streamed by the page, so the plans are on their way before this code has loaded. */
export function LiveTemplates({
  workspaceId,
  first,
  now,
  owner = false,
}: {
  workspaceId: string;
  /** The platform owner also sends templates to other workspaces. */ owner?: boolean;
  first: Promise<PlansFirst>;
  now: number;
}) {
  const { locale } = useLocaleMessages();
  const phone = usePhone();
  const library = useLibrary(workspaceId, locale, first);
  const d = useUnified({ ports: library.ports, source: 'templates', locale });
  const { notice, tell, hush } = useNotices();
  const [editing, setEditing] = useState<Opened>(null);
  const [giving, setGiving] = useState<Given>(null);
  const [sharing, setSharing] = useState<Given>(null);
  const onDetails = useCallback(
    (m: Match, from: DOMRect | null) => setEditing({ m, from }),
    [],
  );
  const onAssign = useCallback(
    (entry: PlanEntry, from: DOMRect | null) => setGiving({ entry, from }),
    [],
  );
  const onShare = useCallback(
    (entry: PlanEntry, from: DOMRect | null) => setSharing({ entry, from }),
    [],
  );
  const actions = useActions({
    workspaceId,
    locale,
    library,
    tell,
    again: d.retry,
    onAssign,
    onShare: owner ? onShare : undefined,
  });
  const { patch } = library;
  const onUsed = useCallback(
    (entry: PlanEntry) =>
      patch(entry.id, (e) => ({
        ...e,
        uses: e.uses + 1,
        usedAt: new Date().toISOString(),
      })),
    [patch],
  );
  return (
    <>
      <Room
        d={d}
        mode="library"
        phone={phone}
        now={now}
        target={null}
        client={null}
        draftIsEmpty
        examples={library.examples}
        actions={actions}
        onDetails={onDetails}
      />
      {editing && (
        <Editor
          m={editing.m}
          from={editing.from}
          port={d.port}
          tags={library.ports.templates.tags}
          locale={locale}
          onClose={() => setEditing(null)}
          onSave={actions.save}
        />
      )}
      {giving && (
        <AssignWindow
          workspaceId={workspaceId}
          entry={giving.entry}
          from={giving.from}
          locale={locale}
          onUsed={onUsed}
          onClose={() => setGiving(null)}
        />
      )}
      {sharing && (
        <ShareWindow
          workspaceId={workspaceId}
          template={sharing.entry.id}
          entry={sharing.entry}
          from={sharing.from}
          locale={locale}
          onClose={() => setSharing(null)}
        />
      )}
      <Notices notice={notice} hush={hush} />
    </>
  );
}

/** One line at the bottom of the page. What went wrong stays until it has been read. */
export function Notices({
  notice,
  hush,
}: {
  notice: Notice | null;
  hush: () => void;
}) {
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(hush, notice.bad ? 9000 : 5200);
    return () => clearTimeout(timer);
  }, [notice, hush]);
  return (
    <div className="nt-notices" role="status" aria-live="polite">
      {notice && (
        <div key={notice.id} data-bad={notice.bad || undefined}>
          <span>{notice.text}</span>
          {notice.act && (
            <button
              type="button"
              onClick={() => {
                const { run } = notice.act!;
                hush();
                run();
              }}
            >
              {notice.act.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The same page while its address is still opening. */
const LATER = new Promise<PlansFirst>(() => undefined);
export function OpeningTemplates({
  children,
}: {
  /** What stands here while one template opens. */ children: ReactNode;
}) {
  const params = useSearchParams();
  return params.has('template') ? (
    children
  ) : (
    <LiveTemplates workspaceId="" first={LATER} now={0} />
  );
}
