/** The name a person is called by. عبد and Abd belong with what follows. Isolated, so it keeps its place in a sentence of the other direction. */
export const firstName = (c: { name: string } | string) => {
  const w = (typeof c === 'string' ? c : c.name).trim().split(/\s+/);
  return `\u2068${/^(عبد|أبو|ابو|abd|abdel|abu|el)$/i.test(w[0]!) && w[1] ? `${w[0]} ${w[1]}` : w[0]}\u2069`;
};
