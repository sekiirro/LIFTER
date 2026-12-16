'use server';

import {
  markPoPriorityRead,
  readPoPriorities,
} from '../../lib/platform-owner/priorities.server';

export async function readPoPrioritiesAction(
  input: { limit?: number; cursor?: string | null } = {},
) {
  return readPoPriorities(input);
}

export async function markPoPriorityReadAction(input: {
  eventKey: string;
  read: boolean;
}) {
  if (!input || typeof input !== 'object')
    return { ok: false as const, code: 'invalid_input' as const };
  return markPoPriorityRead(input.eventKey, input.read);
}
