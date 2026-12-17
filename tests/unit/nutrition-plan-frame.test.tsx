import { act, createElement } from 'react';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NutritionPlanFrame } from '../../components/client-portal/NutritionPlanFrame';

let dom: JSDOM;
let root: { render: (node: React.ReactNode) => void; unmount: () => void };
let container: HTMLElement;
let globals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  dom = new JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    { url: 'http://localhost/' },
  );
  const currentGlobals: Record<string, unknown> = {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    HTMLIFrameElement: dom.window.HTMLIFrameElement,
    Event: dom.window.Event,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  globals = new Map(
    Object.keys(currentGlobals).map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  for (const [key, value] of Object.entries(currentGlobals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  container = dom.window.document.getElementById('root') as HTMLElement;
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [key, descriptor] of globals ?? []) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

async function render(
  props: Parameters<typeof NutritionPlanFrame>[0],
): Promise<void> {
  await act(async () => root.render(createElement(NutritionPlanFrame, props)));
}

function frame(): HTMLIFrameElement {
  const element = container.querySelector('iframe');
  if (!element) throw new Error('iframe not found');
  return element;
}

function mockContentDocument(
  documentElementHeight: number,
  bodyHeight: number,
) {
  Object.defineProperty(frame(), 'contentDocument', {
    configurable: true,
    value: {
      documentElement: { scrollHeight: documentElementHeight },
      body: { scrollHeight: bodyHeight },
    },
  });
}

async function fireLoad() {
  await act(async () => {
    frame().dispatchEvent(new dom.window.Event('load'));
  });
}

describe('NutritionPlanFrame (F22 P3)', () => {
  it('keeps scripts blocked: sandbox is allow-same-origin only', async () => {
    await render({ title: 'Nutrition', srcDoc: '<p>plan</p>' });
    expect(frame().getAttribute('sandbox')).toBe('allow-same-origin');
    expect(frame().getAttribute('srcdoc')).toBe('<p>plan</p>');
    expect(frame().getAttribute('title')).toBe('Nutrition');
  });

  it('sizes the frame to its content height on load', async () => {
    await render({ title: 'Nutrition', srcDoc: '<p>plan</p>' });
    expect(frame().style.height).toBe('');
    mockContentDocument(1234, 900);
    await fireLoad();
    expect(frame().style.height).toBe('1234px');
  });

  it('uses the body height when it is taller than the document element', async () => {
    await render({ title: 'Nutrition', srcDoc: '<p>plan</p>' });
    mockContentDocument(800, 1500);
    await fireLoad();
    expect(frame().style.height).toBe('1500px');
  });

  it('leaves the height unset when the content cannot be read', async () => {
    await render({ title: 'Nutrition', srcDoc: '<p>plan</p>' });
    await fireLoad();
    expect(frame().style.height).toBe('');
  });
});
