/** The Lab's own answers: reads from one address that never waits for a save, and saves through server actions. */
import {
  actWorkspaceAction,
  dropDraftAction,
  inviteOwnerAction,
  keepDraftAction,
  openWorkspaceAction,
  saveWorkspaceAction,
} from '../../../app/(app)/po-workspaces';
import { isNewPicture } from '../../../lib/platform-owner/directory';
import type { Place, Port } from './port';

async function ask<T>(
  body: object,
  stop?: AbortSignal,
): Promise<T | 'missing' | null> {
  const r = await fetch('/api/po-workspaces', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: stop,
  });
  return r.ok ? ((await r.json()) as T) : r.status === 404 ? 'missing' : null;
}
const known = <T>(v: T | 'missing' | null) => (v === 'missing' ? null : v);
/** The chosen picture as a file again. Taken apart by hand: the page may not fetch what is not on the network. */
function fileOf(logo: string) {
  const [head = '', body = ''] = logo.split(',');
  const type = /^data:([^;]+)/.exec(head)?.[1] ?? 'image/webp';
  const raw = atob(body);
  return new File(
    [Uint8Array.from(raw, (c) => c.charCodeAt(0))],
    `logo.${type.split('/')[1]}`,
    { type },
  );
}
const PATH: Record<Place, (id: string) => string> = {
  studio: (id) => `/workspaces/${id}`,
  clients: (id) => `/clients?workspace=${id}`,
  team: (id) => `/team?workspace=${id}`,
  finance: (id) => `/reports?workspace=${id}`,
  links: (id) => `/registration-links?workspace=${id}`,
  packages: (id) => `/packages?workspace=${id}`,
  registration: (id) => `/registration-approvals?workspace=${id}`,
  overdue: (id) => `/payments?workspace=${id}`,
  fx: (id) => `/reports?workspace=${id}`,
};
export const LIVE: Port = {
  list: async (a, stop) => known(await ask({ ...a, ask: 'list' }, stop)),
  deal: (id, stop) => ask({ ask: 'deal', id }, stop),
  drafts: async () => known(await ask({ ask: 'drafts' })),
  address: async (slug, stop) =>
    known(await ask({ ask: 'address', slug }, stop)),
  owners: async (q, stop) => known(await ask({ ask: 'owners', q }, stop)),
  save: async (id, seen, change, logo) =>
    saveWorkspaceAction(id, seen, change, logo ? fileOf(logo) : null),
  open: async (d) =>
    openWorkspaceAction(
      d.id,
      { ...d, logo: null },
      isNewPicture(d.logo) ? fileOf(d.logo) : null,
    ),
  act: (id, what) =>
    actWorkspaceAction(id, what === 'resume' ? 'reactivate' : what),
  invite: (id) => inviteOwnerAction(id),
  keep: (d) => keepDraftAction(d.id, d.revision, d),
  drop: (id) => dropDraftAction(id),
  to: (id, place) => PATH[place](id),
};
