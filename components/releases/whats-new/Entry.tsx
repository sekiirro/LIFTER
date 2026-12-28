'use client';

import { Megaphone } from 'lucide-react';
import { useLocaleMessages } from '../../../lib/i18n/LocaleProvider';
import { openNews, useNews, useSoon } from './bus';
import { newsCopy } from './copy';
import './entry.css';

/** The line in a menu. Draws nothing where this person has no What's New. */
export function NewsEntry({
  className,
  size = 18,
  onOpen,
  icon = true,
  from,
}: {
  className?: string;
  size?: number;
  onOpen?: () => void;
  icon?: boolean;
  from?: () => HTMLElement | null;
}) {
  const { on, count } = useNews();
  const { locale } = useLocaleMessages();
  const c = newsCopy(locale === 'ar' ? 'ar' : 'en');
  useSoon(on);
  if (!on) return null;
  return (
    <button
      type="button"
      className={className}
      data-tour="whats-new"
      onClick={() => {
        onOpen?.();
        const back = from?.() ?? null;
        // The menu closes first, so its own focus handling is over before the panel asks for it.
        window.setTimeout(() => openNews(back), 0);
      }}
    >
      {icon ? <Megaphone size={size} aria-hidden /> : null}
      <span className="wn-entry">{c.open}</span>
      {count ? (
        <span className="wn-count">
          <span aria-hidden>{count}</span>
          <span className="sr-only">
            {c.count.replace('{n}', String(count))}
          </span>
        </span>
      ) : null}
    </button>
  );
}

/** The number on the button that opens the menu. */
export function NewsCount({ className = '' }: { className?: string }) {
  const { count } = useNews();
  const { locale } = useLocaleMessages();
  if (!count) return <span data-news-home className="wn-home" aria-hidden />;
  return (
    <span data-news-home className={`wn-count ${className}`}>
      <span aria-hidden>{count}</span>
      <span className="sr-only">
        {newsCopy(locale === 'ar' ? 'ar' : 'en').open}:{' '}
        {newsCopy(locale === 'ar' ? 'ar' : 'en').count.replace(
          '{n}',
          String(count),
        )}
      </span>
    </span>
  );
}
