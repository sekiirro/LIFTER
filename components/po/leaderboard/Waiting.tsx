import type { Copy } from './copy';
import { Mark } from './Mark';

/** The page's own shape while it opens. */
export const Loading = ({ label, all }: { label: string; all?: boolean }) => (
  <main className={`lb lb-loading${all ? ' lb-all' : ''}`} aria-busy="true">
    <p className="sr-only" role="status">
      {label}
    </p>
    <header className="lb-top" aria-hidden>
      <Mark />
      <div>
        <i style={{ inlineSize: 190, blockSize: 30 }} />
        <i style={{ inlineSize: 150, blockSize: 16 }} />
      </div>
    </header>
    <div className="lb-bar" aria-hidden>
      <i style={{ inlineSize: 'min(100%, 760px)', blockSize: 64 }} />
    </div>
    <div className="lb-room" data-room={all ? undefined : 'wide'} aria-hidden>
      <div className="lb-field">
        {Array.from({ length: 11 }, (_, i) => (
          <div key={i}>
            <i style={{ inlineSize: `${15 - ((i * 7) % 5)}%` }} />
            <i style={{ inlineSize: `${24 - ((i * 5) % 9)}%` }} />
          </div>
        ))}
      </div>
      {all ? null : (
        <div className="lb-about">
          <i style={{ inlineSize: '74%', blockSize: 24 }} />
          <i style={{ inlineSize: '92%' }} />
          <i style={{ inlineSize: '58%' }} />
          <i
            style={{ inlineSize: '100%', blockSize: 44, marginBlockStart: 28 }}
          />
        </div>
      )}
    </div>
  </main>
);

export function Failed({ c, onAgain }: { c: Copy; onAgain: () => void }) {
  return (
    <main className="lb">
      <section className="lb-empty lb-failed" role="alert">
        <Mark />
        <h1>{c.loadT}</h1>
        <p>{c.loadB}</p>
        <button type="button" className="lb-btn lb-go" onClick={onAgain}>
          {c.retry}
        </button>
      </section>
    </main>
  );
}
