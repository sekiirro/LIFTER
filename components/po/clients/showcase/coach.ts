/** What a coach is sent of an invented client in the list: the phone, whether they are their own, and no other coach's name. */
import type { ClientDirectoryRow } from '../../../../lib/client-directory/directory-v2';
import type { CoachRow } from '../../../tp/clients/rows';
import { phoneOf } from './file';
import { COACHES, type Person } from './people';
import { displayName } from '../../../../lib/client-directory/table-model';

export const coachRow = (row: ClientDirectoryRow): CoachRow => ({
  ...row,
  responsibleTrainerName: null,
  isAssignedToMe: row.responsibleTrainerName === COACHES[0]!.name,
  phone: phoneOf(Number(row.clientId.slice(-6))),
  /* The sample sells its long packages in months. */
  purchasedMonths:
    row.purchasedDuration && [30, 90, 180].includes(row.purchasedDuration)
      ? row.purchasedDuration / 30
      : null,
});

const plain = (x: string) =>
  x
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
/** One letter wrong, missing, too many or swapped. */
const near = (a: string, b: string) => {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const rest = [a.slice(i), b.slice(i)] as const,
    [x, y] = rest;
  return (
    x.slice(1) === y.slice(1) ||
    x === y.slice(1) ||
    x.slice(1) === y ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
};
/** Stands for the database's search in the sample, roughly: 0 exact, 1 from its beginning, 2 inside, 3 with a slip. null: not them. */
export function fit(p: Person, asked: string): number | null {
  const word = plain(asked).trim(),
    at = word.replace(/^(https?:\/\/)?(t|telegram)\.me\/|^@/, ''),
    only = at !== word,
    handles = [p.row.telegramUsername, p.row.platformUsername].map((x) =>
      plain(x ?? ''),
    ),
    ranks: number[] = [];
  const put = (text: string, part: string) => {
    if (part && text.includes(part))
      ranks.push(text === part ? 0 : text.startsWith(part) ? 1 : 2);
  };
  for (const h of handles) put(h, at.replace(/[/?].*$/, ''));
  if (only) return ranks.length ? Math.min(...ranks) : null;
  if (/^[\d\s+().-]+$/.test(word)) {
    const digits = word.replace(/\D/g, '').replace(/^00/, ''),
      phone = (phoneOf(Number(p.id.slice(-6))) ?? '').slice(1);
    if (digits.length > 2)
      put(phone, digits.startsWith('0') ? digits.slice(1) : digits);
  }
  const name = plain(displayName(p.row)),
    words = name.split(' '),
    parts = word.split(/\s+/);
  if (name === word) ranks.push(0);
  else {
    const each = parts.map((x) =>
      words.some((w) => w.startsWith(x))
        ? 1
        : words.some((w) => w.includes(x))
          ? 2
          : words.some((w) => near(x, w))
            ? 3
            : null,
    );
    if (each.every((x) => x !== null)) ranks.push(Math.max(...each));
  }
  return ranks.length ? Math.min(...ranks) : null;
}
