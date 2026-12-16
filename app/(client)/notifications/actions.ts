'use server';

import { revalidatePath } from 'next/cache';
import { getActor } from '../../../lib/auth/actor';
import {
  dismissClientNoticeForCurrentActor,
  markClientNoticeRead,
} from '../../../lib/client-access/notices';
import type {
  DismissNoticeResult,
  MarkNoticeResult,
} from '../../../lib/client-access/notices-projection';

/** P7-7 — same F22 calls as /plans; the database re-derives the client. */
export async function markNoticeReadAction(
  noticeId: string,
): Promise<MarkNoticeResult> {
  const actor = await getActor();
  if (!actor || actor.role !== null) return { status: 'denied' };
  const result = await markClientNoticeRead(noticeId);
  if (result.status === 'read') {
    revalidatePath('/notifications');
    revalidatePath('/home');
  }
  return result;
}

export async function dismissNoticeAction(
  noticeId: string,
): Promise<DismissNoticeResult> {
  const actor = await getActor();
  if (!actor || actor.role !== null) return { status: 'denied' };
  const result = await dismissClientNoticeForCurrentActor(noticeId);
  if (result.status === 'dismissed') {
    revalidatePath('/notifications');
    revalidatePath('/home');
  }
  return result;
}
