import { describe, expect, it } from 'vitest';
import {
  findWords,
  hasWords,
  searchWords,
} from '../../lib/nutrition-lab/find-in';

const marked = (text: string, query: string) =>
  findWords(text, searchWords(query)).map(([a, b]) => text.slice(a, b));

describe('finding words in the answers', () => {
  it('finds a word whatever its Arabic spelling', () => {
    expect(marked('أكل البيت', 'اكل')).toEqual(['أكل']);
    expect(marked('وجبة خفيفة', 'وجبه')).toEqual(['وجبة']);
    expect(marked('مستشفى', 'مستشفي')).toEqual(['مستشفى']);
    expect(marked('مُدَرِّس رياضة', 'مدرس')).toEqual(['مُدَرِّس']);
  });
  it('reads the article as part of the word, not of the search', () => {
    expect(marked('وزن الجسم', 'الوزن')).toEqual(['وزن']);
    expect(marked('الوزن', 'وزن')).toEqual(['وزن']);
  });
  it('finds English in any case, and digits in either script', () => {
    expect(marked('Whey protein', 'WHEY')).toEqual(['Whey']);
    expect(marked('88.5 kg', '٨٨')).toEqual(['88']);
  });
  it('asks for every word, in any of the texts', () => {
    expect(hasWords(['Weight', '88.5 kg'], searchWords('weight kg'))).toBe(
      true,
    );
    expect(hasWords(['Weight', '88.5 kg'], searchWords('weight cm'))).toBe(
      false,
    );
  });
  it('marks every place once, in order', () => {
    expect(marked('رز، فراخ، رز بلبن', 'رز فراخ')).toEqual([
      'رز',
      'فراخ',
      'رز',
    ]);
    expect(marked('banana', 'an ana')).toEqual(['anana']);
  });
  it('says nothing for nothing', () => {
    expect(searchWords('  ، ')).toEqual([]);
    expect(findWords('رز', [])).toEqual([]);
    expect(hasWords(['رز'], [])).toBe(true);
  });
  it('is not confused by letters of two units or by hidden direction marks', () => {
    expect(marked('🍌 موز', 'موز')).toEqual(['موز']);
    expect(marked('\u2068موز\u2069 كبير', 'موز')).toEqual(['موز']);
  });
});
