/**
 * Prints exact design values for the names asked for, read live from the
 * source files. Output stays short on purpose: whole-file dumps get cut off in
 * agent sessions, which led to wrong or missing answers.
 *
 *   npm run design:value -- buttonPrimary formLabel tint-fill
 *   npm run design:value -- "sortable table header" "primary button fill"
 *
 * Exit codes: 0 every term matched, 1 a term matched nothing, 2 no term given.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPE_FILE = 'docs/lifter-design/foundations/typography.json';
const MOTION_FILE = 'docs/lifter-design/foundations/motion.json';
const CONTROLS_FILE = 'docs/lifter-design/patterns/controls.md';
const RUNTIME_FILE = 'design-system/tokens.source.mjs';
const MAX_MATCHES = 12;

/** What the shared tint tokens are for (from the comment in the token source). */
const MEANING = {
  tint: 'graphic and large element colour',
  'tint-fill': 'primary button fill',
  'tint-fill-hover': 'primary button fill on hover',
  'on-tint': 'text colour on a primary button',
  'tint-text': 'link text and plain button text',
};

/** Tokens that belong to one surface and must not be used elsewhere. */
const SCOPES = [
  [/^clientPortal\./, 'Client Portal only'],
  [/\.forms-studio-/, 'Forms Studio only'],
  [/^documentPalette\./, 'exported documents only'],
  [/^print\./, 'print only'],
];

/** Words that select a column of the answer, not a role or token. */
const QUALIFIERS = new Set(
  'desktop mobile english arabic en ar dark light colour color font type typography role the a an of for in on'.split(
    ' ',
  ),
);

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function leaves(value, path, out) {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      leaves(child, [...path, key], out);
    }
  } else {
    out.push({ path, value });
  }
  return out;
}

const words = (s) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** Everyday words for names the source files spell differently. */
const SYNONYMS = {
  field: 'form',
  heading: 'title',
  cta: 'primary',
  spacing: 'space',
};

/** Same word, allowing endings such as sort / sortable. */
const sameWord = (a, b) =>
  a === b ||
  (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/** Items sharing the most words with the term, at least half of them. */
export function closest(items, term, names) {
  const wanted = [
    ...new Set(
      words(term)
        .filter((w) => !QUALIFIERS.has(w))
        .map((w) => SYNONYMS[w] ?? w),
    ),
  ];
  if (wanted.length === 0) return { hits: [], score: 0 };
  const scored = items.map((item) => {
    const have = names(item).flatMap(words);
    const score = wanted.filter((w) => have.some((h) => sameWord(w, h))).length;
    return { item, score };
  });
  const best = Math.max(...scored.map((x) => x.score));
  if (best === 0 || best * 2 < wanted.length) return { hits: [], score: 0 };
  return {
    hits: scored.filter((x) => x.score === best).map((x) => x.item),
    score: best,
  };
}

/** Exact name matches win; otherwise every name containing the term. */
export function pick(items, term, names) {
  const wanted = norm(term);
  if (!wanted) return [];
  const exact = items.filter((i) => names(i).some((n) => norm(n) === wanted));
  if (exact.length > 0) return exact;
  return items.filter((i) => names(i).some((n) => norm(n).includes(wanted)));
}

function readControlsGuidance(filePath) {
  const md = readFileSync(filePath, 'utf8');
  const rows = [];
  let inTable = false;
  for (const line of md.split(/\r?\n/)) {
    if (/^\|\s*Element\s*\|\s*Fine pointer\s*\|\s*Touch\s*\|/i.test(line)) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    if (/^\|\s*[-: ]+\|/.test(line)) continue;
    if (!line.startsWith('|')) {
      inTable = false;
      continue;
    }
    const cols = line
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cols.length >= 3 && cols[0]) {
      rows.push({
        path: ['controls', cols[0]],
        value: { finePointer: cols[1], touch: cols[2] },
        origin: `RC2 GUIDANCE (reference CSS px), ${CONTROLS_FILE}`,
      });
    }
  }
  return rows;
}

export async function lookup(terms) {
  const json = (file) => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
  const runtime = await import(pathToFileURL(resolve(root, RUNTIME_FILE)).href);
  const roles = Object.entries(json(TYPE_FILE).roles).map(([id, role]) => ({
    id,
    role,
  }));
  const tokens = [
    ...leaves({ ...runtime }, [], []).map((t) => ({
      ...t,
      origin: `SHIPPED, ${RUNTIME_FILE}`,
    })),
    ...leaves(json(MOTION_FILE), [], []).map((t) => ({
      ...t,
      origin: `RC2 CANDIDATE, not applied to the app, ${MOTION_FILE}`,
    })),
    ...readControlsGuidance(resolve(root, CONTROLS_FILE)),
  ];
  const lines = [];
  const missing = [];
  let usedType = false;

  for (const term of terms) {
    const roleNames = (r) => [r.id, r.role.label];
    const tokenNames = (t) => [
      t.path.at(-1),
      t.path.join('.'),
      ...t.path.slice(0, -1),
      MEANING[t.path.at(-1)] ?? '',
      // Colours can be looked up by code, to find which token owns them.
      String(t.value).startsWith('#') ? t.value : '',
    ];
    let roleHits = pick(roles, term, roleNames);
    let tokenHits = pick(tokens, term, tokenNames);
    lines.push(`## ${term}`);
    if (roleHits.length + tokenHits.length === 0) {
      const byRole = closest(roles, term, (r) => [...roleNames(r), r.role.use]);
      const byToken = closest(tokens, term, (t) => [
        t.path.join(' '),
        MEANING[t.path.at(-1)] ?? '',
      ]);
      if (byRole.score >= byToken.score) roleHits = byRole.hits;
      if (byToken.score >= byRole.score) tokenHits = byToken.hits;
      if (roleHits.length + tokenHits.length > 0) {
        lines.push('No exact name. Closest matches; choose by description:');
      }
    }
    if (roleHits.length + tokenHits.length === 0) {
      missing.push(term);
      lines.push(
        `No match. Run the lookup again with one of these type roles, or a token word:`,
        `  ${roles.map((x) => x.id).join(', ')}`,
        '',
      );
      continue;
    }
    const shown = new Set(roleHits.map((x) => x.id));
    const similar = roles.filter(
      (x) =>
        !shown.has(x.id) &&
        roleHits.some((h) => norm(x.id).startsWith(norm(h.id))),
    );
    for (const x of [...roleHits.slice(0, MAX_MATCHES), ...similar]) {
      const { id, role } = x;
      usedType = true;
      const prefix = similar.includes(x)
        ? 'different role, similar name: '
        : '';
      lines.push(`${prefix}type role ${id} (${role.label}: ${role.use})`);
      for (const profile of ['desktop', 'mobile']) {
        for (const lang of ['en', 'ar']) {
          const v = role[profile][lang];
          lines.push(
            `  ${profile} ${lang}: size ${v.size}px, line height ${v.leading}px, weight ${v.weight}, tracking ${v.tracking}px`,
          );
        }
      }
    }
    for (const t of tokenHits.slice(0, MAX_MATCHES)) {
      const path = t.path.join('.');
      const scope = SCOPES.find(([re]) => re.test(path))?.[1];
      const notes = [MEANING[t.path.at(-1)], scope, t.origin].filter(Boolean);
      lines.push(`${path} = ${JSON.stringify(t.value)}  [${notes.join('; ')}]`);
    }
    for (const [kind, hits] of [
      ['type roles', roleHits],
      ['tokens', tokenHits],
    ]) {
      if (hits.length > MAX_MATCHES) {
        lines.push(
          `... ${hits.length - MAX_MATCHES} more ${kind} not shown. Use a more specific name.`,
        );
      }
    }
    lines.push('');
  }
  if (usedType) {
    lines.push(
      `Type roles: RC2 CANDIDATE, not applied to the app, ${TYPE_FILE}`,
      `Font stacks: SHIPPED, ${RUNTIME_FILE}`,
      `  en: ${runtime.fonts.latin}`,
      `  ar: ${runtime.fonts.arabic}`,
    );
  }
  return { text: lines.join('\n').trimEnd(), missing };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const terms = process.argv.slice(2);
  if (terms.length === 0) {
    console.error('Usage: npm run design:value -- <role or token name> [...]');
    process.exitCode = 2;
  } else {
    const { text, missing } = await lookup(terms);
    console.log(text);
    if (missing.length > 0) process.exitCode = 1;
  }
}
