'use client';

/** A workspace, told so it can only be a workspace: even when its whole name is one letter. */
import { Building2 } from 'lucide-react';
import { PlaceTile, useParts } from './parts';
import type { Item } from './model';
import { useLine } from './use';

const SHORT = 2;
function useName(item: Item) {
  const { shell } = useParts();
  const { t } = useLine();
  const w = item.ws ? shell.byId.get(item.ws) : undefined;
  const name = w?.label ?? (item.ws ? (item.name ?? t.place) : t.platform);
  return { name, short: [...name.trim()].length <= SHORT };
}

/** A name this short looks like a button on its own, so the word "workspace" stands before it. */
export function Name({ item, hint }: { item: Item; hint?: boolean }) {
  const { t } = useLine();
  const { name, short } = useName(item);
  return (
    <span
      className="ln-place"
      data-hint={hint ? name : undefined}
      data-hint-cut={hint || undefined}
    >
      {short ? <span className="ln-place-word">{t.place}</span> : null}
      <bdi dir="auto">{name}</bdi>
    </span>
  );
}
/** Its initials would only repeat a very short name, and an X in a square reads as "close". */
export function Tile({ item, size }: { item: Item; size: number }) {
  const { short } = useName(item);
  if (!short) return <PlaceTile item={item} size={size} />;
  return (
    <span
      aria-hidden
      className="dk-tile dk-tile-ws ln-tile"
      style={{ inlineSize: size, blockSize: size }}
    >
      <Building2 size={size * 0.54} />
    </span>
  );
}
