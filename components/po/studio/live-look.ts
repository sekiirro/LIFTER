import {
  lookAction,
  publishLookPartsAction,
  uploadLookPictureAction,
} from '../../../app/(app)/po-look';
import { readStudioAction } from '../../../app/(app)/po-workspace-studio';
import { signInAddressAction } from '../../../app/(app)/po-plan-books';
import type { StudioLookPort } from './look-port';

/** The look on the real server. */
export const liveLook = (id: string): StudioLookPort => ({
  read: async () => {
    const got = await readStudioAction(id);
    return got === 'missing' ? null : got;
  },
  peek: () => lookAction(id),
  upload: async (slot, file, identityOnly) =>
    (await uploadLookPictureAction(id, slot, file, identityOnly))
      ? 'put'
      : null,
  publish: (changes, seen) => publishLookPartsAction(id, changes, seen),
  signIn: () => signInAddressAction(id),
});
