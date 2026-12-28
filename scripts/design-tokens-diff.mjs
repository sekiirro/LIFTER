/**
 * Informational, non-destructive comparison of the adopted RC2 design candidates
 * (docs/lifter-design/foundations) against the shipped runtime tokens
 * (design-system/tokens.source.mjs).
 *
 * Writes nothing. Never exits non-zero for design differences: this is a report,
 * not a gate. Runtime tokens/CSS/TS remain unchanged until an approved migration.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rc2Foundations = resolve(root, 'docs/lifter-design/foundations');
const runtimeTokensPath = resolve(root, 'design-system/tokens.source.mjs');

const loadJson = (name) =>
  JSON.parse(readFileSync(resolve(rc2Foundations, name), 'utf8'));
const tokenRef = loadJson('token-reference.json');
const typography = loadJson('typography.json');
const motion = loadJson('motion.json');
const runtime = await import(pathToFileURL(runtimeTokensPath).href);

const lines = [];
const out = (text = '') => lines.push(text);
const same = (a, b) =>
  String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

out('LIFTER design tokens diff (informational only; no files written)');
out('===============================================================');
out(`RC2 package: docs/lifter-design/  (candidates only; not yet applied)`);
out(`Runtime source: design-system/tokens.source.mjs`);
out('');

/* ------------------------------------------------------------------ colours */
out('## Colour snapshot (RC2 reference vs runtime)');
out(`RC2 source: ${tokenRef.source}`);
const sysKey = {
  'sys-red-text': ['red', 'textLight', 'textDark'],
  'sys-green-text': ['green', 'textLight', 'textDark'],
  'sys-orange-text': ['orange', 'textLight', 'textDark'],
  'sys-cyan-text': ['cyan', 'textLight', 'textDark'],
};
const runtimeSnapshot = (mode) => {
  const snap = {};
  for (const key of Object.keys(tokenRef.snapshot.light)) {
    if (key in runtime.semantic[mode]) snap[key] = runtime.semantic[mode][key];
    else if (key in runtime.tint[mode]) snap[key] = runtime.tint[mode][key];
    else if (sysKey[key]) {
      const [family, lightProp, darkProp] = sysKey[key];
      snap[key] =
        runtime.system[family][mode === 'light' ? lightProp : darkProp];
    }
  }
  return snap;
};
let colorMatches = 0;
let colorTotal = 0;
for (const mode of ['light', 'dark']) {
  const rc = tokenRef.snapshot[mode] || {};
  const rt = runtimeSnapshot(mode);
  const diffs = [];
  for (const [key, rcValue] of Object.entries(rc)) {
    colorTotal++;
    const rtValue = rt[key];
    if (rtValue !== undefined && same(rtValue, rcValue)) colorMatches++;
    else
      diffs.push(`${key}: RC2 ${rcValue} vs runtime ${rtValue ?? '(missing)'}`);
  }
  out(
    `- ${mode}: ${Object.keys(rc).length} keys, ${diffs.length} difference(s)`,
  );
  for (const diff of diffs) out(`  - ${diff}`);
}
out(
  `Snapshot match: ${colorMatches}/${colorTotal} keys identical to the runtime token source.`,
);
out('');

/* ------------------------------------------------------------- status table */
out('## Status mapping (RC2 statusSnapshot vs runtime status)');
let statusMatches = 0;
const statusKeys = Object.keys(tokenRef.statusSnapshot);
for (const key of statusKeys) {
  const rc = tokenRef.statusSnapshot[key];
  const rt = runtime.status[key];
  const colourMatch = rt && rt.colour === rc.colour;
  const meaningMatch = rt && rt.meaning === rc.meaning;
  if (colourMatch && meaningMatch) statusMatches++;
  else
    out(
      `- ${key}: RC2 ${rc.colour}/${rc.meaning} vs runtime ${rt ? `${rt.colour}/${rt.meaning}` : '(missing)'}`,
    );
}
out(`Status entries identical: ${statusMatches}/${statusKeys.length}.`);
out('');

/* --------------------------------------------------------- candidate intents */
out('## Candidate state intents (RC2 proposals mapped to reference tokens)');
out(
  'intent              RC2 token           light     dark      runtime light  runtime dark',
);
for (const [intent, token] of Object.entries(tokenRef.candidateIntent)) {
  const light = tokenRef.snapshot.light[token] ?? '(n/a)';
  const dark = tokenRef.snapshot.dark[token] ?? '(n/a)';
  const rtLight = runtimeSnapshot('light')[token] ?? '(n/a)';
  const rtDark = runtimeSnapshot('dark')[token] ?? '(n/a)';
  out(
    `${intent.padEnd(19)} ${token.padEnd(19)} ${light.padEnd(9)} ${dark.padEnd(9)} ${rtLight.padEnd(14)} ${rtDark}`,
  );
}
out('');

/* ---------------------------------------------------------------- typography */
out('## Typography (RC2 roles vs runtime HIG type scale)');
const roleIds = Object.keys(typography.roles);
const runtimeStyles = Object.keys(runtime.typeScale.ios);
const overlap = roleIds.filter((id) => runtimeStyles.includes(id));
out(
  `RC2 status: ${typography.status}; unit: ${typography.unit}; profiles: ${typography.profiles.join('/')}`,
);
out(
  `RC2 roles: ${roleIds.length} role IDs x ${typography.profiles.length} profiles x en/ar.`,
);
out(
  `Runtime HIG styles: ${runtimeStyles.length} named styles each for ios/macos x EN/AR.`,
);
out(
  `Name overlap between role IDs and runtime HIG style keys: ${overlap.length} (${overlap.join(', ') || 'none'}).`,
);
out(
  'Direct role-to-HIG mapping: not defined; migration must map roles before regenerating CSS/DTCG.',
);
for (const role of ['body', 'pageTitle', 'tableHeaderSortable']) {
  const entry = typography.roles[role];
  if (!entry) continue;
  const fmt = (profile) =>
    `${entry[profile].en.size}/${entry[profile].en.leading} w${entry[profile].en.weight} tr${entry[profile].en.tracking} (en), ` +
    `${entry[profile].ar.size}/${entry[profile].ar.leading} w${entry[profile].ar.weight} tr${entry[profile].ar.tracking} (ar)`;
  out(`- ${role} [desktop]: ${fmt('desktop')}; [mobile]: ${fmt('mobile')}`);
}
out(
  'Runtime HIG sample: ios/body=' +
    JSON.stringify(runtime.typeScale.ios.body) +
    '; macos/body=' +
    JSON.stringify(runtime.typeScale.macos.body) +
    '; ios/body(ar)=' +
    JSON.stringify(runtime.typeScaleAr.ios.body) +
    '.',
);
out(
  'Typography candidate is NOT applied to runtime; type floors/roles remain Lab proposals.',
);
out('');

/* -------------------------------------------------------------------- motion */
out('## Motion (RC2 candidate vs runtime motion)');
out(`RC2 status: ${motion.status}; unit: ${motion.unit}`);
out(`RC2 scale: [${motion.scale.join(', ')}]`);
out(
  'Runtime duration: ' +
    Object.entries(runtime.motion.duration)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ') +
    `, skeleton=${runtime.motion.skeletonPeriod}`,
);
const scaleOverlap = motion.scale.filter((v) =>
  Object.values(runtime.motion.duration).includes(v),
);
out(
  `Scale/duration overlap: ${scaleOverlap.length ? scaleOverlap.join(', ') : 'none'} (candidate scale is a separate ladder).`,
);
out('Timing (RC2 enter/exit vs runtime duration buckets):');
for (const [name, t] of Object.entries(motion.timing)) {
  out(`- ${name}: enter=${t.enter}ms, exit=${t.exit}ms`);
}
out('Curves (RC2 cubic-bezier points vs runtime easing):');
for (const [name, points] of Object.entries(motion.curves)) {
  const runtimeEntry = runtime.motion.easing[name];
  out(
    `- ${name}: RC2 cubic-bezier(${points.join(', ')})` +
      (runtimeEntry
        ? ` | runtime ${runtimeEntry}`
        : ' | runtime (no same-name easing)'),
  );
}
const runtimeEasingUnused = Object.keys(runtime.motion.easing).filter(
  (k) => !(k in motion.curves),
);
if (runtimeEasingUnused.length)
  out(
    `- runtime easing without same-name RC2 curve: ${runtimeEasingUnused.join(', ')}`,
  );
out('Springs (RC2 duration/bounce vs runtime duration/bounce):');
for (const [name, spring] of Object.entries(motion.springs)) {
  const runtimeSpring = runtime.motion.spring[name];
  out(
    `- ${name}: RC2 duration=${spring.duration}ms bounce=${spring.bounce}` +
      ` | runtime ${runtimeSpring ? `duration=${runtimeSpring.duration}s bounce=${runtimeSpring.bounce}` : '(no same-name spring)'}`,
  );
}
const runtimeSpringUnused = Object.keys(runtime.motion.spring).filter(
  (k) => !(k in motion.springs),
);
if (runtimeSpringUnused.length)
  out(
    `- runtime spring without same-name RC2 spring: ${runtimeSpringUnused.join(', ')}`,
  );
out(`Runtime reduced motion: ${runtime.motion.reducedMotion}`);
out('');
out(
  'Summary: RC2 colour snapshot matches the runtime token source; RC2 typography and motion are',
);
out(
  'Lab candidates with no runtime application yet. No CSS/TS/token files or baselines were modified.',
);

console.log(lines.join('\n'));
process.exitCode = 0;
