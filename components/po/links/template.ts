/** The client's message as words and details. A detail is only its name here: what it stands for is filled in for each
    link, on screen, and an address never gets into what is saved. */
import type { Locale } from '../../../lib/design/preferences';
import {
  SECRET,
  tidy,
  type Body,
  type Link,
  type Template,
  type Var,
} from '../../../lib/platform-owner/registration-links';
import { clock, moneyIn, nameOf, partsOf, partWhen } from './logic';
import { wordsFor } from './words';

type Piece = Body[number];

export { tidy, VARS } from '../../../lib/platform-owner/registration-links';
export type {
  Body,
  Template,
  Var,
} from '../../../lib/platform-owner/registration-links';

const v = (x: Var): Piece => ({ v: x });
export const ORIGINAL: Template = {
  id: 'lifter',
  name: '',
  en: [
    'Hi, here’s your registration link for ',
    v('package'),
    ' at ',
    v('workspace'),
    '.\nIt runs for ',
    v('days'),
    ' and costs ',
    v('price'),
    ':\n',
    v('plan'),
    '\nThe link is for one registration and works until ',
    v('ends'),
    ', Cairo time.\n',
    v('link'),
  ],
  ar: [
    'أهلًا، ده رابط التسجيل في ',
    v('package'),
    ' مع ',
    v('workspace'),
    '.\nالمدة ',
    v('days'),
    '، والسعر ',
    v('price'),
    ':\n',
    v('plan'),
    '\nالرابط لتسجيل واحد، وشغال لحد ',
    v('ends'),
    ' بتوقيت القاهرة.\n',
    v('link'),
  ],
};
export const blank = (): Pick<Template, 'ar' | 'en'> => ({
  en: ['Hi, welcome to ', v('workspace'), '!\n', v('link')],
  ar: ['أهلًا بيك في ', v('workspace'), '!\n', v('link')],
});

const apart = (s: string) => `\u2068${s}\u2069`;
const day = (l: Locale, at: string) =>
  new Intl.DateTimeFormat(l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    timeZone: 'Africa/Cairo',
    day: 'numeric',
    month: 'short',
  }).format(new Date(at));

/** What each detail says for one link. Notes, commission and who made it are not among them. */
export function valuesFor(
  link: Link,
  to: Locale,
  workspace: string,
  address: string,
): Record<Var, string> {
  const t = wordsFor(to);
  const parts = partsOf(link);
  return {
    workspace: apart(workspace),
    package: apart(nameOf(link)),
    days: t.term(link.duration_days, link.duration_months),
    price: moneyIn(link.price_minor, link.currency),
    first: moneyIn(parts[0]!.amount, link.currency),
    plan: parts
      .map(
        (x) =>
          `• ${moneyIn(x.amount, link.currency)} ${partWhen(x.days, t).replace(/^On/, 'on')}`,
      )
      .join('\n'),
    /* Read tomorrow, "tomorrow" would be wrong: the message names the day. */
    ends: t.at(day(to, link.valid_until), clock(link.valid_until, to)),
    link: address,
  };
}
export const fill = (body: Body, values: Record<Var, string>) =>
  body.map((p) => (typeof p === 'string' ? p : values[p.v])).join('');
export const has = (body: Body, x: Var) =>
  body.some((p) => typeof p !== 'string' && p.v === x);
export const same = (a: Body, b: Body) =>
  JSON.stringify(tidy(a)) === JSON.stringify(tidy(b));

/** `search` starts from the beginning every time; `test` would remember where it stopped. */
export const holdsAddress = (text: string) => text.search(SECRET) >= 0;
