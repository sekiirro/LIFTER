/*
 * Keys a coach can change. No React and nothing about this lab, so another lab can take the file as it is: give it a list
 * of commands with their usual keys, keep what the coach changed, and ask it what a press means.
 * A key is written like "Ctrl+D", "Shift+Space", "Alt+ArrowUp" or "R". Letters are read by their place on the keyboard,
 * so they work with an Arabic layout too.
 */
export type Command<Id extends string = string> = {
  id: Id;
  ar: string;
  en: string;
  group: string;
  /** The usual key. */ key: string;
};
/** What the coach changed. null: this one has no key. */
export type Chosen = Record<string, string | null>;
export type Press = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
>;

const NAMED: Record<string, string> = {
  ' ': 'Space',
  Spacebar: 'Space',
  Del: 'Delete',
  Esc: 'Escape',
};
const MODS = new Set([
  'Control',
  'Shift',
  'Alt',
  'Meta',
  'AltGraph',
  'CapsLock',
  'Dead',
  'Process',
  'Unidentified',
]);
/** null while only a modifier is held. */
export function pressOf(e: Press): string | null {
  if (MODS.has(e.key)) return null;
  const letter = /^Key([A-Z])$/.exec(e.code)?.[1],
    digit = /^Digit(\d)$/.exec(e.code)?.[1];
  const sign =
    e.code === 'Slash'
      ? '/'
      : e.code === 'BracketLeft'
        ? '['
        : e.code === 'BracketRight'
          ? ']'
          : null;
  const name =
    letter ??
    digit ??
    sign ??
    NAMED[e.key] ??
    (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${name}`;
}
/** One letter with nothing held. */
export const isSingle = (key: string) => /^(?:Shift\+)?[A-Z]$/.test(key);
const SIGNS: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Enter: '↵',
  Delete: 'Del',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Escape: 'Esc',
};
export const keyParts = (key: string): string[] =>
  key.split('+').map((p) => SIGNS[p] ?? p);
export const keyText = (key: string | null) =>
  key ? keyParts(key).join(' ') : '';

export const keyFor = (c: Command, chosen: Chosen): string | null =>
  c.id in chosen ? chosen[c.id]! : c.key;
export function byPress<C extends Command>(
  commands: readonly C[],
  chosen: Chosen,
  singles = true,
): Map<string, C> {
  const map = new Map<string, C>();
  /* A key the coach gave away wins over a usual one, also when a later version brings a command with that key. */
  const own = (c: C) => (chosen[c.id] === undefined ? 0 : 1);
  for (const c of [...commands].sort((a, b) => own(a) - own(b))) {
    const k = keyFor(c, chosen);
    if (k && (singles || !isSingle(k))) map.set(k, c);
  }
  return map;
}

export type Reserved = { key: string; ar: string; en: string };
/** What stands in the way of a key: the page or the browser owns it, or another command has it. */
export type Verdict<C extends Command> =
  | { ok: true }
  | { ok: false; why: 'reserved'; by: Reserved }
  | { ok: false; why: 'taken'; by: C };
export const BROWSER: readonly Reserved[] = [
  'Ctrl+T',
  'Ctrl+N',
  'Ctrl+W',
  'Ctrl+Shift+T',
  'Ctrl+Shift+N',
  'Ctrl+Shift+W',
  'Ctrl+Tab',
  'F5',
  'F11',
  'F12',
  'Ctrl+R',
  'Ctrl+L',
  'Alt+F4',
].map((key) => ({ key, ar: 'المتصفح', en: 'the browser' }));
export function judge<C extends Command>(
  id: string,
  key: string,
  commands: readonly C[],
  chosen: Chosen,
  reserved: readonly Reserved[],
): Verdict<C> {
  const own = [...reserved, ...BROWSER].find((r) => r.key === key);
  if (own) return { ok: false, why: 'reserved', by: own };
  const other = commands.find((c) => c.id !== id && keyFor(c, chosen) === key);
  return other ? { ok: false, why: 'taken', by: other } : { ok: true };
}
/** Gives a key to a command. Whoever had it is left without one. The usual key is not written down, so it follows later changes. */
export function give(
  id: string,
  key: string | null,
  commands: readonly Command[],
  chosen: Chosen,
): Chosen {
  const next: Chosen = { ...chosen };
  if (key)
    for (const c of commands)
      if (c.id !== id && keyFor(c, next) === key) next[c.id] = null;
  if (commands.find((c) => c.id === id)?.key === key) delete next[id];
  else next[id] = key;
  return next;
}
