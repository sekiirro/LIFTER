'use client';

import { House } from 'lucide-react';
import { PageHeader } from '../ds/PageHeader';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import {
  TypingText,
  TypingTextCursor,
} from '@animate-ui/react/primitives/texts/typing';
import './home.css';

export function HomeHeader({
  firstName,
  today,
  locale,
  t,
}: {
  firstName?: string;
  today: string;
  locale: Locale;
  t: Messages;
}) {
  const dateLabel = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Africa/Cairo',
    },
  ).format(new Date(`${today}T12:00:00+02:00`));
  const greeting = firstName
    ? t['wo.ops.greeting'].replace('{name}', firstName)
    : t['wo.home'];
  return (
    <PageHeader
      icon={<House />}
      titleTestId="home-heading"
      titleLabel={greeting}
      title={
        <TypingText
          text={greeting}
          duration={34}
          delay={0}
          loop={false}
          inView
          inViewOnce
          className="inline-block min-h-[1.15em]"
        >
          <TypingTextCursor className="ms-1 inline-block h-5 w-px rounded-full bg-tint align-middle" />
        </TypingText>
      }
      subtitle={<time dateTime={today}>{dateLabel}</time>}
    />
  );
}
