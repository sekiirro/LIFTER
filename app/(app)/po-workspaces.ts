'use server';

/**
 * What the Platform Owner's Workspaces page can change. One save is one transaction in the database: all of it, or nothing.
 * The one thing that cannot be inside it is a picture, so a logo is sent first and only becomes the logo with the save itself.
 */
import { after } from 'next/server';
import { createSupabaseBrandingRepository } from '../../lib/branding/repository';
import {
  dealFrom,
  draftFrom,
  isDraftId,
  openingFrom,
  troubleFrom,
  type Change,
  type Deal,
  type Draft,
  type Kept,
  type Opened,
  type Saved,
  type Seen,
} from '../../lib/platform-owner/directory';
import {
  bringOwner,
  directoryOwner,
  readDeal,
  sendInvitation,
  type Sent,
} from '../../lib/platform-owner/directory.server';
import { isUuid } from '../../lib/registration-links/validation';
import { saveBrandingDraftAction } from '../(dashboard)/branding/actions';
import { uploadBrandingAsset } from '../(dashboard)/branding/upload-actions';

type Client = NonNullable<Awaited<ReturnType<typeof directoryOwner>>>;
type Answer = Record<string, unknown> & { status?: string };

const failed = (v: Answer | null): Extract<Saved, { ok: false }> => ({
  ok: false,
  why: troubleFrom(v?.status),
  deal: dealFrom(v?.deal) ?? undefined,
  at: typeof v?.at === 'number' ? v.at : undefined,
  next: typeof v?.next === 'string' ? v.next : undefined,
});

/** Stores the picture beside what is published. The number says which draft holds it now; null: it did not arrive. */
async function storeLogo(
  client: Client,
  id: string,
  file: File,
): Promise<number | null> {
  const [draft, row] = await Promise.all([
    createSupabaseBrandingRepository(client).getDraft(id),
    client.from('workspaces').select('name').eq('id', id).maybeSingle(),
  ]);
  const name = row.data?.name as string | undefined;
  if (row.error || !name) return null;
  const f = draft?.fields;
  const kept = await saveBrandingDraftAction({
    workspaceId: id,
    expectedRevision: draft?.revision ?? 0,
    nameAr: f?.names.ar || name,
    nameEn: f?.names.en || name,
    color: f?.color ?? '#0071E3',
    bannerAltAr: f?.bannerAltText?.ar || name,
    bannerAltEn: f?.bannerAltText?.en || name,
  });
  if (!kept.ok) return null;
  const sent = await uploadBrandingAsset({
    workspaceId: id,
    expectedRevision: kept.revision,
    assetRole: 'logo',
    file,
    identityOnlyConfirmed: true,
  });
  return sent.ok ? sent.newRevision : null;
}

async function save(
  client: Client,
  id: string,
  seen: Seen,
  change: Change,
  logo: File | null,
): Promise<Saved> {
  const put = async (now: Change, only: boolean) => {
    const { data, error } = await client.rpc('po_workspace_save', {
      p_workspace_id: id,
      p_seen: seen,
      p_change: now,
      p_try: only,
    });
    return error
      ? { status: error.code === '42501' ? 'denied' : 'failed' }
      : (data as Answer);
  };
  let all = change;
  if (logo) {
    /* Whether the rest would be saved is asked first, so no picture is sent for nothing. */
    const would = await put(change, true);
    if (would.status !== 'ok') return failed(would);
    const revision = await storeLogo(client, id, logo);
    if (revision === null) return { ok: false, why: 'logo' };
    all = { ...change, logo: revision };
  }
  const got: Answer = await put(all, false);
  const deal = got.status === 'ok' ? dealFrom(got.deal) : null;
  return deal ? { ok: true, deal } : failed(got);
}

/** Said after the answer is on its way: an invitation never makes anybody wait, and it leaves even if the page is closed. */
const invite = (deal: Deal) => {
  if (deal.next?.state === 'waiting')
    after(() => bringOwner(deal.row.id).catch(() => undefined));
};

export async function saveWorkspaceAction(
  id: string,
  seen: Seen,
  change: Change,
  logo: File | null,
): Promise<Saved> {
  try {
    const client = await directoryOwner();
    if (!client) return { ok: false, why: 'denied' };
    if (!isUuid(id) || !(logo === null || logo instanceof File))
      return { ok: false, why: 'failed' };
    const got = await save(client, id, seen, change, logo);
    if (got.ok && 'owner' in change) invite(got.deal);
    return got;
  } catch {
    return { ok: false, why: 'failed' };
  }
}

/** `id` was made when the draft was begun, so pressing twice, or trying again without an answer, opens one workspace. */
export async function openWorkspaceAction(
  id: string,
  sketch: Draft,
  logo: File | null,
): Promise<Opened> {
  try {
    const client = await directoryOwner();
    if (!client) return { ok: false, why: 'denied' };
    const s = isDraftId(id) ? draftFrom({ id, sketch }) : null;
    if (!s || !(logo === null || logo instanceof File))
      return { ok: false, why: 'failed' };
    const { data, error } = await client.rpc('po_workspace_create', {
      p_id: id,
      p_sketch: openingFrom(s),
    });
    if (error)
      return { ok: false, why: error.code === '42501' ? 'denied' : 'failed' };
    const got = data as Answer;
    let deal = got.status === 'ok' ? dealFrom(got.deal) : null;
    if (!deal) return failed(got);
    const same = got.same === true;
    invite(deal);
    let logoIn = true;
    if (logo && !deal.row.mark.logo) {
      const put = await save(client, id, deal.seen, {}, logo).catch(() => null);
      logoIn = put?.ok === true;
      if (put?.ok) deal = put.deal;
    }
    return { ok: true, deal, logo: logoIn, same };
  } catch {
    return { ok: false, why: 'failed' };
  }
}

export async function actWorkspaceAction(
  id: string,
  action: 'suspend' | 'reactivate' | 'archive' | 'unarchive',
): Promise<Deal | null> {
  try {
    const client = await directoryOwner();
    if (!client || !isUuid(id)) return null;
    const { data, error } = await client.rpc('po_set_workspace_lifecycle', {
      p_workspace_id: id,
      p_action: action,
    });
    if (error || (data as Answer | null)?.status !== 'ok') return null;
    const deal = await readDeal(client, id);
    return deal === 'missing' ? null : deal;
  } catch {
    return null;
  }
}

/** Sends the invitation again, or carries out one that did not get out at all. */
export async function inviteOwnerAction(
  id: string,
): Promise<{ sent: Sent; deal: Deal | null }> {
  try {
    const client = await directoryOwner();
    if (!client || !isUuid(id)) return { sent: 'failed', deal: null };
    const was = await readDeal(client, id);
    if (!was || was === 'missing') return { sent: 'failed', deal: null };
    let sent: Sent = 'ok';
    const waits = was.next?.id ?? (was.next ? null : was.owner?.id);
    if (was.next && !was.next.id) await bringOwner(id);
    else if (waits) sent = await sendInvitation(client, waits);
    const now = await readDeal(client, id);
    const deal = now === 'missing' ? null : now;
    if (
      was.next &&
      !was.next.id &&
      deal?.next?.state !== 'invited' &&
      deal?.next
    )
      sent = 'failed';
    return { sent, deal };
  } catch {
    return { sent: 'failed', deal: null };
  }
}

/* -------------------------------------------------------------- drafts */

export async function keepDraftAction(
  id: string,
  revision: number,
  sketch: Draft,
): Promise<Kept> {
  try {
    const client = await directoryOwner();
    const s = isDraftId(id) ? draftFrom({ id, sketch }) : null;
    if (!client || !s) return { ok: false, why: 'failed' };
    const { data, error } = await client.rpc('po_workspace_draft_save', {
      p_id: id,
      p_revision: revision,
      p_sketch: { ...s, id: undefined, revision: undefined },
    });
    const got = data as Answer | null;
    if (error || !got) return { ok: false, why: 'failed' };
    if (got.status === 'ok')
      return { ok: true, revision: Number(got.revision) || 1 };
    if (got.status === 'changed_elsewhere')
      return {
        ok: false,
        why: 'changed_elsewhere',
        theirs: draftFrom({ id, revision: got.revision, sketch: got.sketch }),
      };
    return {
      ok: false,
      why:
        got.status === 'opened' || got.status === 'too_many'
          ? got.status
          : 'failed',
    };
  } catch {
    return { ok: false, why: 'failed' };
  }
}
export async function dropDraftAction(id: string): Promise<boolean> {
  try {
    const client = await directoryOwner();
    if (!client || !isDraftId(id)) return false;
    return !(await client.rpc('po_workspace_draft_drop', { p_id: id })).error;
  } catch {
    return false;
  }
}
