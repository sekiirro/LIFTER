'use client';

import { signOut } from '../../../app/(app)/actions';
import { clearPendingClientNotes } from '../../auth/SignOutForm';
import { clearAllPaletteRecents } from '../../shell/wo/palette-recents';

/** Ends the session and takes this person's names and notes out of the browser. True once it is really over. */
export async function leave() {
  if (!(await signOut())) return false;
  clearPendingClientNotes();
  clearAllPaletteRecents();
  return true;
}
