import { describe, expect, it, vi } from 'vitest';
import {
  differences,
  kindAhead,
  sameBooks,
  stateOf,
} from '../../../components/po/documents/store';
import { booksCopy } from '../../../components/po/documents/words';
import { booksSay } from '../../../components/po/documents/tab';
import { down, tie } from '../../../components/documents/books/flow';
import {
  apart,
  loadsOf,
  mealNote,
  setsSaid,
  sideOf,
  warmSaid,
} from '../../../components/documents/books/model';
import { wordsFor } from '../../../components/documents/books/words';
import { bookInk } from '../../../lib/documents/book-ink';
import { contrastRatio, type Hex } from '../../../lib/design/color';
import type { DocumentConfig } from '../../../lib/documents/types';
import {
  DEFAULT_DOCUMENT_CONFIG,
  onCurrentEdition,
} from '../../../lib/documents/validation';

vi.mock('server-only', () => ({}));

const live = onCurrentEdition(DEFAULT_DOCUMENT_CONFIG);
const draft: DocumentConfig = {
  ...live,
  nutrition: { ...live.nutrition, templateId: 'elite' },
};

describe('what publishing would change', () => {
  it('is nothing when nothing changed', () => {
    expect(differences(live, live)).toEqual([]);
    expect(sameBooks(live, structuredClone(live))).toBe(true);
  });
  it('names the design of the kind that changed, and only that', () => {
    expect(differences(live, draft).map((d) => d.what)).toEqual(['design']);
    expect(kindAhead(live, draft, 'nutrition')).toBe(true);
    expect(kindAhead(live, draft, 'workout')).toBe(false);
  });
  it('does not call a book a draft for something both books share', () => {
    expect(
      kindAhead(live, { ...live, showCover: !live.showCover }, 'nutrition'),
    ).toBe(false);
  });
  it('sees a colour written in small letters as the same colour', () => {
    const own = (accentColor: string): DocumentConfig => ({
      ...live,
      workout: { ...live.workout, colorMode: 'custom', accentColor },
    });
    expect(sameBooks(own('#AABBCC'), own('#aabbcc'))).toBe(true);
  });
  it('says the new artwork once', () => {
    const { templateId, colorMode, accentColor } = live.nutrition;
    const first = { templateId, colorMode, accentColor };
    const before: DocumentConfig = {
      ...live,
      schemaVersion: 1,
      nutrition: first,
      workout: first,
    };
    expect(differences(before, live)).toEqual([{ what: 'artwork' }]);
  });
  it('names an own design, and no colour of it', () => {
    const own: DocumentConfig = {
      ...live,
      workout: {
        edition: 2,
        templateId: 'own',
        colorMode: 'workspace',
        accentColor: null,
        artwork: 'a',
      },
    };
    const custom: DocumentConfig = {
      ...live,
      workout: { ...live.workout, colorMode: 'custom', accentColor: '#AABBCC' },
    };
    expect(differences(custom, own).map((d) => d.what)).toEqual(['design']);
    const next = {
      ...own,
      workout: { ...own.workout, artwork: 'b' },
    };
    expect(differences(own, next).map((d) => d.what)).toEqual(['design']);
    expect(stateOf({ live: own, draft: next }, 'workout', 'own')).toBe('draft');
  });
  it('calls LIFTER’s book live in a workspace that never published', () => {
    expect(stateOf({ live, draft: live }, 'nutrition', 'pulse')).toBe('live');
    expect(stateOf({ live, draft: live }, 'nutrition', 'elite')).toBeNull();
  });
});

describe('what is said', () => {
  it('shows what clients get on the tab, not the draft', () => {
    const books = { phase: 'ready', live, draft } as Parameters<
      typeof booksSay
    >[0];
    expect(booksSay(books, 'en')).not.toContain('Elite');
  });
  it('never joins an Arabic letter to a Latin name', () => {
    const c = booksCopy('ar');
    expect(c.stillTwo('Spectrum', 'Pulse')).not.toMatch(
      /[\u0600-\u06ff][A-Za-z]/,
    );
  });
});

describe('words on a page', () => {
  it('keeps the last two words together without changing the length', () => {
    const t =
      'Keep the elbows about 45° from the torso and lower under control.';
    expect(tie(t)).toHaveLength(t.length);
    expect(tie(t).endsWith('under\u00a0control.')).toBe(true);
    expect(tie('One')).toBe('One');
  });
  it('writes weights in the language of the book', () => {
    const set = {
      type: 'working',
      load: { mode: 'assisted', value: '25', unit: 'kg' },
    } as const;
    const m = { sets: [set] } as unknown as Parameters<typeof loadsOf>[0];
    expect(loadsOf(m, wordsFor('ar')).work).toEqual(['−25 كجم']);
    expect(loadsOf(m, wordsFor('en')).work).toEqual(['−25 kg']);
  });
  it('says "each arm" in the language of the book, and leaves other words alone', () => {
    expect(sideOf('each arm', wordsFor('ar'))).toBe('لكل دراع');
    expect(sideOf('per leg', wordsFor('ar'))).toBe('لكل رجل');
    expect(sideOf('Each side', wordsFor('ar'))).toBe('لكل ناحية');
    expect(sideOf('لكل ذراع', wordsFor('en'))).toBe('each arm');
    expect(sideOf('slow and heavy', wordsFor('ar'))).toBe('slow and heavy');
    expect(sideOf('each arm and leg', wordsFor('ar'))).toBe('each arm and leg');
  });
  it('says how many warm-up sets share one weight', () => {
    const set = (type: string, value: string) => ({
      type,
      load: { mode: 'external', value, unit: 'kg' },
    });
    const said = (...values: string[]) =>
      warmSaid(
        loadsOf(
          {
            sets: values.map((v) => set('warmup', v)),
          } as unknown as Parameters<typeof loadsOf>[0],
          wordsFor('en'),
        ),
        wordsFor('en'),
      );
    expect(said('20', '20', '20')).toBe('3 warm-up sets');
    expect(said('20')).toBe('warm-up');
    expect(said('20', '40')).toBe('warm-up');
  });
  it('never says "0 sets"', () => {
    const m = (n: number) =>
      ({
        workingSetsCount: n,
        sets: Array(n).fill(null),
      }) as unknown as Parameters<typeof setsSaid>[0];
    expect(setsSaid(m(0), wordsFor('en'))).toBeNull();
    expect(setsSaid(m(3), wordsFor('en'))).toBe('3 sets');
  });
  it('keeps numbers the way round they were written after an Arabic word', () => {
    expect(apart('تمبو 3-1-1-0.')).toBe('تمبو \u20663-1-1-0\u2069.');
    expect(apart('من 8–12 عدة، 2×15')).toBe(
      'من \u20668–12\u2069 عدة، \u20662×15\u2069',
    );
    expect(apart(apart('من 8-12'))).toBe('من \u20668-12\u2069');
    /* One number, English, and addresses are left alone. */
    for (const t of [
      'وقفة 3 ثواني',
      'Tempo 3-1-1-0',
      'فيديو https://example.test/a/12-3?t=1-2',
    ])
      expect(apart(t)).toBe(t);
  });
  it('says once that a meal is for training days', () => {
    const meal = (note: string, trainingOnly = true) =>
      ({ note, trainingOnly }) as unknown as Parameters<typeof mealNote>[0];
    for (const t of [
      'لأيام التمرين بس',
      'في أيام التمرين بس.',
      'Training days only',
    ])
      expect(mealNote(meal(t))).toBeNull();
    expect(mealNote(meal('Training days only, with water'))).toBe(
      'Training days only, with water',
    );
    expect(mealNote(meal('لأيام التمرين بس', false))).toBe('لأيام التمرين بس');
  });
  it('lowers a page without a transform, which would lose its links in the file', () => {
    expect(down(12)).toEqual({ '--down': '12px' });
    expect(down(0)).toBeUndefined();
  });
});

describe('Pulse on paper', () => {
  it.each(['#0F766E', '#F4E04D', '#111111', '#FF2D55', '#FFFFFF', '#0071E3'])(
    'stays readable in %s',
    (hex) => {
      const ink = bookInk(hex, 'pulse', true);
      expect(ink.paper).toBe('#FFFFFF');
      for (const k of ['ink', 'soft', 'beat'])
        expect(contrastRatio(ink[k] as Hex, '#FFFFFF')).toBeGreaterThanOrEqual(
          4.5,
        );
    },
  );
});
