'use client';

/** A client as a drawing. Pleased when somebody looks at them. Without one: a plate of the gym. */
import { Fragment, memo, type CSSProperties } from 'react';
import { faceOf } from '../data';
import type { Figure } from '../../po/people/figure';
import { Peep } from '../../po/people/Peep';
import { useDesk } from '../kit';
import { Plate } from './Plate';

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
  name,
  n,
  glad,
  cheer,
}: {
  name: string | null;
  /** On the stage a plate says the place. In a row the place already stands beside it. */
  n?: number | null;
  glad?: boolean;
  /** Arms up, for the first place only. */
  cheer?: boolean;
}) {
  const { drawn, mark } = useDesk();
  const f = drawn ? faceOf(name) : null;
  /* No name: an empty ring, the same for everybody. No drawing: the gym's plate. Neither can be told apart from another. */
  if (name === null) return <Plate blank />;
  if (!f) return <Plate label={drawn ? mark : (n ?? mark)} />;
  const shown: Figure = {
    ...f,
    ...(glad ? { face: 'Smile Big' } : {}),
    ...(cheer ? { body: 'Pointing Up' } : {}),
  } as Figure;
  return (
    <span className="bp" data-paint="colour" aria-hidden>
      <Peep f={shown} />
    </span>
  );
});
