import { describe, expect, it } from 'vitest';
import { looksPageFrom } from '../../../lib/platform-owner/look-list';
import { changesToSend } from '../../../lib/platform-owner/look-parts';

describe('what the look sends', () => {
  const one = (part: string, to: string | null, seen = 1) =>
    changesToSend([{ part, to, seen }], {})?.changes[part];
  it('turns every part into the words the database uses', () => {
    expect(one('colour', null)).toBe('#0071E3');
    expect(one('colour', '#0f766e')).toBe('#0F766E');
    expect(one('corners', 'rounded')).toBe('soft');
    expect(one('tone', 'warm')).toBe('warm');
    expect(one('signin', 'coach')).toBe('coach');
    expect(one('nameAr', '  نادي النيل ')).toBe('نادي النيل');
    expect(one('img:logo', 'https://anything')).toBe('put');
    expect(one('img:logo', null)).toBeNull();
  });
  it('sends the versions of the whole page, so untouched news can be told', () => {
    expect(
      changesToSend([{ part: 'corners', to: 'compact', seen: 4 }], {
        colour: 2,
        corners: 3,
      }),
    ).toEqual({
      changes: { corners: 'tight' },
      seen: { colour: 2, corners: 4 },
    });
  });
  it.each([
    [[]],
    [[{ part: 'colour', to: 'red', seen: 1 }]],
    [[{ part: 'corners', to: 'soft', seen: 1 }]],
    [[{ part: 'corners', to: null, seen: 1 }]],
    [[{ part: 'img:../x', to: 'put', seen: 1 }]],
    [[{ part: 'owner', to: 'me', seen: 1 }]],
    [[{ part: 'nameEn', to: 'x'.repeat(1001), seen: 1 }]],
    [[{ part: 'colour', to: '#000000', seen: -1 }]],
    ['colour'],
  ])('refuses %j', (list) => {
    expect(changesToSend(list, {})).toBeNull();
  });
  it('refuses versions that are not versions', () => {
    expect(
      changesToSend([{ part: 'tone', to: 'warm', seen: 1 }], { tone: 'x' }),
    ).toBeNull();
  });
});

describe('one page of the looks', () => {
  const picture = (id: string) => (slot: string, stamp: string) =>
    `${id}/${slot}/${stamp}`;
  it('keeps who, what and when, and nobody when it was the reader', () => {
    expect(
      looksPageFrom(
        {
          status: 'ok',
          total: 41,
          everything: 520,
          rows: [
            {
              id: 'a',
              name: 'Nile',
              mark: { color: '#0f766e', corner: 'soft', logo: 's1' },
              last: { part: 'colour', at: 'T', mine: false, by: 'u1' },
            },
            {
              id: 'b',
              name: 'Giza',
              mark: { color: null, corner: null, logo: null },
              last: { part: 'tone', at: 'T', mine: true, by: 'me' },
            },
            { id: 'c', name: 'Alex', mark: null, last: null },
            { id: 'd' },
          ],
        },
        picture,
      ),
    ).toEqual({
      total: 41,
      all: 520,
      rows: [
        {
          id: 'a',
          label: 'Nile',
          mark: { colour: '#0F766E', corners: 'rounded', logo: 'a/logo/s1' },
          last: { part: 'colour', at: 'T', by: 'u1' },
        },
        {
          id: 'b',
          label: 'Giza',
          mark: { colour: null, corners: 'standard', logo: null },
          last: { part: 'tone', at: 'T', by: null },
        },
        {
          id: 'c',
          label: 'Alex',
          mark: { colour: null, corners: 'standard', logo: null },
          last: null,
        },
      ],
    });
  });
  it('says it could not be read instead of showing an empty list', () => {
    expect(looksPageFrom(null, picture)).toBeNull();
    expect(looksPageFrom({ status: 'invalid_input' }, picture)).toBeNull();
    expect(looksPageFrom({ status: 'ok', rows: [] }, picture)).toBeNull();
  });
});
