const ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'drive.google.com',
]);

export function isAllowedCatalogVideoUrl(value: string): boolean {
  try {
    const normalized = value.trim();
    const url = new URL(normalized);
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      ALLOWED_HOSTS.has(url.hostname.toLowerCase()) &&
      !/^https:\/\/[^/?#]+[?#]/i.test(normalized)
    );
  } catch {
    return false;
  }
}
