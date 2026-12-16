'use server';

import type {
  OptOutActionState,
  UsernameActionState,
} from '../../../../(client)/account/settings/actions';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';

/** Showcase only: never writes anything; answers like the real actions so states can be previewed. */
export async function demoUsernameAction(
  _previous: UsernameActionState,
  formData: FormData,
): Promise<UsernameActionState> {
  if (!isShowcaseEnabled(process.env)) return { status: 'unavailable' };
  const value = String(formData.get('username') ?? '').trim();
  if (value.length < 3) return { status: 'too_short' };
  if (value === 'taken') return { status: 'taken' };
  return { status: 'updated' };
}

export async function demoOptOutAction(): Promise<OptOutActionState> {
  return {
    status: isShowcaseEnabled(process.env) ? 'opted_out' : 'unavailable',
  };
}
