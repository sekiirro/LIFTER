/**
 * Reading list for LIFTER v5 design work (Lab only). Prints JSON, writes nothing.
 * Usage: node scripts/design-context.mjs <full|targeted|polish|repair>
 *        <po|wo|tp|cp|public|all> [topics or UI file paths]
 *
 * It lists what to read. It never prescribes a layout, a style or a skill count.
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = 'docs/lifter-design-v5/';
export const MODES = ['full', 'targeted', 'polish', 'repair'];
export const PORTALS = ['po', 'wo', 'tp', 'cp', 'public'];

/** Topic -> v5 guide. Aliases keep the words agents already use. */
export const TOPICS = {
  composition: {
    file: 'guides/composition.md',
    words: ['layout', 'structure', 'card', 'cards', 'density', 'editor'],
  },
  data: {
    file: 'guides/data.md',
    words: ['chart', 'charts', 'dashboard', 'overview', 'numbers', 'kpi'],
  },
  colour: {
    file: 'guides/surface-and-colour.md',
    words: ['color', 'surface', 'glass', 'shader', 'gradient', 'branding'],
  },
  type: {
    file: 'guides/type-and-language.md',
    words: ['typography', 'arabic', 'language', 'rtl', 'text', 'font'],
  },
  motion: {
    file: 'guides/motion-and-touch.md',
    words: ['drag', 'animation', 'touch', 'sheet', 'gesture'],
  },
  components: {
    file: 'guides/components.md',
    words: ['component', 'shared', 'table', 'form', 'control', 'button'],
  },
  shell: {
    file: 'guides/shell.md',
    words: ['navigation', 'sidebar', 'commands', 'shortcuts', 'palette'],
  },
  states: {
    file: 'guides/states-and-truth.md',
    words: [
      'state',
      'bulk',
      'money',
      'payment',
      'confirmation',
      'permissions',
      'auth',
      'prototype',
    ],
  },
  accessibility: {
    file: 'guides/accessibility.md',
    words: ['a11y', 'keyboard', 'focus', 'contrast'],
  },
};

function topicFor(word) {
  for (const [topic, { words }] of Object.entries(TOPICS)) {
    if (topic === word || words.includes(word)) return topic;
  }
  return null;
}

export function route(args) {
  const [mode, portalArg, ...rest] = args;
  if (!MODES.includes(mode) || !portalArg) {
    throw new Error(
      `Usage: <${MODES.join('|')}> <${PORTALS.join('|')}|all> [topics]`,
    );
  }
  const portals =
    portalArg === 'all' ? [...PORTALS] : [...new Set(portalArg.split(','))];
  for (const p of portals) {
    if (!PORTALS.includes(p)) throw new Error(`Unknown portal: ${p}`);
  }

  const topics = new Set();
  const unknown = [];
  for (const raw of rest) {
    const word = raw.replaceAll('\\', '/').toLowerCase();
    if (word.includes('/')) {
      // A UI file path: the consumers of a component matter, the look is open.
      topics.add('components');
      if (word.includes('shell')) topics.add('shell');
      continue;
    }
    const topic = topicFor(word);
    if (topic) topics.add(topic);
    else unknown.push(raw);
  }
  if (unknown.length > 0) {
    throw new Error(
      `Unknown topic: ${unknown.join(', ')}. Use: ${Object.keys(TOPICS).join(', ')}`,
    );
  }

  const read = [`${BASE}DESIGN.md`, `${BASE}WORKFLOW.md`];
  if (mode !== 'repair') {
    read.push(`${BASE}TASTE.md`, `${BASE}guides/portals.md`);
  }
  if (mode === 'full') read.push(`${BASE}tools/TOOLS.md`);
  for (const t of topics) read.push(BASE + TOPICS[t].file);
  read.push('docs/09-frontend-design-gate.md');

  const notes = [
    'Exact values: npm run design:value -- <name>. Skills: npm run design:skills:check, then open each SKILL.md it prints.',
    'Owner references (docs/lifter-design-v5/REFERENCES.md) only when the owner points to them.',
  ];
  if (mode === 'full') {
    notes.push(
      'Research components and interaction references, 21st.dev first. Reuse is optional.',
      'Independent critique (docs/lifter-design-v5/review/CRITIC.md) before final acceptance.',
    );
  }
  if (mode === 'repair') {
    notes.push(
      'If the defect touches shared, money, permission or saved-data behaviour, use targeted instead.',
    );
  }
  return {
    system: 'LIFTER v5',
    mode,
    portals,
    topics: [...topics],
    read,
    openIfNeeded: Object.entries(TOPICS)
      .filter(([t]) => !topics.has(t))
      .map(([, { file }]) => BASE + file),
    notes,
  };
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  try {
    console.log(JSON.stringify(route(process.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
