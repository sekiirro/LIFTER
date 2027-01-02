import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PortalCaptures } from '../../../components/po/tours-studio/captures';
import type { Tour } from '../../../lib/platform-owner/releases';
import { newTourStep } from '../../../lib/platform-owner/releases';
import { stepHealth, type Known } from '../../../lib/tours/health';
import { nameNow, PLACES, upToDate } from '../../../lib/tours/places';
import { EVERY_PORTAL } from '../../../lib/tours/portals';

/*
 * After a redesign: `npm run tours:capture -- --portal <name>`, then this file says whether the captures are whole and
 * whether every promised name is still there. docs/product-tours/REFRESH.md has the rest.
 */
const DIR = 'public/platform-owner/tours';
const read = (portal: string) =>
  JSON.parse(
    readFileSync(`${DIR}/${portal.replace('_', '-')}.json`, 'utf8'),
  ) as PortalCaptures;
const slug = (portal: string, path: string) =>
  `${portal === 'workspace_owner' ? 'owner' : portal}-${path === '/' ? 'home' : path.slice(1).replace(/\//g, '-')}`;
const LOOKS = ['ar.dark', 'ar.light', 'en.dark', 'en.light'];
const files = new Set(readdirSync(DIR));

describe.each(EVERY_PORTAL.map((p) => [p.portal, p] as const))(
  'captures of %s',
  (portal, mine) => {
    const { pages } = read(portal);

    it('hold exactly the pages a tour can visit', () => {
      expect(Object.keys(pages).sort()).toEqual(
        mine.pages.map((p) => p.path).sort(),
      );
    });

    it('have every photograph, and are the ones that were measured', () => {
      for (const [path, devices] of Object.entries(pages))
        for (const device of ['desktop', 'phone'] as const) {
          const entry = devices[device]!;
          const at = `${path} ${device}`;
          expect(entry, at).toBeDefined();
          const print = createHash('sha1');
          const shots = LOOKS.flatMap((look) => {
            const name = `${slug(portal, path)}.${device}.${look}`;
            expect(files.has(`${name}.webp`), name).toBe(true);
            expect(files.has(`${name}.bare.webp`), `${name} bare`).toBe(
              Boolean(entry.bare),
            );
            return entry.bare
              ? [`${name}.bare.webp`, `${name}.webp`]
              : [`${name}.webp`];
          });
          for (const shot of shots.sort())
            print.update(readFileSync(`${DIR}/${shot}`));
          expect(print.digest('hex').slice(0, 8), at).toBe(entry.v);
        }
    });

    it('found every promised name, on a desk or in a hand', () => {
      for (const page of mine.pages) {
        const entry = pages[page.path]!;
        const seen = Object.values(entry).flatMap((d) =>
          Object.entries(d!.en).flatMap(([name, r]) => (r ? [name] : [])),
        );
        expect(seen, page.path).toEqual(
          expect.arrayContaining([...page.keeps]),
        );
        for (const d of Object.values(entry))
          for (const lang of ['en', 'ar'] as const) {
            expect(
              Object.values(d![lang]).filter(Boolean).length,
            ).toBeGreaterThanOrEqual(3);
            // Both languages draw the same page.
            expect(Object.keys(d![lang]).sort()).toEqual(
              Object.keys(d!.en).sort(),
            );
          }
      }
    });

    it('know what every part is called, in both languages', () => {
      for (const devices of Object.values(pages))
        for (const d of Object.values(devices))
          for (const name of Object.keys(d!.en)) {
            const words = PLACES[name]?.name ?? d!.said?.[name];
            expect(words?.en.trim(), name).toBeTruthy();
            expect(words?.ar.trim(), name).toBeTruthy();
          }
      for (const [name, place] of Object.entries(mine.places)) {
        expect(place.name.en.trim(), name).not.toBe('');
        expect(place.name.ar, name).toMatch(/[\u0600-\u06ff]/);
      }
    });

    it('never renames a part to one that is not there', () => {
      const names = new Set(
        Object.values(pages).flatMap((p) =>
          Object.values(p).flatMap((d) => Object.keys(d!.en)),
        ),
      );
      for (const old of Object.keys(mine.renamed)) {
        expect(names.has(old), `${old} is still on a page`).toBe(false);
        expect(names.has(nameNow(old)), `${old} leads nowhere`).toBe(true);
      }
    });
  },
);

it('gives a part one entry, in one portal', () => {
  const met = new Set<string>();
  for (const { places } of EVERY_PORTAL)
    for (const name of Object.keys(places)) {
      expect(met.has(name), name).toBe(false);
      met.add(name);
    }
});

it('leaves no photograph behind that nothing shows', () => {
  const used = new Set(
    EVERY_PORTAL.flatMap((p) =>
      p.pages.map((page) => slug(p.portal, page.path)),
    ),
  );
  for (const file of files)
    if (file.endsWith('.webp'))
      expect(used.has(file.split('.')[0]!), file).toBe(true);
  expect(existsSync(`${DIR}/client.json`)).toBe(true);
});

describe('a part under a new name', () => {
  const renamed = { 'old-card': 'mid-card', 'mid-card': 'new-card' };
  const tour: Tour = {
    id: 't',
    name: 'T',
    portal: 'client',
    steps: [newTourStep('/home', 'old-card'), newTourStep('/home', null)],
    updatedAt: '2026-12-25T00:00:00.000Z',
  };

  it('is followed to the end, and never in a circle', () => {
    expect(nameNow('old-card', renamed)).toBe('new-card');
    expect(nameNow('other', renamed)).toBe('other');
    expect(['a', 'b']).toContain(nameNow('a', { a: 'b', b: 'a' }));
  });

  it('is what a saved tour points at from then on', () => {
    expect(upToDate(tour, renamed).steps.map((s) => s.anchor)).toEqual([
      'new-card',
      null,
    ]);
    // Nothing renamed: the same tour, not a copy.
    expect(upToDate(tour, {})).toBe(tour);
  });

  it('is found by the health check, and a removed one is not', () => {
    const known: Known = () => ({ 'today-workout': 1 });
    expect(
      stepHealth(newTourStep('/home', 'today-workout'), 'client', known)
        .problem,
    ).toBeNull();
    expect(
      stepHealth(newTourStep('/home', 'old-card'), 'client', known).problem,
    ).not.toBeNull();
  });
});

it("a tour lights the owner's workspace card, not the whole window", () => {
  for (const [path, devices] of Object.entries(read('workspace_owner').pages))
    for (const [device, { en, ar }] of Object.entries(devices))
      for (const [lang, parts] of Object.entries({ en, ar })) {
        const [, , w, h] = parts['wo-workspace']!;
        expect(w, `${path} ${device} ${lang}`).toBeLessThan(300);
        expect(h, `${path} ${device} ${lang}`).toBeLessThan(120);
      }
});
