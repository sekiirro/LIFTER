#!/usr/bin/env node
/**
 * Generates the dev-only fidelity harness for the vendored PO-selected components (S91 W0-S1).
 * Reads components/vendor/<slug>/commit-a/upstream (byte-identical, never touched) and writes
 * app/dev/vendor/_gen/<slug>/ copies whose ONLY changes are documented harness adaptations:
 *   - import-specifier rewriting (`@/...` -> relative, `from "cn"` -> _shadcn/utils)
 *   - `// @ts-nocheck` header
 *   - Astryxdesign__astryx-tokenizer: missing `astryx-preview.css` (HTTP 403) -> `@astryxdesign/theme-neutral`
 *   - s87__select: Motion bezier string `"0.65, 0, 0.35, 1"` -> numeric tuple `[0.65, 0, 0.35, 1]` (F08)
 *   - ravikatiyar162__project-data-table: deduplicate duplicate fixture row IDs proj-01..04 (F03)
 *   - external CDN image/font URLs -> local `/dev-fixtures/avatar-placeholder.svg` / stripped `@import` (F19)
 *   - lifter__language-switcher: NO-UPSTREAM-DEMO (renders the component itself)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendor = path.join(root, 'components/vendor');
const gen = path.join(root, 'app/dev/vendor/_gen');
const shadcn = path.join(root, 'app/dev/vendor/_shadcn');
const shims = new Set(
  fs.readdirSync(shadcn).map((f) => f.replace(/\.(tsx|ts)$/, '')),
);
const noExt = (p) => p.replace(/\.(tsx|ts|css)$/, '');
const walk = (d) =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)],
    );
const toPosix = (p) => p.split(path.sep).join('/');

const EXTERNAL_ASSET_RE =
  /https:\/\/(?:cdn\.21st\.dev|images\.unsplash\.com|avatars\.githubusercontent\.com|api\.dicebear\.com|randomuser\.me|i\.pravatar\.cc|source\.unsplash\.com|pbs\.twimg\.com|images\.pexels\.com)\/[^'"`\s)]+/g;
const FONTSHARE_IMPORT_RE = /@import\s+url\([^)]*fontshare\.com[^)]*\)\s*;?/gi;

fs.rmSync(gen, { recursive: true, force: true });
fs.mkdirSync(gen, { recursive: true });
const status = {};
const ready = [];

for (const slug of fs.readdirSync(vendor).sort()) {
  const up = path.join(vendor, slug, 'commit-a/upstream');
  if (!fs.existsSync(up)) continue;

  // Special case: lifter__language-switcher stays NO-UPSTREAM-DEMO and renders the component itself.
  if (slug === 'lifter__language-switcher') {
    const outDir = path.join(gen, slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'Harness.tsx'),
      `// @ts-nocheck
'use client';
import { useState } from 'react';
import { LanguageSwitcher } from '../../../../../components/ui/LanguageSwitcher';

export default function Harness() {
  const [locale, setLocale] = useState<'en' | 'ar'>('en');
  return (
    <div className="flex flex-col items-start gap-4 p-4">
      <LanguageSwitcher value={locale} label="Language" onChange={setLocale} />
    </div>
  );
}
`,
    );
    status[slug] = {
      state: 'NO-UPSTREAM-DEMO',
      demo: 'self (LanguageSwitcher)',
      reason:
        'NO-UPSTREAM-DEMO (LIFTER-built per COMPONENT-MANIFEST.md; renders component directly)',
    };
    ready.push(slug);
    continue;
  }

  const files = walk(up)
    .filter((f) => /\.(tsx|ts|css)$/.test(f))
    .map((f) => toPosix(path.relative(up, f)));
  const set = new Set(files);
  const part = slug.split('__')[1];
  const unresolved = new Set();
  const deltas = [];
  const outDir = path.join(gen, slug);

  for (const rel of files) {
    let src = fs.readFileSync(path.join(up, rel), 'utf8');
    const from = path.posix.dirname(rel);
    const relTo = (target) => {
      let r = path.posix.relative(from, target);
      if (!r.startsWith('.')) r = './' + r;
      return r;
    };
    const shimRel = (name) => {
      const shim = path.posix.relative(
        toPosix(path.join(outDir, from)),
        toPosix(path.join(shadcn, name)),
      );
      return shim.startsWith('.') ? shim : './' + shim;
    };

    const resolveAt = (spec) => {
      const p = spec.slice(2);
      const base = path.posix.basename(p);

      // Astryx tokenizer: unobtainable astryx-preview.css (HTTP 403) -> @astryxdesign/theme-neutral
      if (
        slug === 'Astryxdesign__astryx-tokenizer' &&
        spec.endsWith('astryx-preview.css')
      ) {
        deltas.push(
          'demo container CSS unavailable (astryx-preview.css HTTP 403); substituted @astryxdesign/theme-neutral',
        );
        return '@astryxdesign/theme-neutral';
      }

      const own =
        files.find((f) => noExt(f) === p) ??
        files.find((f) => noExt(f).endsWith('/' + p)) ??
        files.find((f) =>
          noExt(f).endsWith('/' + p.split('/').slice(-2).join('/')),
        );
      const idx = files.find((f) =>
        noExt(f).endsWith('/' + p.split('/').slice(-2).join('/') + '/index'),
      );
      const withExt = files.find(
        (f) => f === p || f.endsWith('/' + p.split('/').slice(-2).join('/')),
      );
      if (/\.css$/.test(p) && withExt) return relTo(withExt);
      if (own) return relTo(noExt(own));
      if (idx) return relTo(noExt(idx));
      if (
        (/^(components\/ui|registry\/default\/ui|components\/blocks)\/[^/]+$/.test(
          p,
        ) &&
          base === part &&
          set.has('component.tsx')) ||
        (slug === 'originui__input' &&
          base === 'input' &&
          set.has('component.tsx'))
      )
        return relTo('component');
      // Fallback: match by basename within own upstream files
      const byBase = files.find(
        (f) => !/\.css$/.test(f) && path.posix.basename(noExt(f)) === base,
      );
      if (byBase) return relTo(noExt(byBase));

      if (
        shims.has(base) &&
        /^(components\/ui|registry\/default\/ui|lib|hooks|components\/hooks)\//.test(
          p,
        )
      ) {
        return shimRel(base);
      }
      if (p === 'lib/cn' || p === 'lib/utils') {
        return shimRel('utils');
      }
      return null;
    };

    // Rewrite `from "cn"` (animate-ui registry helper) -> _shadcn/utils
    src = src.replace(
      /(from[ \t]+)(['"])cn\2/g,
      (_, pre, q) => `${pre}${q}${shimRel('utils')}${q}`,
    );

    // Rewrite `@/...` imports
    src = src.replace(
      /(from[ \t]+|import[ \t]*\([ \t]*|import[ \t]+)(['"])(@\/[^'"\n]+)\2/g,
      (m, pre, q, spec) => {
        const r = resolveAt(spec);
        if (!r) {
          unresolved.add(spec);
          return m;
        }
        return `${pre}${q}${r}${q}`;
      },
    );

    // The upstream command palette uses the removed lucide-react `Twitter` icon.
    // Keep the Twitter command visible in the harness with the available Share2 glyph.
    if (slug === 'rafa-porto__command-palette' && rel === 'component.tsx') {
      src = src.replace(
        /\bTwitter\s*,(?=\s*\n\s*Play\b)/,
        'Share2 as Twitter,',
      );
    }

    // F08: s87__select Motion bezier string -> numeric tuple
    if (slug === 's87__select' && src.includes('"0.65, 0, 0.35, 1"')) {
      src = src.replaceAll('"0.65, 0, 0.35, 1"', '[0.65, 0, 0.35, 1]');
      deltas.push(
        'F08: bezier string "0.65, 0, 0.35, 1" -> numeric tuple [0.65, 0, 0.35, 1] for installed Motion API',
      );
    }

    // F03: ravikatiyar162__project-data-table deduplicate duplicate fixture row IDs
    if (slug === 'ravikatiyar162__project-data-table' && rel === 'demo.tsx') {
      const seen = new Set();
      let dupIndex = 7;
      src = src.replace(/id:\s*"(proj-\d+)"/g, (m, id) => {
        if (!seen.has(id)) {
          seen.add(id);
          return m;
        }
        const next = `proj-${String(dupIndex++).padStart(2, '0')}`;
        deltas.push(`F03: deduplicated fixture row id ${id} -> ${next}`);
        return `id: "${next}"`;
      });
    }

    // Strip missing relative .css imports (e.g. motion-copy-button-utils/index.css absent from upstream payload)
    src = src.replace(
      /^[ \t]*import[ \t]+(['"])(\.[^'"\n]+\.css)\1[ \t]*;?/gm,
      (m, q, relCss) => {
        const resolved = path.posix.normalize(path.posix.join(from, relCss));
        if (set.has(resolved)) return m;
        deltas.push(`missing relative CSS ${relCss} omitted in dev harness`);
        return `/* missing relative CSS ${relCss} omitted in dev harness */`;
      },
    );

    // Sanitize malformed Tailwind v3 arbitrary selector typo in upstream cmdk files for Tailwind v4 CSS parser
    if (src.includes('[cmdk-')) {
      src = src.replace(/\[&([^\]\n]*\[cmdk-[^\]\n]*)\]/g, (m) =>
        m.replaceAll('*', '_'),
      );
    }

    // F19: strip external Fontshare @import and rewrite external CDN image URLs to local fixture
    if (FONTSHARE_IMPORT_RE.test(src)) {
      src = src.replace(
        FONTSHARE_IMPORT_RE,
        '/* F19: external Fontshare CSS import removed in dev harness */',
      );
      deltas.push('F19: stripped external Fontshare CSS @import');
    }
    if (EXTERNAL_ASSET_RE.test(src)) {
      src = src.replace(
        EXTERNAL_ASSET_RE,
        '/dev-fixtures/avatar-placeholder.svg',
      );
      deltas.push(
        'F19: replaced external CDN fixture image URLs with local /dev-fixtures/avatar-placeholder.svg',
      );
    }

    for (const m of src.matchAll(
      /(?:from[ \t]+|import[ \t]*\([ \t]*|import[ \t]+)['"]([^'"\n.@/][^'"\n]*|@[^/'"\n]+\/[^'"\n]+)['"]/g,
    )) {
      const pkg = m[1].startsWith('@')
        ? m[1].split('/').slice(0, 2).join('/')
        : m[1].split('/')[0];
      if (!fs.existsSync(path.join(root, 'node_modules', pkg)))
        unresolved.add(pkg + ' (npm package not installed)');
    }

    // If an upstream demo snippet declares `const Demo` / `function Demo` without an export statement, export it in `_gen` only
    if (
      rel === 'demo.tsx' &&
      !/\bexport\b/.test(src) &&
      /\b(?:const|function)\s+Demo\b/.test(src)
    ) {
      src += '\nexport default Demo;\n';
      deltas.push('exported unexported upstream Demo snippet in dev harness');
    }

    const dst = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, (/\.css$/.test(rel) ? '' : '// @ts-nocheck\n') + src);
  }

  const demo =
    files.find((f) => f === 'demo-selected.tsx') ??
    (slug === 'ibelick__morphing-popover'
      ? files.find((f) => f === 'demo-textarea.tsx')
      : undefined) ??
    files.find((f) => f === 'demo.tsx') ??
    files.find((f) => /(^|\/)demo[^/]*\.tsx$/i.test(f)) ??
    files.find((f) => /(^|\/)[^/]*-demo\.tsx$/i.test(f)) ??
    files.find((f) => /(^|\/)demos\/.*\.tsx$/i.test(f));

  if (!demo) {
    status[slug] = {
      state: 'BLOCKED',
      reason: 'no upstream demo in the retrieved payload',
    };
    fs.rmSync(outDir, { recursive: true, force: true });
    continue;
  }
  if (unresolved.size) {
    status[slug] = {
      state: 'BLOCKED',
      reason: 'unresolved registry imports: ' + [...unresolved].join(', '),
    };
    fs.rmSync(outDir, { recursive: true, force: true });
    continue;
  }

  fs.writeFileSync(
    path.join(outDir, 'Harness.tsx'),
    `// @ts-nocheck
'use client';
import { Tooltip } from 'radix-ui';
${
  slug === 'adit-firdaus__sheet'
    ? "import '../../../../../components/ui/sheet-c25/sheet.css';\n"
    : slug === 'kemiljk__color-picker'
      ? "import '../../../../../components/vendor/kemiljk__color-picker/commit-a/source/kernel-tokens.css';\n"
      : ''
}import * as Demo from './${noExt(demo)}';
const isComponent = (v) => typeof v === 'function' || (v && typeof v === 'object' && '$typeof' in v);
const pool = [Demo.default, ...Object.values(Demo.default && typeof Demo.default === 'object' && !('$typeof' in Demo.default) ? Demo.default : {}), ...Object.values(Demo)];
const Component = pool.find(isComponent);
// The site-level TooltipProvider the 21st demos assume is supplied by the harness.
export default function Harness() {
  return (
    <Tooltip.Provider>
      <Component />
    </Tooltip.Provider>
  );
}
`,
  );
  status[slug] = {
    state: 'READY',
    demo,
    ...(deltas.length ? { deltas: [...new Set(deltas)] } : {}),
  };
  ready.push(slug);
}

// One real route per harness: a broken upstream import only fails its own route.
const vendorApp = path.join(root, 'app/dev/vendor');
for (const d of fs.readdirSync(vendorApp, { withFileTypes: true }))
  if (
    d.isDirectory() &&
    fs.existsSync(path.join(vendorApp, d.name, '.generated'))
  )
    fs.rmSync(path.join(vendorApp, d.name), { recursive: true, force: true });

for (const slug of ready) {
  const dir = path.join(vendorApp, slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.generated'), '');
  fs.writeFileSync(
    path.join(dir, 'page.tsx'),
    `// GENERATED by scripts/gen-vendor-harness.mjs. Dev-only harness; 404 in production.
import { notFound } from 'next/navigation';
import Harness from '../_gen/${slug}/Harness';

export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <main
      lang="en"
      dir="ltr"
      data-scope-theme="light"
      className="min-h-dvh w-full overflow-x-auto bg-background p-4 text-foreground sm:p-8"
      data-vendor-harness="${slug}"
    >
      <Harness />
    </main>
  );
}
`,
  );
}

const statusPath = path.join(gen, 'status.json');
fs.writeFileSync(
  statusPath,
  await prettier.format(JSON.stringify(status, null, 2), {
    ...(await prettier.resolveConfig(statusPath)),
    filepath: statusPath,
  }),
);
fs.writeFileSync(
  path.join(gen, 'registry.ts'),
  `// GENERATED by scripts/gen-vendor-harness.mjs. Do not edit.
export const blocked: Record<string, string> = ${JSON.stringify(
    Object.fromEntries(
      Object.entries(status)
        .filter(([, v]) => v.state === 'BLOCKED')
        .map(([k, v]) => [k, v.reason]),
    ),
    null,
    2,
  )};
`,
);
console.log(
  `${ready.length} ready, ${Object.keys(status).length - ready.length} blocked`,
);
for (const [k, v] of Object.entries(status))
  if (v.state === 'BLOCKED') console.log('BLOCKED', k, '-', v.reason);

/* ---- static export audit: every named/default import of a relative module must exist ---- */
if (process.argv.includes('--audit')) {
  const exportsOf = (file) => {
    const t = fs.readFileSync(file, 'utf8');
    const names = new Set();
    for (const m of t.matchAll(
      /export\s+(?:declare\s+)?(?:async\s+)?(?:const|let|var|function\*?|class|interface|type|enum)\s+([A-Za-z0-9_$]+)/g,
    ))
      names.add(m[1]);
    for (const m of t.matchAll(/export\s*\{([^}]*)\}/g))
      for (const part of m[1].split(',')) {
        const n = part
          .trim()
          .split(/\s+as\s+/)
          .pop();
        if (n) names.add(n);
      }
    if (
      /export\s+default\b/.test(t) ||
      /export\s*\{[^}]*\bas\s+default\b/.test(t)
    )
      names.add('default');
    if (/export\s*\*\s*from/.test(t)) names.add('*');
    return names;
  };
  const resolveFile = (fromFile, spec) => {
    const base = path.resolve(path.dirname(fromFile), spec);
    for (const c of [
      base,
      base + '.tsx',
      base + '.ts',
      path.join(base, 'index.tsx'),
      path.join(base, 'index.ts'),
    ])
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    return null;
  };
  const bad = [];
  for (const slug of ready) {
    for (const file of walk(path.join(gen, slug)).filter((f) =>
      /\.(tsx|ts)$/.test(f),
    )) {
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(
        /import\s+([^'";]+?)\s+from\s+['"](\.[^'"]+)['"]/g,
      )) {
        const target = resolveFile(file, m[2]);
        if (!target || /\.css$/.test(m[2])) {
          if (!target && !/\.css$/.test(m[2]))
            bad.push([slug, `${m[2]} not found`]);
          continue;
        }
        const ex = exportsOf(target);
        if (ex.has('*')) continue;
        const clause = m[1];
        const def = clause.match(/^([A-Za-z0-9_$]+)\s*(?:,|$)/);
        if (
          def &&
          !clause.startsWith('{') &&
          !clause.startsWith('*') &&
          !ex.has('default')
        )
          bad.push([slug, `default import ${def[1]} from ${m[2]}`]);
        const named = clause.match(/\{([^}]*)\}/);
        if (named)
          for (const part of named[1].split(',')) {
            const n = part
              .trim()
              .replace(/^type\s+/, '')
              .split(/\s+as\s+/)[0];
            if (n && !ex.has(n)) bad.push([slug, `{ ${n} } from ${m[2]}`]);
          }
      }
    }
  }
  const grouped = {};
  for (const [s, r] of bad) (grouped[s] ??= new Set()).add(r);
  for (const [s, r] of Object.entries(grouped))
    console.log('AUDIT', s, '::', [...r].join('; '));
  if (!bad.length) console.log('AUDIT clean');
}
