const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && UUID.test(v);

/** The library's own address for what an older link asked. A workspace that is not an id is passed on, and refused there. */
export function libraryAddress(to: {
  exercise?: string;
  show?: 'new';
  workspace?: string | string[];
}): string {
  const q = new URLSearchParams();
  const workspace = Array.isArray(to.workspace) ? 'invalid' : to.workspace;
  if (workspace) q.set('workspace', workspace);
  if (to.exercise) q.set('exercise', to.exercise);
  if (to.show) q.set('show', to.show);
  return `/exercise-library${q.size ? `?${q}` : ''}`;
}
