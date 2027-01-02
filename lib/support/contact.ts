import 'server-only';

/** How a gym owner or coach reaches LIFTER. null: nothing is set, and nothing about it is shown anywhere. */
export type SupportContact = { whatsapp: string };

/** An international number as a person writes it. Anything else counts as not set. */
export function supportNumber(raw: string | undefined | null): string | null {
  const digits = (raw ?? '')
    .trim()
    .replace(/^\+/, '')
    .replace(/[\s().-]/g, '');
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/**
 * The one place that knows where the number is kept. Today it is a setting of the server; when the platform owner's
 * settings hold it, only this function changes.
 */
export async function loadSupportContact(): Promise<SupportContact | null> {
  const whatsapp = supportNumber(process.env.LIFTER_SUPPORT_WHATSAPP);
  return whatsapp ? { whatsapp } : null;
}
