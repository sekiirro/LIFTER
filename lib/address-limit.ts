/**
 * Safari lets a page change its address 100 times in 10 seconds and then throws, inside Next.js, which takes the page
 * down. An address that is a moment behind is no reason for that: the next change brings it up to date.
 */
export function forgiveAddress(history: Pick<History, 'replaceState'>) {
  const replace = history.replaceState.bind(history);
  history.replaceState = (...change) => {
    try {
      replace(...change);
    } catch (error) {
      // Another site's address is a SecurityError too, and a mistake of ours that has to be seen.
      const own =
        change[2] == null ||
        new URL(change[2], window.location.href).origin ===
          window.location.origin;
      if (
        !own ||
        !(error instanceof DOMException) ||
        error.name !== 'SecurityError'
      )
        throw error;
    }
  };
}
