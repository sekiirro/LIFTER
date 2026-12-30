/** Puts words on the clipboard. True only when the browser says they are there. */
export async function copyText(text: string, near?: HTMLElement | null) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* No clipboard here, or not allowed: the older way, inside the open window, because the page behind it can't be focused. */
  }
  const had = document.activeElement as HTMLElement | null;
  const box = document.createElement('textarea');
  let there = false;
  box.readOnly = true;
  box.value = text;
  box.ariaHidden = 'true';
  box.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px';
  const put = (e: ClipboardEvent) => {
    if (!e.clipboardData) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    e.clipboardData.setData('text/plain', text);
    there = true;
  };
  document.addEventListener('copy', put, true);
  try {
    (near ?? document.body).append(box);
    box.select();
    return document.execCommand('copy') && there;
  } catch {
    return false;
  } finally {
    document.removeEventListener('copy', put, true);
    box.value = '';
    box.remove();
    had?.focus({ preventScroll: true });
  }
}
