import type {
  ClientNotice,
  ClientNoticeKind,
} from '../client-access/notices-projection';
import {
  isCurrentNotice,
  NOTICE_BODY_MESSAGE,
  NOTICE_MESSAGE,
} from '../client-access/notices-projection';
import type { Locale } from '../design/preferences';
import type { Messages } from '../i18n';
import { localizeUiDigits } from '../i18n/format-digits';
import { cairoDateAt } from '../time/cairo-calendar';
import { NOTICE_HREF } from './today';

/** P7-7 — one inbox row, with approved copy resolved on the server. */
export type NotificationItem = {
  id: string;
  kind: ClientNoticeKind;
  title: string;
  body: string | null;
  createdAt: string;
  read: boolean;
  href: string;
  today: boolean;
};

function calendarDate(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      dateStyle: 'medium',
      timeZone: 'UTC',
    },
  ).format(new Date(`${value}T00:00:00Z`));
}

/** Undismissed, non-superseded notices with approved copy, newest first; "today" in Cairo. */
export function notificationItems(
  notices: readonly ClientNotice[],
  m: Messages,
  locale: Locale,
  now: Date,
): NotificationItem[] {
  const today = cairoDateAt(now);
  return notices
    .filter(
      (n) =>
        n.dismissedAt === null && isCurrentNotice(n) && NOTICE_MESSAGE[n.kind],
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((n) => {
      const bodyKey = NOTICE_BODY_MESSAGE[n.kind];
      const body =
        bodyKey && n.expiryDate
          ? localizeUiDigits(
              m[bodyKey].replace(
                '{expiryDate}',
                calendarDate(n.expiryDate, locale),
              ),
              locale,
            )
          : null;
      return {
        id: n.noticeId,
        kind: n.kind,
        title: m[NOTICE_MESSAGE[n.kind]!],
        body,
        createdAt: n.createdAt,
        read: n.readAt !== null,
        href: NOTICE_HREF[n.kind],
        today: cairoDateAt(new Date(n.createdAt)) === today,
      };
    });
}
