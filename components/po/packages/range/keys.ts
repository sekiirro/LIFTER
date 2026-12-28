'use client';

import { useEffect, useRef } from 'react';
import { useDeckContext } from '../../deck/context';

/** Must match the shell's G-sequence timeout (`SEQUENCE_MS` in `deck/useDeck.ts`). */
const SHELL_SEQUENCE_MS = 1600;

const BUSY =
  'dialog[open], [aria-modal="true"]:not([hidden]), [role="dialog"]:not(dialog):not([hidden]), [role="alertdialog"]:not(dialog):not([hidden]), .dk-sel[data-open], .bpanel, [role="menu"], [role="listbox"]:not(select)';

const TEXT_FIELD =
  'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]), textarea, [role="textbox"], [role="searchbox"], [role="spinbutton"]';

const COMBO = 'select, [role="combobox"]';

function isEditable(el: Element | null) {
  if (!el) return false;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  if (
    el.closest?.(
      '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
    )
  )
    return true;
  return !!el.closest?.(TEXT_FIELD);
}

function isCombobox(el: Element | null) {
  return !!el?.closest?.(COMBO);
}

/** Letters by their place on the keyboard, so they work under an Arabic layout too. Returns true when it was for this page. */
export function useKeys(
  act: (code: string, e: KeyboardEvent, letters: boolean) => boolean,
) {
  const deck = useDeckContext();
  const letters = deck?.single ?? true;
  const hinting = deck?.hinting ?? false;
  const latest = useRef(act);
  const hintingRef = useRef(hinting);
  const gRef = useRef(0);
  useEffect(() => {
    latest.current = act;
  });
  useEffect(() => {
    if (hintingRef.current && !hinting) gRef.current = 0;
    hintingRef.current = hinting;
  }, [hinting]);
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (
        e.isComposing ||
        e.key === 'Process' ||
        e.keyCode === 229 ||
        e.defaultPrevented ||
        e.repeat
      )
        return;
      const el = e.target instanceof Element ? e.target : null;
      const mod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      if (document.querySelector(BUSY)) {
        gRef.current = 0;
        return;
      }
      if (!mod && (e.ctrlKey || e.metaKey || e.altKey)) return;
      const combo = isCombobox(el);
      const text = combo || isEditable(el);
      /* G is the shell's: while its sequence is open (or hinting), the next key belongs to the shell. */
      const inG =
        hintingRef.current ||
        (gRef.current > 0 && Date.now() - gRef.current < SHELL_SEQUENCE_MS);
      if (inG) {
        if (e.key === 'Shift') return;
        gRef.current = 0;
        if (!mod) return;
      }
      if (e.code === 'KeyG' && letters && !mod && !e.shiftKey && !text) {
        gRef.current = Date.now();
        return;
      }
      if (combo && !mod) return;
      if (text && !mod && e.key !== 'Escape') return;
      if (latest.current(mod ? `mod+${e.code}` : e.code, e, letters))
        e.preventDefault();
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, [letters]);
}
