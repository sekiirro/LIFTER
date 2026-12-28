import { describe, expect, it } from 'vitest';
import { parseLook } from '../../../lib/platform-owner/look';
import {
  cleanName,
  isNameAllowed,
  movesFor,
  onlyOwnerOf,
  type Person,
} from '../../../lib/platform-owner/people';

const person = (id: string, over: Partial<Person>): Person =>
  ({
    id,
    name: id,
    email: `${id}@example.test`,
    role: 'coach',
    added: '2026-01-01T00:00:00Z',
    places: [],
    left: [],
    invite: null,
    joined: '2026-01-01T00:00:00Z',
    seen: null,
    pay: null,
    look: null,
    version: 0,
    ...over,
  }) as Person;
const place = (ws: string, clients = 0) => ({
  ws,
  since: '2026-01-01T00:00:00Z',
  clients,
  given: null,
  last: null,
});

describe('names, as the database keeps them', () => {
  it('straightens what a phone or a pasted text brings along', () => {
    expect(cleanName('  Seán   O’Brien–Smith\u200f ')).toBe(
      "Seán O'Brien-Smith",
    );
    expect(cleanName('e\u0301va')).toBe('éva');
  });
  it.each(['ندى محمد', '王秀英', "O'Brien", 'Dr. Sam', 'Anne-Marie'])(
    'allows %s',
    (name) => expect(isNameAllowed(name)).toBe(true),
  );
  it.each(['Nada 2', 'Sam (Nile)', '👩🏽 Priya', '<b>x</b>', ''])(
    'refuses %s',
    (name) => expect(isNameAllowed(name)).toBe(false),
  );
});

describe('leaving', () => {
  it('gives every client to the coach with the fewest, one by one', () => {
    const gone = person('gone', { places: [place('w', 5)] });
    const [plan] = movesFor(gone, [
      gone,
      person('a', { places: [place('w', 1)] }),
      person('b', { places: [place('w', 4)] }),
      person('elsewhere', { places: [place('x', 0)] }),
      person('sales', { role: 'sales', places: [place('w')] }),
    ]);
    expect(plan!.alone).toBe(false);
    expect(Object.fromEntries(plan!.to.map((x) => [x.id, x.n]))).toEqual({
      a: 4,
      b: 1,
    });
  });
  it('says so when nobody is left to take them', () => {
    const gone = person('gone', { places: [place('w', 3)] });
    expect(movesFor(gone, [gone])[0]).toMatchObject({ from: 3, alone: true });
  });
  it('knows the last owner of a workspace', () => {
    const o = person('o', { role: 'owner', places: [place('w'), place('x')] });
    const other = person('p', { role: 'owner', places: [place('x')] });
    expect(onlyOwnerOf(o, [o, other])).toEqual(['w']);
  });
});

describe('looks', () => {
  const look = {
    head: 'Bun',
    face: 'Smile',
    body: 'Hoodie',
    skin: 1,
    hair: 0,
    wear: 2,
    ground: 3,
  };
  it('keeps the parts it knows and nothing else', () => {
    expect(parseLook({ ...look, script: 'x' })).toEqual(look);
  });
  it.each([
    [{ ...look, head: '<svg/onload=1>' }],
    [{ ...look, ground: 3.5 }],
    [{ ...look, glasses: 7 }],
    [null],
    [[]],
  ])('refuses %j', (raw) => expect(parseLook(raw)).toBeNull());
});
