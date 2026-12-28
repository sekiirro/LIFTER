/** The house of the menu, with the month's line inside it. It is drawn once, when the page opens. */
export function Mark() {
  return (
    <span className="hm-mark" aria-hidden>
      <svg viewBox="4 4 40 40">
        <path
          d="M12.500 23.500 24 13.500l11.500 10M16 21v13h16V21"
          pathLength={1}
        />
        <path d="M20 29.500l3.200-3.200 2.300 1.700 3.200-4" pathLength={1} />
      </svg>
    </span>
  );
}
