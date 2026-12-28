import './nx.css';
import './css/kit.css';
import './css/frame.css';

/** The lab before its data: the same three columns in the same places, so nothing moves when it arrives. */
export function LabSkeleton({ label }: { label: string }) {
  const bars = (n: number, high?: number) =>
    Array.from({ length: n }, (_, i) => (
      <i key={i} style={high ? { blockSize: high } : undefined} />
    ));
  return (
    <div
      className="nx nx-skel"
      role="status"
      aria-label={label}
      data-testid="nutrition-lab-skeleton"
    >
      <div data-of="plan">
        <header>{bars(1, 54)}</header>
        <section>{bars(1, 44)}</section>
        <section>{bars(1, 58)}</section>
        <section>{bars(6, 30)}</section>
      </div>
      <div data-of="meals">
        <header>{bars(1, 44)}</header>
        <section>
          <b />
          <span>{bars(3, 44)}</span>
        </section>
        <section>{bars(3, 40)}</section>
      </div>
      <div data-of="editor">
        <header>{bars(1, 38)}</header>
        <section>{bars(4, 34)}</section>
        <section>{bars(3, 34)}</section>
        <section>{bars(3, 34)}</section>
      </div>
    </div>
  );
}
