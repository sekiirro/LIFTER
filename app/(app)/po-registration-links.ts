'use server';

/** What the Registration links page of the Platform Owner can change. */
import {
  bodyFrom,
  type Issued,
  type LinksFirst,
} from '../../lib/platform-owner/registration-links';
import {
  issueLink,
  linksOwner,
  readLinksFirst,
} from '../../lib/platform-owner/registration-links.server';
import { isUuid } from '../../lib/registration-links/validation';

/** The address is in this answer once, and nowhere else afterwards. */
export async function createLinkAction(input: unknown): Promise<Issued> {
  return issueLink(input);
}
export async function readLinksAction(id: string): Promise<LinksFirst | null> {
  return isUuid(id) ? readLinksFirst(id) : null;
}

export async function saveMessageAction(
  input: unknown,
): Promise<'ok' | 'too_many' | 'failed'> {
  const d = (input && typeof input === 'object' ? input : {}) as Record<
    string,
    unknown
  >;
  const ar = bodyFrom(d.ar);
  const en = bodyFrom(d.en);
  if (!isUuid(d.id) || typeof d.name !== 'string' || !ar || !en)
    return 'failed';
  try {
    const owner = await linksOwner();
    if (!owner) return 'failed';
    const { data, error } = await owner.client.rpc('po_save_link_message', {
      p_id: d.id,
      p_name: d.name,
      p_ar: ar,
      p_en: en,
    });
    return error ? 'failed' : data === 'too_many' ? 'too_many' : 'ok';
  } catch {
    return 'failed';
  }
}
/** null goes back to LIFTER's own message. */
export async function chooseMessageAction(id: string | null): Promise<boolean> {
  if (id !== null && !isUuid(id)) return false;
  try {
    const owner = await linksOwner();
    return owner
      ? !(await owner.client.rpc('po_choose_link_message', { p_id: id })).error
      : false;
  } catch {
    return false;
  }
}
export async function dropMessageAction(id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  try {
    const owner = await linksOwner();
    return owner
      ? !(await owner.client.rpc('po_drop_link_message', { p_id: id })).error
      : false;
  } catch {
    return false;
  }
}
