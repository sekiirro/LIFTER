/** Small two-tone drawings: a pale shape says what it is about, a full one says what happened. All in the colour of the text. */
const A = 'ptr-gl-a',
  B = 'ptr-gl-b';
const clock = (
  <>
    <circle className="ptr-gl-cut" cx="17" cy="17" r="7" />
    <circle className={B} cx="17" cy="17" r="5.4" />
    <path className="ptr-gl-line" d="M17 14.300V17l1.900 1.200" />
  </>
);
const DRAW = {
  /* a new client in a frame of their own */
  start: (
    <>
      <rect className={A} x="3" y="8" width="18" height="14" rx="4.200" />
      <path
        className={B}
        d="M12 2.500a4.200 4.200 0 0 1 4.200 4.200c0 1.900-.8 3.400-2 4.300 2.900.8 4.500 3 4.500 6.500V22H5.300v-4.500c0-3.500 1.600-5.700 4.500-6.500-1.200-.9-2-2.400-2-4.300A4.200 4.200 0 0 1 12 2.500z"
      />
    </>
  ),
  results: (
    <>
      <path
        className={A}
        d="M6.500 3h11A4.500 4.500 0 0 1 22 7.500v6a4.500 4.500 0 0 1-4.500 4.500H12l-4.600 3.500c-.5.4-1.200 0-1.200-.6V18A4.500 4.500 0 0 1 2 13.500v-6A4.500 4.500 0 0 1 6.500 3z"
      />
      <path
        className="ptr-gl-pen"
        d="M8 10.800c1 1.900 2.300 2.800 4 2.800s3-.9 4-2.800"
      />
      <circle className={B} cx="9" cy="7.700" r="1.300" />
      <circle className={B} cx="15" cy="7.700" r="1.300" />
    </>
  ),
  plan: (
    <>
      <rect className={A} x="3" y="2" width="15" height="19" rx="3.600" />
      <path className="ptr-gl-pen" d="M7 7h7M7 11h4" />
      {clock}
    </>
  ),
  checkin: (
    <>
      <path
        className={A}
        d="M6 3h11a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-6l-4 3.200c-.5.4-1.200 0-1.200-.6V17A4 4 0 0 1 2 13V7a4 4 0 0 1 4-4z"
      />
      <path className="ptr-gl-pen" d="M7 8h9" />
      {clock}
    </>
  ),
  hand: (
    <>
      <path
        className={A}
        d="M3 17.500A2.500 2.500 0 0 1 5.500 15H18a2.500 2.500 0 0 1 0 5H5.500A2.500 2.500 0 0 1 3 17.500z"
      />
      <path
        className={B}
        d="M16.200 2.900a2.500 2.500 0 0 1 3.500 0l.5.5a2.500 2.500 0 0 1 0 3.500l-8.400 8.400c-.3.3-.6.500-1 .6l-3.400.8a.8.8 0 0 1-1-1l.8-3.400c.1-.4.3-.7.6-1z"
      />
    </>
  ),
  refund: (
    <>
      <circle className={A} cx="13" cy="12" r="9" />
      <path
        className="ptr-gl-pen"
        d="M16.500 15.500v-1a3.500 3.500 0 0 0-3.500-3.500H4.500M8 7.300 4.300 11 8 14.700"
      />
    </>
  ),
  back: (
    <>
      <rect className={A} x="7" y="7" width="14" height="14" rx="4" />
      <path
        className="ptr-gl-pen"
        d="M15.500 16.500v-3a4 4 0 0 0-4-4H4M7.300 6 3.800 9.500 7.300 13"
      />
    </>
  ),
  mail: (
    <>
      <rect className={A} x="2" y="4" width="20" height="16" rx="4.200" />
      <path
        className="ptr-gl-pen"
        d="m5.500 8.500 5 4a2.400 2.400 0 0 0 3 0l5-4"
      />
    </>
  ),
  wallet: (
    <>
      <path
        className={A}
        d="M2 8.500A4.500 4.500 0 0 1 6.500 4h9A3.500 3.500 0 0 1 19 7.500 3.500 3.500 0 0 1 22 11v5a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z"
      />
      <path className="ptr-gl-pen" d="M6 8.300h9" />
      <rect className={B} x="14" y="11.200" width="8" height="5" rx="2.500" />
    </>
  ),
  calendar: (
    <>
      <rect className={A} x="3" y="4" width="18" height="17" rx="4.200" />
      <path className="ptr-gl-pen" d="M8 2.500V6M16 2.500V6" />
      <rect
        className={B}
        x="11.800"
        y="12.300"
        width="5.700"
        height="5.200"
        rx="1.600"
      />
    </>
  ),
  /* somebody walking out of the frame */
  door: (
    <>
      <rect className={A} x="3" y="3" width="12" height="18" rx="3.800" />
      <path
        className="ptr-gl-pen ptr-gl-go"
        d="M10 12h11M17.500 8.200 21.300 12l-3.800 3.800"
      />
    </>
  ),
  lock: (
    <>
      <rect className={B} x="4" y="10.500" width="16" height="11" rx="3.600" />
      <path className="ptr-gl-pen" d="M8 10.500V8a4 4 0 0 1 8 0v2.500" />
    </>
  ),
  owner: (
    <>
      <circle className={A} cx="9" cy="12" r="7" />
      <path
        className="ptr-gl-pen"
        d="M13.500 12H22M18.500 12v3.700M22 12v2.700"
      />
      <circle className={B} cx="9" cy="12" r="3" />
    </>
  ),
  coach: (
    <>
      <rect className={A} x="4" y="3" width="16" height="19" rx="4" />
      <rect
        className={B}
        x="8.200"
        y="1.500"
        width="7.600"
        height="4.600"
        rx="2.100"
      />
      <path className="ptr-gl-pen" d="m8.500 14 2.500 2.500 4.700-5" />
    </>
  ),
  sales: (
    <>
      <path
        className={A}
        d="M9.500 3a4 4 0 0 1 4 4c0 1.900-.8 3.400-2 4.200 3 .7 5 3.100 5 6.600V21H2.500v-3.200c0-3.500 2-5.900 5-6.600-1.200-.8-2-2.300-2-4.200a4 4 0 0 1 4-4z"
      />
      <path className="ptr-gl-pen" d="M19 6.500v7M15.500 10h7" />
    </>
  ),
};
export type GlyphName = keyof typeof DRAW;
export const Glyph = ({ is, size = 22 }: { is: GlyphName; size?: number }) => (
  <svg
    className="ptr-gl"
    data-is={is}
    viewBox="0 0 24 24"
    width={size}
    height={size}
    aria-hidden
    focusable="false"
  >
    {DRAW[is]}
  </svg>
);
