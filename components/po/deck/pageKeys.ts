'use client';

/* Shortcuts of the page that is open, so the shell's own list can show them first. */
import { useEffect, useRef, useSyncExternalStore } from 'react';

/** Shared by the Shell and page listeners, including listeners outside React.
 * Closed search lists stay mounted, so a hidden list must not own the keyboard. */
export function typing(target: EventTarget | null) {
  return (
    target instanceof Element &&
    ((target instanceof HTMLElement && target.isContentEditable) ||
      !!target.closest(
        'input,textarea,select,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"],[role="combobox"],[role="textbox"],[role="searchbox"],[role="spinbutton"],[role="slider"],[role="listbox"]',
      ))
  );
}

export function layerOpen() {
  return Array.from(
    document.querySelectorAll(
      'dialog[open], [aria-modal="true"]:not(dialog), .dk-sel[data-open], .bpanel, [data-overlay="picker"], [role="menu"], [role="listbox"]:not(select,[data-page-list]), [role="dialog"][data-state="open"], [role="alertdialog"]:not(dialog)',
    ),
  ).some(
    (el) =>
      !el.closest(
        '[hidden],[inert],[aria-hidden="true"],[data-state="closed"]',
      ),
  );
}

/** Single keys are off, or `G` was pressed and the next letter chooses a page: a page's own letters must not act. */
export const frameHasKeys = () =>
  !!document.querySelector(
    '[data-platform-shell]:is([data-single-keys="off"],[data-hinting])',
  );

export function pageKeyAllowed(e: KeyboardEvent) {
  return (
    !e.defaultPrevented &&
    !e.repeat &&
    !e.isComposing &&
    e.keyCode !== 229 &&
    e.key !== 'Process' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !typing(e.target) &&
    !frameHasKeys() &&
    !layerOpen()
  );
}

/** Use the same ordered options and change handler as the visible switcher. */
export function useNumberedOptions<T extends string>(
  title: string,
  options: readonly T[],
  labels: Record<T, string>,
  choose: (value: T) => void,
  enabled = true,
) {
  useEffect(() => {
    if (!enabled || !document.querySelector('[data-platform-shell]')) return;
    const clear = tellPageKeys(
      title,
      options.map((value, i) => [labels[value], [String(i + 1)]]),
    );
    const on = (e: KeyboardEvent) => {
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (
        !digit ||
        e.shiftKey ||
        (e.code.startsWith('Numpad') && e.key !== digit[1]) ||
        !pageKeyAllowed(e)
      )
        return;
      const value = options[Number(digit[1]) - 1];
      if (value === undefined) return;
      e.preventDefault();
      choose(value);
    };
    document.addEventListener('keydown', on);
    return () => {
      clear();
      document.removeEventListener('keydown', on);
    };
  }, [title, options, labels, choose, enabled]);
}

export function usePageSearch(title: string, label: string, enabled = true) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!enabled || !field.current) return;
    const clear = tellPageKeys(title, [[label, ['/']]]);
    const on = (e: KeyboardEvent) => {
      if (
        e.shiftKey ||
        (e.code !== 'Slash' && e.key !== '/') ||
        !field.current ||
        !pageKeyAllowed(e)
      )
        return;
      e.preventDefault();
      field.current.focus();
    };
    document.addEventListener('keydown', on);
    return () => {
      clear();
      document.removeEventListener('keydown', on);
    };
  }, [enabled, title, label]);
  return field;
}

export type PageKeys = {
  title: string;
  rows: readonly (readonly [string, readonly string[]])[];
  note?: string;
};
let now: PageKeys | null = null;
const heard = new Set<() => void>();
const tell = (next: PageKeys | null) => {
  now = next;
  heard.forEach((f) => f());
};
/** Returns what takes them away again. */
export function tellPageKeys(
  title: string,
  rows: PageKeys['rows'],
  note?: string,
): () => void {
  const mine: PageKeys = { title, rows, note };
  tell(mine);
  return () => {
    if (now === mine) tell(null);
  };
}
export const usePageKeys = () =>
  useSyncExternalStore(
    (f) => {
      heard.add(f);
      return () => heard.delete(f);
    },
    () => now,
    () => null,
  );

/** A page can open the list too, for people who do not know the key. */
const ASK = 'lifter:shortcuts';
export const askForKeys = () => window.dispatchEvent(new Event(ASK));
export function useAskedForKeys(open: () => void) {
  useEffect(() => {
    window.addEventListener(ASK, open);
    return () => window.removeEventListener(ASK, open);
  }, [open]);
}
