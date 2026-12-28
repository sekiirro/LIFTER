/** The drawn portrait as it is stored: names of Open Peeps parts and colour numbers (staff_profiles.look). */
export type Look = {
  head: string;
  face: string;
  body: string;
  beard?: string;
  glasses?: string;
  skin: number;
  hair: number;
  wear: number;
  ground: number;
};
const NAME = /^[A-Za-z0-9][A-Za-z0-9 -]{0,39}$/;
const isName = (x: unknown): x is string =>
  typeof x === 'string' && NAME.test(x);
const isNumber = (x: unknown): x is number =>
  Number.isInteger(x) && (x as number) >= 0 && (x as number) < 100;

/** The same rule the database keeps. Anything else is no look at all. */
export function parseLook(raw: unknown): Look | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const l = raw as Record<string, unknown>;
  if (![l.head, l.face, l.body].every(isName)) return null;
  if (![l.skin, l.hair, l.wear, l.ground].every(isNumber)) return null;
  if (l.beard !== undefined && !isName(l.beard)) return null;
  if (l.glasses !== undefined && !isName(l.glasses)) return null;
  return {
    head: l.head as string,
    face: l.face as string,
    body: l.body as string,
    ...(l.beard ? { beard: l.beard as string } : {}),
    ...(l.glasses ? { glasses: l.glasses as string } : {}),
    skin: l.skin as number,
    hair: l.hair as number,
    wear: l.wear as number,
    ground: l.ground as number,
  };
}
