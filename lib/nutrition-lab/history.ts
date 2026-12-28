/** Undo and redo over immutable plans. Typing in one place becomes one step. Pure. */
export type Step = {
  /** What the button and the message say, for example "delete". */
  label: string;
  /** Steps with the same key inside the window join into one. */
  key?: string;
  /** Where the person was, so undo can take them back there. */
  focus?: string | null;
  at: number;
};
export type History<T> = {
  present: T;
  past: { doc: T; step: Step }[];
  future: { doc: T; step: Step }[];
};

export const LIMIT = 100;
export const JOIN_MS = 1200;

export const startHistory = <T>(present: T): History<T> => ({
  present,
  past: [],
  future: [],
});

export function push<T>(history: History<T>, next: T, step: Step): History<T> {
  if (next === history.present) return history;
  const last = history.past.at(-1);
  if (
    last &&
    step.key &&
    last.step.key === step.key &&
    step.at - last.step.at < JOIN_MS &&
    !history.future.length
  )
    return {
      present: next,
      past: [
        ...history.past.slice(0, -1),
        { doc: last.doc, step: { ...last.step, at: step.at } },
      ],
      future: [],
    };
  return {
    present: next,
    past: [...history.past, { doc: history.present, step }].slice(-LIMIT),
    future: [],
  };
}

export function undo<T>(history: History<T>): History<T> {
  const last = history.past.at(-1);
  if (!last) return history;
  return {
    present: last.doc,
    past: history.past.slice(0, -1),
    future: [{ doc: history.present, step: last.step }, ...history.future],
  };
}
export function redo<T>(history: History<T>): History<T> {
  const next = history.future[0];
  if (!next) return history;
  return {
    present: next.doc,
    past: [...history.past, { doc: history.present, step: next.step }],
    future: history.future.slice(1),
  };
}
/** After a merge with someone else's version the old steps would undo their work: start again. */
export const rebase = <T>(present: T): History<T> => startHistory(present);
