'use client';

import { House } from 'lucide-react';
import { PageHeader } from '../ds/PageHeader';
import { TypingText, TypingTextCursor } from '../auth/TypingTextHeadline';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import './home.css';

const SETTLED_CURSOR_VARIANTS = {
  blinking: {
    opacity: [1, 1, 0],
    transition: {
      duration: 0.75,
      times: [0, 0.45, 1],
      ease: 'easeOut' as const,
    },
  },
};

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
        <bdi aria-hidden="true" className="inline-block min-h-[1lh]">
          <TypingText key={greeting} text={greeting} duration={42} loop={false}>
            <TypingTextCursor variants={SETTLED_CURSOR_VARIANTS} />
          </TypingText>
        </bdi>
      }
      subtitle={<time dateTime={today}>{dateLabel}</time>}
    />
  );
}
