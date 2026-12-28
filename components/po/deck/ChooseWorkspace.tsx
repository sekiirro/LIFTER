'use client';

import Link from 'next/link';
import { fill } from '../../../lib/platform-owner/copy';
import { useShellCopy } from '../../shell/wo/hooks';
import { useDeckContext } from './context';
import { decisionText, deckCopy } from './copy';
import {
  altitude,
  decisionPlace,
  finishOf,
  hrefOf,
  pageLabel,
  type DeckKey,
} from './core';
import { WsTile } from './shared';

/**
 * What a page that works inside one workspace shows when the address names none. It asks; it never picks one.
 * Approvals and payments also say where something is waiting, because that much is known across workspaces.
 */
export function ChooseWorkspace({
  page,
  keep,
}: {
  page: DeckKey;
  /** What the page was asked to show, carried on to the chosen workspace: `status=overdue`. */
  keep?: string;
}) {
  const { locale } = useShellCopy();
  const shell = useDeckContext();
  const c = deckCopy(locale);
  const label = pageLabel(page, locale);
  const none = shell && !shell.workspaces.length;
  const title = !none
    ? fill(c.needsOne, { page: label })
    : shell.unreadable
      ? c.wsFailed
      : c.noWsYet;
  const waiting = (shell?.decisions ?? []).filter(
    (d) => d.workspaceId && decisionPlace(d).key === page,
  );
  const counts = altitude(page) === 'may' && shell && !none;
  return (
    <main className="dk-pick">
      <h1>{title}</h1>
      {none && !shell.unreadable ? <p>{c.noWsYetHint}</p> : null}
      {!shell ? (
        <Link className="dk-main-btn" href="/workspaces">
          {c.chooseWs}
        </Link>
      ) : (
        <button
          type="button"
          className="dk-main-btn"
          onClick={() => {
            if (shell.unreadable) shell.reload();
            else if (none)
              shell.visit({ key: 'workspaces', href: '/workspaces?new=1' });
            else shell.setSelecting({ intent: { key: page, keep } });
          }}
        >
          {shell.unreadable ? c.retry : none ? c.newWs : c.chooseWs}
        </button>
      )}
      {counts && (page === 'approvals' || page === 'payments') ? (
        waiting.length ? (
          <section>
            <h2>{c.waitingIn}</h2>
            <ul>
              {waiting.map((d) => {
                // One past the first page of workspaces is still named by its decision.
                const w = shell.byId.get(d.workspaceId!) ?? {
                  id: d.workspaceId!,
                  label: d.workspaceName,
                  finish: finishOf(d.workspaceId!),
                  clients: null,
                  since: null,
                };
                const to = { key: page, ws: w.id, keep };
                return (
                  <li key={d.eventKey}>
                    <Link
                      href={hrefOf(to)}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
                          return;
                        e.preventDefault();
                        shell.visit(to);
                      }}
                    >
                      <WsTile w={w} size={36} />
                      <span>
                        <bdi>{w.label}</bdi>
                        <span>{decisionText(d.kind, d.quantity, locale)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : shell.status === 'loading' ? null : (
          <p>{shell.status === 'error' ? c.countsFailed : c.nothingWaiting}</p>
        )
      ) : null}
    </main>
  );
}
