'use client';

import { useState } from 'react';
import { Select } from '../ui/Select';

export function WorkspaceRouteSelect({
  label,
  closeLabel,
  dir,
  workspaces,
  defaultValue,
}: {
  label: string;
  closeLabel: string;
  dir: 'ltr' | 'rtl';
  workspaces: readonly { id: string; name: string }[];
  defaultValue: string;
}) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div className="min-w-[12rem]">
      <input type="hidden" name="workspace" value={value} />
      <Select
        label={label}
        closeLabel={closeLabel}
        dir={dir}
        value={value}
        onChange={setValue}
        data={workspaces.map((w) => ({ value: w.id, label: w.name }))}
      />
    </div>
  );
}
