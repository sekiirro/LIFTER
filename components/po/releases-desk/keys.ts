'use client';

/* Keys of this page. By their place on the keyboard, so Arabic and English layouts work alike. They stay silent while
   somebody types, composes, or has something open over the page, after the shell's own G, and when single keys are
   switched off in the shell. There is none for publishing. */
import { layerOpen, pageKeyAllowed } from '../deck/pageKeys';
type Do = (e: KeyboardEvent) => void;
/** `any`: also while typing, for keys that write nothing (F8, Ctrl or ⌘ with S). */
export function onKeys(
  single: Record<string, Do>,
  any: Record<string, Do> = {},
): () => void {
  const on = (e: KeyboardEvent) => {
    if (
      e.isComposing ||
      e.keyCode === 229 ||
      e.defaultPrevented ||
      e.repeat ||
      layerOpen()
    )
      return;
    const mod = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
    const wide = any[mod ? `Mod+${e.code}` : e.code];
    if (wide && (mod || !(e.metaKey || e.ctrlKey || e.altKey))) {
      e.preventDefault();
      return wide(e);
    }
    const f = single[e.code];
    if (!f || e.shiftKey || !pageKeyAllowed(e)) return;
    e.preventDefault();
    f(e);
  };
  window.addEventListener('keydown', on);
  return () => window.removeEventListener('keydown', on);
}
