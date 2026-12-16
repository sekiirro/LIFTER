'use client';

import {
  TypingText,
  TypingTextCursor,
} from '@animate-ui/react/primitives/texts/typing';
import type { Locale } from '../../../../lib/design/preferences';

/** TypingText runs once for this mounted dashboard view and does not loop. */
export function Greeting({ text, locale }: { text: string; locale: Locale }) {
  return (
    <TypingText
      key={text}
      className="inline"
      text={text}
      delay={0}
      holdDelay={1000}
      loop={false}
      lang={locale === 'ar' ? 'ar' : 'en'}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-greeting-typing="once"
    >
      <TypingTextCursor className="ms-1 inline-block h-8! w-1! rounded-full bg-current align-baseline" />
    </TypingText>
  );
}
