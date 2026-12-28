import type { Lab } from './store';

/** Loaded when it is first reached for, so opening a client does not wait for it. */
export const loadPicker = () =>
  import('./PlanPicker').then((it) => it.PlanPickerDialog);
/** The hand is on its way there: the window's code and the first plans it shows, which are kept for a minute. */
export const readyPicker = (lab: Lab) => {
  const { workspaceId, locale } = lab.get().init;
  void loadPicker().catch(() => undefined);
  void import('../../../plan-discovery/use-library')
    .then((it) => it.readFirst(workspaceId, locale))
    .catch(() => undefined);
};
