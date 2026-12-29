'use client';

/** The Settings of a workspace's owner on the real server. */
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import {
  keepOwnLookAction,
  publishOwnLookAction,
  readOwnLookAction,
  uploadOwnPictureAction,
} from '../../app/(app)/settings/look-actions';
import { changePasswordAction } from '../../app/(app)/settings/password-actions';
import { Settings } from '../po/settings/PoSettings';
import { OwnLook, type OwnLookPort, type OwnReading } from './OwnLook';

const account = {
  changePassword: (form: FormData) => changePasswordAction(null, form),
};
const livePort = (id: string): OwnLookPort => ({
  read: () => readOwnLookAction(id),
  upload: async (slot, file, identityOnly) =>
    (await uploadOwnPictureAction(id, slot, file, identityOnly)) ? 'put' : null,
  publish: (changes, seen) => publishOwnLookAction(id, changes, seen),
  keep: (changes) => keepOwnLookAction(id, changes),
});

/** Mounted once for each workspace (`key`), so nothing of one is ever there for the other. */
export function LiveOwnSettings({
  id,
  label,
  first,
}: {
  id: string;
  label: string;
  first: Promise<OwnReading | null>;
}) {
  const router = useRouter();
  const [port] = useState(() => livePort(id));
  const ws = useMemo(() => ({ id, label }), [id, label]);
  /* The frame, and every page of this workspace, are asked for again in the new look. */
  const onPublished = useCallback(() => router.refresh(), [router]);
  return (
    <Settings port={account} first="look">
      {({ w }) => (
        <OwnLook
          ws={ws}
          first={first}
          port={port}
          w={w}
          onPublished={onPublished}
        />
      )}
    </Settings>
  );
}
