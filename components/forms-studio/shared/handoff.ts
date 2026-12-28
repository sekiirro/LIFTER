/** Words typed on the list, waiting for the form they started. */
let words: { form: string; text: string } | null = null;
export const hand = (form: string, text: string) => {
  words = { form, text };
};
export const take = (form: string) => {
  const w = words?.form === form ? words.text : null;
  if (w !== null) words = null;
  return w;
};
