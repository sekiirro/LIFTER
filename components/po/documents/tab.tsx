'use client';

/** How the section looks before it is opened: the two books clients get now, small. A draft is only met inside. */
import { DEFAULT_BRAND } from '../../../lib/design/color';
import type { Locale } from '../../../lib/design/preferences';
import { getTemplate } from '../../../lib/documents/registry';
import type { DocumentSlotConfig } from '../../../lib/documents/types';
import { css } from '../studio/parts';
import { KINDS, type Books } from './store';
import { booksCopy } from './words';

export function booksSay({ phase, live }: Books, locale: Locale): string {
  if (phase !== 'ready') return '\u00a0';
  const { design } = booksCopy(locale);
  const [n, w] = [
    design(live.nutrition.templateId),
    design(live.workout.templateId),
  ];
  /* Each name on its own, so they stand in the order of the language around them. */
  return n === w
    ? n
    : `\u2068${n}\u2069${locale === 'ar' ? '، ' : ', '}\u2068${w}\u2069`;
}
const inkOf = (s: DocumentSlotConfig, workspace: string | null) =>
  s.colorMode === 'custom'
    ? s.accentColor!
    : s.colorMode === 'template'
      ? getTemplate(s.templateId).defaultAccent
      : (workspace ?? DEFAULT_BRAND);
/** The books' own letters, asked for while the hand is still on its way to the tab. */
const FACES = [
  '400 1em BxBeiruti',
  '700 1em BxBeiruti',
  '800 1em BxBeiruti',
  '400 1em BxReadex',
  '500 1em BxReadex',
  '600 1em BxReadex',
  '400 1em BxNews',
  '500 1em BxNews',
  '400 1em BxNewsDisplay',
  'italic 400 1em BxNews',
  '400 1em BxAmiri',
];
let warm = false;
export function warmBooks() {
  if (warm) return;
  warm = true;
  /* A face that does not come now is asked for again by the page that needs it. */
  FACES.forEach((f) => void document.fonts.load(f, 'aأ').catch(() => {}));
}
export const MiniBooks = ({
  books,
  colour,
}: {
  books: Books;
  colour: string | null;
}) => (
  <span className="dc-mini">
    {KINDS.map((k) => (
      <i
        key={k}
        data-design={books.live[k].templateId}
        style={css({ '--c': inkOf(books.live[k], colour) })}
      />
    ))}
  </span>
);
