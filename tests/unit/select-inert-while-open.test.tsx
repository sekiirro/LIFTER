// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { useInertWhileOpen } from '../../components/ui/Select';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({ open }: { open: boolean }) {
  useInertWhileOpen(open);
  return null;
}

describe('Select overlay a11y (axe aria-hidden-focus)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('makes aria-hidden outside subtrees inert while open and restores them on close', async () => {
    document.body.innerHTML =
      '<div id="shell" aria-hidden="true"><button>Behind</button></div><div id="live"><button>Front</button></div>';
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Probe, { open: false })));
    expect(document.getElementById('shell')!.hasAttribute('inert')).toBe(false);
    await act(async () => root.render(createElement(Probe, { open: true })));
    expect(document.getElementById('shell')!.hasAttribute('inert')).toBe(true);
    expect(document.getElementById('live')!.hasAttribute('inert')).toBe(false);
    await act(async () => root.render(createElement(Probe, { open: false })));
    expect(document.getElementById('shell')!.hasAttribute('inert')).toBe(false);
    await act(async () => root.unmount());
  });

  it('also makes a directly aria-hidden focusable element (e.g. .wo-skip) inert while open', async () => {
    document.body.innerHTML =
      '<a id="skip" class="wo-skip" href="#main" aria-hidden="true">Skip</a>';
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Probe, { open: true })));
    expect(document.getElementById('skip')!.hasAttribute('inert')).toBe(true);
    await act(async () => root.render(createElement(Probe, { open: false })));
    expect(document.getElementById('skip')!.hasAttribute('inert')).toBe(false);
    await act(async () => root.unmount());
  });
});
