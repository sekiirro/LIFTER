/* What the list asks of the server. Every answer comes from an action that checks the person's rights again. */
export type Person = { id: string; name: string; code: string | null };
export type PersonNow = {
  coach: string | null;
  now: string | null;
  others: string[];
};
export type Api = {
  rename: (id: string, title: string) => Promise<'ok' | 'stale' | 'failed'>;
  /** The id of the new template. */
  duplicate: (id: string, title: string) => Promise<string | null>;
  remove: (id: string) => Promise<boolean>;
  people: (
    query: string,
    page: number,
  ) => Promise<{ list: Person[]; more: boolean } | null>;
  person: (id: string) => Promise<PersonNow | null>;
  /** Puts another exercise where one was, as a new version. */
  replace: (
    id: string,
    item: string,
    exercise: string,
  ) => Promise<'ok' | 'stale' | 'failed'>;
  /** The id of the draft. The same key never makes a second one. */
  assign: (input: {
    template: string;
    client: string;
    title: string;
    key: string;
  }) => Promise<string | null>;
};
