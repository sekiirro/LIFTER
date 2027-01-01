import { isValidTelegramUsername } from '../forms/signup-policy';

/**
 * The one address behind every "Telegram" on a coach's page, the same plain link the check-in review uses. Opening it is
 * always the coach's own press: no text filled in, nothing sent, nothing recorded, no task touched. Null: no usable name.
 */
export function telegramHref(raw: string | null | undefined): string | null {
  const name = raw?.trim().replace(/^@/, '');
  return isValidTelegramUsername(name)
    ? `https://t.me/${encodeURIComponent(name)}`
    : null;
}
