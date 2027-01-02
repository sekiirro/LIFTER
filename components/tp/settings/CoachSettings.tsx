'use client';

/** A coach's Settings: the owners' shared page, only what is the coach's own (T02-C-frame, W01's yes 2026-12-31). */
import { changePasswordAction } from '../../../app/(app)/settings/password-actions';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import { useDeckContext } from '../../po/deck/context';
import { Settings } from '../../po/settings/PoSettings';

const account = {
  changePassword: (form: FormData) => changePasswordAction(null, form),
};

export function CoachSettings() {
  const deck = useDeckContext();
  const who = tpCopy(deck?.locale === 'ar' ? 'ar' : 'en').trainerRole;
  return <Settings port={account} who={who} />;
}
