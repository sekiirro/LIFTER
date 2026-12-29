'use client';

/** A client as a drawing: the stored preset, wherever a client is shown by a picture. The person's name always stands beside it. */
import { memo } from 'react';
import { avatarOf } from '../../lib/avatars/presets';
import { Peep } from '../po/people/Peep';

export const ClientAvatar = memo(function ClientAvatar({
  preset,
  glad,
  cheer,
}: {
  preset: string | null | undefined;
  /** Smiles while somebody looks at them. */
  glad?: boolean;
  /** Both arms up. */
  cheer?: boolean;
}) {
  const f = avatarOf(preset);
  return (
    <span className="gbp" data-paint="colour" aria-hidden>
      <Peep
        f={{
          ...f,
          ...(glad ? { face: 'Smile Big' } : {}),
          ...(cheer ? { body: 'Pointing Up' } : {}),
        }}
      />
    </span>
  );
});
