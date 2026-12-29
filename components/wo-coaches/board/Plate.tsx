/**
 * What stands on a block when nobody chose a drawing: a weight plate of this gym. It says the place, or the gym's letters,
 * and never anything about the person. Without a name it is an empty ring.
 */
export function Plate({
  label,
  blank,
}: {
  label?: string | number | null;
  blank?: boolean;
}) {
  return (
    <span className="pl" data-blank={blank || undefined} aria-hidden>
      <svg viewBox="0 0 200 200">
        <circle cx="100" cy="100" r="98" className="pl-rim" />
        <circle cx="100" cy="100" r="88" className="pl-face" />
        {blank ? null : (
          <>
            {[-90, 30, 150].map((a) => (
              <path
                key={a}
                d="M68 29a78 78 0 0 1 64 0"
                className="pl-slot"
                transform={`rotate(${a + 90} 100 100)`}
              />
            ))}
            <circle cx="100" cy="100" r="54" className="pl-hub" />
            <text
              x="100"
              y="100"
              dominantBaseline="central"
              textAnchor="middle"
              data-long={String(label ?? '').length > 1 || undefined}
            >
              {label}
            </text>
          </>
        )}
      </svg>
    </span>
  );
}
