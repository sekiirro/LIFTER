export function fillTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(
    /\{(\w+)\}/gu,
    (match, key: string) => values[key] ?? match,
  );
}
