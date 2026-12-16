'use client';

import { useRouter } from 'next/navigation';
import { dirFor, type Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { Select } from '../ui/Select';

const NONE = '__none';

/** Re-reads the exercise in another authorised workspace (PO may also view a global exercise with no workspace). */
export function WorkspaceSwitch({
  locale,
  exerciseId,
  scope,
  workspaceId,
  allowNone,
  options,
}: {
  locale: Locale;
  exerciseId: string;
  scope: 'global' | 'workspace';
  workspaceId: string | null;
  allowNone: boolean;
  options: readonly { id: string; name: string }[];
}) {
  const m = getMessages(locale);
  const router = useRouter();
  return (
    <Select
      label={m['catalog.editorWorkspace']}
      closeLabel={m['auth.close']}
      dir={dirFor(locale)}
      value={workspaceId ?? NONE}
      onChange={(value) => {
        const params = new URLSearchParams();
        if (scope === 'workspace') params.set('scope', 'workspace');
        if (value !== NONE) params.set('workspace', value);
        const text = params.toString();
        router.push(`/exercise-library/${exerciseId}${text ? `?${text}` : ''}`);
      }}
      data={[
        ...(allowNone ? [{ value: NONE, label: m['catalog.editorNone'] }] : []),
        ...options.map((ws) => ({
          value: ws.id,
          label: ws.name,
          labelNode: <bdi>{ws.name}</bdi>,
        })),
      ]}
    />
  );
}
