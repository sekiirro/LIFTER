'use client';

/** Appearance in the studio: the shared look editor on the studio's own reading. */
import { useMemo } from 'react';
import { DeskContext, type Desk } from './desk';
import { LookEditor } from './LookEditor';
import { useDraft, useStudio } from './store';

export function Look() {
  const { model, ws, commit, latest, look: port } = useStudio();
  const [draft, setDraft] = useDraft<unknown>('appearance', undefined);
  const desk = useMemo<Desk>(
    () => ({
      ws: { id: model.id, label: ws.label },
      now: model.now,
      look: model.look,
      port,
      commit,
      latest: () => latest().look,
      draft,
      setDraft,
    }),
    [model, ws.label, port, commit, latest, draft, setDraft],
  );
  return (
    <DeskContext.Provider value={desk}>
      <LookEditor />
    </DeskContext.Provider>
  );
}
