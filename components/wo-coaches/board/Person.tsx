'use client';

/** A client as a drawing. Pleased when somebody looks at them. Without a name: a shape that says nothing. */
import { Fragment, memo } from 'react';
import { faceOf } from '../data';
import { figureFor, type Figure } from '../../po/people/figure';
import { Peep } from '../../po/people/Peep';

/** A long name breaks after a dot, a dash or a line, never inside a word. */
export const Handle = ({ name }: { name: string }) => (
  <bdi>
    {name.split(/(?<=[._-])/).map((x, i) => (
      <Fragment key={i}>
        {i ? <wbr /> : null}
        {x}
      </Fragment>
    ))}
  </bdi>
);
const BLANK = figureFor('nobody', 0);
export const Person = memo(function Person({
  name,
  glad,
  cheer,
}: {
  name: string | null;
  glad?: boolean;
  /** Arms up, for the first place only. */
  cheer?: boolean;
}) {
  const f = faceOf(name);
  /* No name or no picture given: the same neutral shape for everybody, so it can never be told who. */
  if (!f)
    return (
      <span className="bp" data-blank="" aria-hidden>
        <Peep f={BLANK} tone="flat" />
      </span>
    );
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
