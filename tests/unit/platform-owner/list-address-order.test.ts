import { describe, expect, it } from 'vitest';
import {
  readListAddress,
  writeListAddress,
  type ListAddress,
} from '../../../lib/client-directory/list-address';
import { DEFAULT_SORT } from '../../../lib/client-directory/table-model';

const written = (a: ListAddress) =>
  writeListAddress(
    new URLSearchParams({ workspace: 'w' }),
    a,
    DEFAULT_SORT,
  ).toString();

describe('the order in a list’s address', () => {
  it.each([
    ['nothing', {}],
    ['the usual order', { sort: 'urgency', dir: 'asc' }],
    ['a search', { q: 'mona', sort: 'urgency', dir: 'asc' }],
  ])('stays out of an owner’s address that names %s', (_, query) => {
    const read = readListAddress(query);
    expect(read).not.toHaveProperty('picked');
    expect(read.sort).toEqual(DEFAULT_SORT);
    expect(written(read)).toBe(
      'q' in query ? 'workspace=w&q=mona' : 'workspace=w',
    );
  });
  it('is written when it is another one, as before', () => {
    expect(written(readListAddress({ sort: 'expiry', dir: 'desc' }))).toBe(
      'workspace=w&sort=expiry&dir=desc',
    );
  });
  it('is written whole when a coach picked it by hand', () => {
    expect(written({ ...readListAddress({}), picked: true })).toBe(
      'workspace=w&sort=urgency&dir=asc',
    );
  });
});
