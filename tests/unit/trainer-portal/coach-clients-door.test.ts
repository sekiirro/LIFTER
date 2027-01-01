import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/* W01's first condition (2026-12-31): a coach's pages never load the owners' port, their actions or their reader. */
const ROOT = resolve(__dirname, '../../..');
const PAGES = [
  'components/tp/clients/CoachListPage.tsx',
  'components/tp/client-file/CoachFilePage.tsx',
  'components/tp/board/CoachBoard.tsx',
];
const OWNERS = [
  'components/po/clients/file-port.ts',
  'components/po/clients/LiveClient.tsx',
  'components/po/clients/GymClient.tsx',
  'components/po/clients/GymDirectory.tsx',
  'components/po/clients/FilePage.tsx',
  'components/po/clients/ListPage.tsx',
  'app/(app)/client-file-actions.ts',
  /* The gym owner's three team pages. */
  'components/wo/coaches/Live.tsx',
  'app/(app)/workforce/check-ins/actions.ts',
  'app/(app)/workforce/check-ins/detail-actions.ts',
];
/* The list's own port is the default of its context until the clean-up (W01, second yes, 4). Through it, and only through it: */
const THROUGH_DEFAULT = [
  'app/(app)/po-clients.ts',
  'app/(app)/clients/actions.ts',
];
const DEFAULT_PORT = 'components/clients-table/port.ts';

const file = (from: string, to: string) => {
  const base = to.startsWith('.')
    ? resolve(dirname(join(ROOT, from)), to)
    : to.startsWith('@/')
      ? join(ROOT, to.slice(2))
      : null;
  if (!base) return null;
  const hit = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].find(
    (end) => existsSync(base + end) && /\.tsx?$/.test(base + end),
  );
  return hit === undefined
    ? null
    : relative(ROOT, base + hit).replaceAll('\\', '/');
};
/** What a file loads when it runs: imports of types alone do not count. */
function loads(path: string): string[] {
  const source = ts.createSourceFile(
      path,
      readFileSync(join(ROOT, path), 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    ),
    out: string[] = [];
  const see = (node: ts.Node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const names = ts.isImportDeclaration(node)
          ? node.importClause
          : undefined,
        listed =
          names?.namedBindings && ts.isNamedImports(names.namedBindings)
            ? names.namedBindings.elements
            : null;
      const typesOnly = ts.isImportDeclaration(node)
        ? !!names?.isTypeOnly ||
          (!!listed?.length &&
            !names?.name &&
            listed.every((x) => x.isTypeOnly))
        : node.isTypeOnly;
      if (!typesOnly) out.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    )
      out.push(node.arguments[0].text);
    ts.forEachChild(node, see);
  };
  see(source);
  return out.flatMap((to) => file(path, to) ?? []);
}
function reach(start: string, not: string[] = []) {
  const seen = new Set<string>(),
    next = [start];
  while (next.length) {
    const at = next.pop()!;
    if (seen.has(at) || not.includes(at)) continue;
    seen.add(at);
    next.push(...loads(at));
  }
  return seen;
}

describe('a coach’s shared pages', () => {
  it.each(PAGES)('%s loads nothing of the owners’ own', (page) => {
    const all = reach(page);
    expect(all.size).toBeGreaterThan(12);
    expect(OWNERS.filter((x) => all.has(x))).toEqual([]);
  });

  it.each(PAGES)(
    '%s meets the owners’ actions only in the list’s default port',
    (page) => {
      const all = reach(page, [DEFAULT_PORT]);
      expect(THROUGH_DEFAULT.filter((x) => all.has(x))).toEqual([]);
    },
  );

  it('would notice: the owners’ page does load them', () => {
    const all = reach('components/po/clients/FilePage.tsx');
    expect(all.has('components/po/clients/file-port.ts')).toBe(true);
    expect(all.has('app/(app)/client-file-actions.ts')).toBe(true);
    expect(
      reach('components/wo/coaches/Live.tsx').has(
        'app/(app)/workforce/check-ins/actions.ts',
      ),
    ).toBe(true);
  });
});
