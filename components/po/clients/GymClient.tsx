'use client';

/** One client on their real records, for the owner of their gym. */
import { useMemo } from 'react';
import { ClientFile, type Opened } from './ClientFile';
import { filePort } from './file-port';
import { Upgrade, useUpgrade } from './upgrade';

/* The database lets an owner change the notes they wrote, and delete none. */
const gym = (ws: string, id: string, open: (subscription: string) => void) =>
  filePort(ws, id, open, ({ now }) => ({
    mayEdit: (note) => note.by === now().me,
  }));
export function GymClient(opened: Opened) {
  const { ws, id } = opened.first;
  const { sub, start, end } = useUpgrade();
  return (
    <ClientFile
      {...opened}
      make={useMemo(() => gym(ws, id, start), [ws, id, start])}
    >
      <Upgrade sub={sub} end={end} platform={false} />
    </ClientFile>
  );
}
