/** Is there a way to LIFTER at all? Any answer counts. It asks for a small picture, so it can be asked as often as one likes. */
export async function reach(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    await fetch(`/lifter-logo.png?${Date.now()}`, {
      method: 'HEAD',
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    return true;
  } catch {
    return false;
  }
}
