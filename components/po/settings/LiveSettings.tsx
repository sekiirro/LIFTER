'use client';

import { lookAction, looksAction } from '../../../app/(app)/po-look';
import { changePasswordAction } from '../../../app/(app)/settings/password-actions';
import { PoSettings } from './PoSettings';
import type { SettingsPort } from './port';

/** Settings on the real server. */
const port: SettingsPort = {
  looks: looksAction,
  look: lookAction,
  changePassword: (form) => changePasswordAction(null, form),
};

export function LiveSettings() {
  return <PoSettings port={port} />;
}
