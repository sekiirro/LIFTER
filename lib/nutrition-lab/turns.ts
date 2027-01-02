/**
 * Long work in short turns. The page stays alive between them: a key that was pressed is written before the next turn
 * starts. The work is a generator that gives way whenever it can stop.
 */
export type Work<T> = Generator<void, T, void>;

/** All at once, for work that is short or that nobody waits beside. */
export function atOnce<T>(work: Work<T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

const TURN = 7;

/**
 * Lets the browser answer the person and draw. The next turn has the lowest priority: with `scheduler.yield` this work would
 * come back before the page's own, and a key waited until all of it was done. Not a timer: those are held back to 4 ms, and
 * to a second in a hidden tab.
 */
function breathe(): Promise<void> {
  const { scheduler } = globalThis as {
    scheduler?: {
      postTask?: (
        task: () => void,
        options: { priority: 'background' },
      ) => Promise<void>;
    };
  };
  if (scheduler?.postTask)
    return scheduler.postTask(() => undefined, { priority: 'background' });
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/** null when it was no longer wanted. */
export async function inTurns<T>(
  work: Work<T>,
  wanted: () => boolean = () => true,
): Promise<T | null> {
  for (;;) {
    const end = performance.now() + TURN;
    do {
      const step = work.next();
      if (step.done) return step.value;
    } while (performance.now() < end);
    await breathe();
    if (!wanted()) return null;
  }
}
