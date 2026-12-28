/* Draws the light beside the page. Starting one can keep the graphics card busy for a tenth of a second, and here nothing
   that moves on the page waits for it. */
import { paintOn, type Painter } from './draw';
import type { Values } from './shader';

export type Order = {
  id: number;
  canvas?: OffscreenCanvas;
  v?: Values;
  w?: number;
  h?: number;
  /** Answer once this has been drawn. */ ask?: number;
  end?: boolean;
};
const page = self as unknown as {
  onmessage: (e: MessageEvent<Order>) => void;
  postMessage: (m: { ask: number; no?: boolean }) => void;
};
type One = { painter: Painter; last: Order | null; asks: number[] };
const all = new Map<number, One>();

/** It cannot be drawn here. */
const no = (ask: number) => page.postMessage({ ask, no: true });

function show(one: One) {
  const up = one.painter.up();
  if (up === null) return void setTimeout(() => show(one), 8);
  if (!one.last) return;
  if (!up) return void one.asks.splice(0).forEach(no);
  one.painter.draw(one.last.v!, one.last.w!, one.last.h!);
  one.last = null;
  for (const ask of one.asks.splice(0)) page.postMessage({ ask });
}

page.onmessage = ({ data }) => {
  if (data.canvas) {
    const painter = paintOn(data.canvas);
    if (painter) all.set(data.id, { painter, last: null, asks: [] });
  }
  const one = all.get(data.id);
  if (!one) return void (data.ask && no(data.ask));
  if (data.end) {
    one.painter.end();
    all.delete(data.id);
  } else if (data.v) {
    const waiting = one.last !== null;
    one.last = data;
    if (data.ask) one.asks.push(data.ask);
    if (!waiting) show(one);
  }
};
