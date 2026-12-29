'use client';

/** Somebody of the month as a drawing. A place whose holder is not shown is an empty ring, the same for everybody. */
import { Fragment, memo, type CSSProperties } from 'react';
import type { Row } from '../../../../lib/leaderboard/month';
import { ClientAvatar } from '../../../avatars/ClientAvatar';

/** A long name breaks after a dot, a dash or a line, never inside a word. */
export const Handle = ({ name }: { name: string }) => (
  <bdi
    data-long={name.length > 15 || undefined}
    style={{ '--len': name.length } as CSSProperties}
  >
    {name.split(/(?<=[._-])/).map((x, i) => (
      <Fragment key={i}>
        {i ? <wbr /> : null}
        {x}
      </Fragment>
    ))}
  </bdi>
);
export const Person = memo(function Person({
  row,
  glad,
  cheer,
}: {
  row: Pick<Row, 'name' | 'drawing'>;
  glad?: boolean;
  /** Arms up, for the first place only. */
  cheer?: boolean;
}) {
  return row.name === null ? (
    <span className="gbn" aria-hidden />
  ) : (
    <ClientAvatar preset={row.drawing} glad={glad} cheer={cheer} />
  );
});
