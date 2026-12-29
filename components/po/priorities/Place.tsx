'use client';

/** Where something waits, told so it can only be that: even when the whole name is one letter. */
import { usePriorities } from './context';
import type { Item } from './model';

/** A name this short looks like a button on its own, so a word stands before it. */
export function Name({ item, hint }: { item: Item; hint?: boolean }) {
  const { name, word } = usePriorities().plan.usePlace(item);
  return (
    <span
      className="ln-place"
      data-hint={hint ? name : undefined}
      data-hint-cut={hint || undefined}
    >
      {word ? <span className="ln-place-word">{word}</span> : null}
      <bdi dir="auto">{name}</bdi>
    </span>
  );
}
export function Tile({ item, size }: { item: Item; size: number }) {
  return usePriorities().plan.usePlace(item).tile(size);
}
