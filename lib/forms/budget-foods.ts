/** Keep food choices and their original labels in the selected budget tier. */
export function budgetFoods<T>(
  choices: readonly string[],
  labels: readonly T[] | undefined,
  budget: string,
) {
  const prefix = `${budget}:`;
  return choices
    .map((choice, index) => ({ choice, label: labels?.[index] }))
    .filter((item) => item.choice.startsWith(prefix));
}
