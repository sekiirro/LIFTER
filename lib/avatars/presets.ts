/**
 * The ready-made drawings a client can have (Open Peeps by Pablo Stanley, CC0). The database keeps only the key
 * (`app_private.client_avatars`), drawn at random until the client chooses. A drawing says nothing about anybody and many
 * people share one: it is no proof of who somebody is.
 */
import type { Look } from '../platform-owner/look';

const of = (
  head: string,
  face: string,
  body: string,
  skin: number,
  hair: number,
  wear: number,
  more: Partial<Look> = {},
): Look => ({ head, face, body, skin, hair, wear, ground: 0, ...more });

/** Given to somebody who has not chosen. The same keys as `app_private.client_avatar_defaults()`. */
const GIVEN = {
  sol: of('Afro', 'Smile', 'Tee 1', 3, 4, 3),
  nilo: of('Short 4', 'Cheeky', 'Hoodie', 1, 3, 0),
  rio: of('Twists', 'Calm', 'Striped Tee', 4, 5, 1),
  kai: of('hat-beanie', 'Smile', 'Sweater', 0, 2, 2),
  juno: of('Medium 1', 'Cute', 'jacket', 2, 4, 5),
  remy: of('Medium 3', 'Calm', 'Button Shirt 1', 1, 1, 6),
  ari: of('Long Curly', 'Smile', 'Hoodie', 2, 3, 4),
  noa: of('Medium 2', 'Cheeky', 'Striped Tee', 0, 2, 0),
  milo: of('Flat Top', 'Smile', 'Sweater', 3, 5, 3),
  luca: of('Short 1', 'Cute', 'Button Shirt 2', 0, 4, 2),
  zuri: of('Dreads 1', 'Smile', 'Tee 1', 4, 4, 5),
  indi: of('Short 5', 'Calm', 'jacket', 2, 5, 1, { glasses: 'Glasses 2' }),
  sami: of('Cornrows', 'Smile', 'Hoodie', 3, 4, 2),
  lou: of('hat-hip', 'Cute', 'Striped Tee', 1, 3, 4),
  maro: of('Short 2', 'Calm', 'Tee 1', 2, 3, 0),
  tala: of('Medium Bangs 2', 'Smile', 'Sweater', 1, 4, 1),
  yuki: of('Medium Bangs', 'Calm', 'Button Shirt 1', 0, 5, 3, {
    glasses: 'Glasses 3',
  }),
  oz: of('Pomp', 'Cheeky', 'jacket', 1, 1, 2),
  bo: of('Twists 2', 'Cute', 'Button Shirt 2', 3, 5, 6),
  kit: of('Short 3', 'Smile', 'Striped Tee', 0, 3, 5),
  ravi: of('Dreads 2', 'Calm', 'Hoodie', 3, 3, 1),
  eli: of('Flat Top Long', 'Smile', 'Tee 1', 2, 4, 6),
  coco: of('Long Afro', 'Cheeky', 'jacket', 4, 5, 3),
  uma: of('Medium Straight', 'Cute', 'Hoodie', 1, 5, 3),
} satisfies Record<string, Look>;

/** These say something about a person, so only the person may take them. For the choice after the intake, later. */
const CHOSEN = {
  noor: of('Hijab', 'Smile', 'Sweater', 1, 5, 2),
  hana: of('Hijab', 'Cute', 'Striped Tee', 2, 5, 6),
  layal: of('Bun', 'Smile', 'Tee 1', 0, 4, 1),
  farah: of('Long Bangs', 'Cute', 'Button Shirt 1', 1, 3, 4),
  ziad: of('Short 4', 'Smile', 'Hoodie', 2, 5, 3, { beard: 'Full 2' }),
  omar: of('Shaved 2', 'Calm', 'Tee 1', 1, 4, 5, { beard: 'Goatee 1' }),
  gado: of('Gray Short', 'Smile', 'Button Shirt 2', 1, 0, 0),
  teta: of('Gray Medium', 'Smile', 'Sweater', 0, 0, 4),
} satisfies Record<string, Look>;

export const AVATARS: Readonly<Record<string, Look>> = { ...GIVEN, ...CHOSEN };
export const AVATAR_KEYS = Object.keys(AVATARS);
export const GIVEN_KEYS = Object.keys(GIVEN);
/** For a key nobody knows any more: a plain person instead of a hole. */
const PLAIN = of('Short 1', 'Calm', 'Tee 1', 1, 4, 8);
export const avatarOf = (key: string | null | undefined): Look =>
  (key && Object.hasOwn(AVATARS, key) && AVATARS[key]) || PLAIN;
