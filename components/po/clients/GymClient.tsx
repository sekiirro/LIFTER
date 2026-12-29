'use client';

/** One client on their real records, for the owner of their gym. */
import { useMemo } from 'react';
import { ClientFile, type Opened } from './ClientFile';
import { filePort } from './file-port';

/* The database lets an owner change the notes they wrote, and delete none. */
const gym = (ws: string, id: string) =>
  filePort(ws, id, ({ now }) => ({
    mayEdit: (note) => note.by === now().me,
  }));
export function GymClient(opened: Opened) {
  const { ws, id } = opened.first;
  return <ClientFile {...opened} make={useMemo(() => gym(ws, id), [ws, id])} />;
}
