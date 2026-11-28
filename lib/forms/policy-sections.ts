/**
 * Extracts the approved policy sections for the Terms Card from the S14
 * terms-draft report. A section runs from its `### ` heading up to the next
 * section heading (or the end of the language block).
 */
export function policySections(report: string, locale: 'ar' | 'en') {
  const heading =
    locale === 'ar' ? '## Approved Egyptian Arabic' : '## Approved English';
  const start = report.indexOf(heading);
  const rest = report.slice(start + heading.length);
  const end = rest.search(/^## /m);
  const body = (end === -1 ? rest : rest.slice(0, end)).trim();
  return [
    ...body.matchAll(/^### (.+)\r?\n\r?\n([\s\S]*?)(?=\r?\n### |(?![\s\S]))/gm),
  ].map(([, title, text]) => ({ title: title!.trim(), body: text!.trim() }));
}
