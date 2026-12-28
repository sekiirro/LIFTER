'use client';

import { useTeam } from '../store';
import { Segments } from '../ui';
import { say } from './words';

/** Everyone, or how their work is going. The same two words in the same place on both views. */
export function Views({
  at,
  onChange,
}: {
  at: 'people' | 'work';
  onChange: () => void;
}) {
  const { locale } = useTeam(),
    w = say(locale);
  return (
    <div className="wk-views">
      <Segments
        plain
        label={w.views}
        value={at}
        items={[
          { id: 'people' as const, label: w.everyone },
          { id: 'work' as const, label: w.performance },
        ]}
        onChange={(v) => v !== at && onChange()}
      />
    </div>
  );
}
