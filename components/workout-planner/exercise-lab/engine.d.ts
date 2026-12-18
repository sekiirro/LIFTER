export const MARKUP: string;
export function mountExerciseLab(
  root: HTMLElement,
  // The engine is plain JavaScript and is shared by the client and template hosts.
  host: Record<string, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
): {
  templateToolbar: { leading: HTMLElement; trailing: HTMLElement } | null;
  setSaveState(state: string): void;
  destroy(): void;
};
