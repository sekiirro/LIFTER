/** Adding people from the clients list: what the window sends, and what it hears. No server code in here. */
import type { LinkOffer } from '../registration-links/list-model';
import type { Installment } from '../registration-links/validation';

export type Adding = {
  /** One per person: asking again with it can never add somebody twice. */
  key: string;
  name: string;
  /** ISO country, and the number as it was typed. Empty: the number begins with its country's code. */
  country: string;
  phone: string;
  email: string;
  birth: string;
  telegram: string;
  username: string;
  /** False: LIFTER proposed the username, so another one may be taken when it is in use. */
  chosen: boolean;
  password: string;
  versionId: string;
  parts: Installment[] | null;
};
/** `here`: in this gym. `taken`: elsewhere on LIFTER, never where. `format`: not a number of that country. */
export type InUse = Partial<
  Record<'phone' | 'email' | 'username', 'here' | 'taken' | 'format'>
>;
export type Added =
  /** `kept`: the password sent is the one that signs in. */
  | { status: 'in'; id: string; username: string; kept: boolean }
  | { status: 'taken'; taken: InUse }
  /** The package can't be sold any more, or costs something else now. */
  | { status: 'gone' }
  /** This key has already added somebody, with other details. */
  | { status: 'earlier' }
  | { status: 'denied' }
  | { status: 'refused' }
  /** Nobody knows: ask again with the same key. */
  | { status: 'unsure' };
export type Asked = Pick<Adding, 'country' | 'phone' | 'email' | 'username'>;
export type AddFirst = {
  offers: LinkOffer[];
  countries: { code: string; name: string; callingCode: string }[];
};
export const GROUP = 12;
export const MAX_ASKED = 500;
