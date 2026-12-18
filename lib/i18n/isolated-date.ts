/**
 * Wrap an Intl date formatter so Arabic output is one RTL-isolated run
 * (day month year reads correctly even inside an LTR chart or a Latin-neighbour row).
 * English output is returned unchanged.
 */
export function isolatedDateFormat(
  fmt: Intl.DateTimeFormat,
  locale: string,
): { format: (value: Date) => string } {
  return {
    format: (value) =>
      locale === 'ar' ? `⁧${fmt.format(value)}⁩` : fmt.format(value),
  };
}
