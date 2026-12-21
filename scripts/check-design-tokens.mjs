import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Token source files that are permitted to define raw color/font values.
 * Paths are normalized POSIX-style relative to the repository root.
 */
export const DEFAULT_ALLOWLIST = new Set([
  'lib/design/tokens.ts',
  'lib/design/tokens-css.ts',
  'lib/design/color.ts',
  'app/globals.css',
  // S91 W0-S1: generated from design-system/tokens.source.mjs (the single token source)
  'app/design/tokens.css',
  'app/design/tailwind-theme.css',
  'app/design/shadcn-theme.css',
  'app/design/legacy-aliases.css',
  'app/design/fonts.css',
]);

// S88-PO-2 Q11 permits hex swatches in this dedicated coin material module.
// Shader, font, CDN, and CSS utility checks still apply there.
const MATERIAL_HEX_ALLOWLIST = new Set(['app/(app)/packages/coin-material.ts']);

export const DEFAULT_SCAN_PATHS = ['app', 'components', 'lib'];

const SCANNABLE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.css',
  '.glsl',
  '.wgsl',
  '.vert',
  '.frag',
]);

const SHADER_EXTENSIONS = new Set(['.glsl', '.wgsl', '.vert', '.frag']);

// Upstream vendor copies preserve original source; production adaptations remain scanned.
const IGNORED_DIRS = new Set([
  'node_modules',
  '.next',
  '.open-next',
  '.wrangler',
  '.git',
  'vendor',
  'coverage',
]);

// Bundled document font families are OFL-licensed and live under public/fonts/documents.
const APPROVED_FONT_FAMILY_RE =
  /^(?:inherit|initial|unset|revert|revert-layer|var\(--font-(?:sans|mono|display|heading|body|latin|rounded|arabic|arabic-rounded)(?:\s*,[^)]+)?\)|'?(?:LifterDocInter|LifterDocArabic)'?(?:,\s*'?(?:LifterDocInter|LifterDocArabic|sans-serif)'?)*)$/i;

const TAILWIND_ARBITRARY_COLOR_RE =
  /\b(?:bg|text|border|ring|fill|stroke|from|via|to|outline|decoration|accent|caret|shadow)-\[(?:#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?|oklch|color-mix)\([^\]\n]*\))\]/g;

const HEX_COLOR_RE =
  /(?<![A-Za-z0-9_&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;

const COLOR_FN_RE =
  /\b(?:rgba?|hsla?|oklch|color-mix)\((?:[^()\n]|\([^()\n]*\))+\)/gi;

const SHADER_VEC_LITERAL_RE =
  /\bvec[34]\s*\(\s*(?:\d+(?:\.\d*)?|\.\d+)f?\s*,\s*(?:\d+(?:\.\d*)?|\.\d+)f?\s*,\s*(?:\d+(?:\.\d*)?|\.\d+)f?(?:\s*,\s*(?:\d+(?:\.\d*)?|\.\d+)f?)?\s*\)/g;

const CSS_FONT_FAMILY_RE = /\bfont-family\s*:\s*([^;\n}]+)/gi;
const JSX_FONT_FAMILY_RE = /\bfontFamily\s*:\s*(['"`])([^'"`\n]+)\1/g;

const EXTERNAL_FONT_CDN_RE =
  /https?:\/\/(?:[a-z0-9-]+\.)*(?:fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg\.com|jsdelivr\.net|cdnjs\.cloudflare\.com|cdn\.[a-z0-9.-]+)\S*/gi;

const INLINE_STRING_RE =
  /(`(?:\\[\s\S]|[^`\\])*`|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")/g;

export function toPosixPath(filePath) {
  return filePath.split(path.sep).join('/');
}

function isColorFunctionLiteral(expr) {
  const lower = expr.toLowerCase();
  if (lower.startsWith('color-mix(')) {
    const inner = expr.slice('color-mix('.length, -1);
    const stripped = inner
      .replace(
        /\bin\s+(?:srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|lab|oklab|lch|oklch|hsl|hwb)(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?/gi,
        '',
      )
      .replace(/var\(--[^)]+\)/g, '')
      .replace(/\b(?:transparent|currentcolor|none)\b/gi, '')
      .replace(/[\d.]+%/g, '')
      .replace(/[,\s]/g, '');
    return stripped.length > 0;
  }

  // Must look like a numeric/CSS color literal rather than a JS helper call like rgb(hex)
  const inner = expr.slice(expr.indexOf('(') + 1, -1).trim();
  if (/^var\(--[^)]+\)(?:\s*\/\s*[\d.]+%?)?$/i.test(inner)) {
    return false;
  }
  return /\d/.test(inner);
}

function collectStringSpans(content) {
  const spans = [];
  INLINE_STRING_RE.lastIndex = 0;
  let match;
  while ((match = INLINE_STRING_RE.exec(content)) !== null) {
    spans.push([match.index, match.index + match[0].length]);
  }
  return spans;
}

function indexInsideSpans(index, spans) {
  for (const [start, end] of spans) {
    if (index >= start && index < end) return true;
  }
  return false;
}

function overlapsExisting(ranges, start, end) {
  return ranges.some(([rStart, rEnd]) => start < rEnd && end > rStart);
}

function cleanUrlMatch(raw) {
  return raw.replace(/['"`),;>]+$/, '');
}

/**
 * Scan a single file's text content for design token, font, shader, and external URL violations.
 */
export function scanContent(filePath, content, options = {}) {
  const allowlist = options.allowlist ?? DEFAULT_ALLOWLIST;
  const normalizedPath = toPosixPath(filePath);
  if (
    normalizedPath.startsWith(
      'components/vendor/animate-ui__base-ui-sidebar/upstream/',
    )
  )
    return [];
  if (allowlist.has(normalizedPath)) {
    return [];
  }

  const ext = path.extname(normalizedPath).toLowerCase();
  const isShaderFile = SHADER_EXTENSIONS.has(ext);
  const stringSpans = isShaderFile ? null : collectStringSpans(content);

  const violations = [];
  const lines = content.split(/\r?\n/);

  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNumber = i + 1;
    const matchedRanges = [];

    const record = (rule, matchText, start, end) => {
      matchedRanges.push([start, end]);
      violations.push({
        file: normalizedPath,
        line: lineNumber,
        rule,
        match: matchText,
      });
    };

    // 1. Tailwind arbitrary colour classes (matched before standalone hex/color-fn to avoid double counting)
    TAILWIND_ARBITRARY_COLOR_RE.lastIndex = 0;
    let m;
    while ((m = TAILWIND_ARBITRARY_COLOR_RE.exec(line)) !== null) {
      record('tailwind-arbitrary-color', m[0], m.index, m.index + m[0].length);
    }

    // 2. CSS colour function literals: rgb/rgba/hsl/hsla/oklch/color-mix
    COLOR_FN_RE.lastIndex = 0;
    while ((m = COLOR_FN_RE.exec(line)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (
        !overlapsExisting(matchedRanges, start, end) &&
        isColorFunctionLiteral(m[0])
      ) {
        record('color-function', m[0], start, end);
      }
    }

    // 3. Hex colour literals
    HEX_COLOR_RE.lastIndex = 0;
    while ((m = HEX_COLOR_RE.exec(line)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (
        !MATERIAL_HEX_ALLOWLIST.has(normalizedPath) &&
        !overlapsExisting(matchedRanges, start, end)
      ) {
        record('hex-color', m[0], start, end);
      }
    }

    // 4. Numeric vec3/vec4 colour literals in shader files or inline shader strings
    SHADER_VEC_LITERAL_RE.lastIndex = 0;
    while ((m = SHADER_VEC_LITERAL_RE.exec(line)) !== null) {
      const absIndex = offset + m.index;
      if (isShaderFile || indexInsideSpans(absIndex, stringSpans)) {
        record('shader-vec-color', m[0], m.index, m.index + m[0].length);
      }
    }

    // 5. Unapproved font-family declarations (CSS and JSX inline style)
    CSS_FONT_FAMILY_RE.lastIndex = 0;
    while ((m = CSS_FONT_FAMILY_RE.exec(line)) !== null) {
      const value = m[1].trim().replace(/['"]$/, '');
      if (!APPROVED_FONT_FAMILY_RE.test(value)) {
        record(
          'unapproved-font-family',
          `font-family: ${m[1].trim()}`,
          m.index,
          m.index + m[0].length,
        );
      }
    }

    JSX_FONT_FAMILY_RE.lastIndex = 0;
    while ((m = JSX_FONT_FAMILY_RE.exec(line)) !== null) {
      const value = m[2].trim();
      if (!APPROVED_FONT_FAMILY_RE.test(value)) {
        record(
          'unapproved-font-family',
          `fontFamily: ${m[1]}${value}${m[1]}`,
          m.index,
          m.index + m[0].length,
        );
      }
    }

    // 6. External font / CDN URLs (Finding 10)
    EXTERNAL_FONT_CDN_RE.lastIndex = 0;
    while ((m = EXTERNAL_FONT_CDN_RE.exec(line)) !== null) {
      const url = cleanUrlMatch(m[0]);
      record('external-font-or-cdn-url', url, m.index, m.index + url.length);
    }

    offset += line.length + (content[offset + line.length] === '\r' ? 2 : 1);
  }

  return violations;
}

function collectFiles(rootDir, targetPaths) {
  const files = [];

  function walk(absPath) {
    let entries;
    try {
      entries = readdirSync(absPath, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const childAbs = path.join(absPath, entry.name);
      if (entry.isDirectory()) {
        walk(childAbs);
      } else if (
        entry.isFile() &&
        SCANNABLE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
      ) {
        files.push(childAbs);
      }
    }
  }

  for (const target of targetPaths) {
    const absTarget = path.resolve(rootDir, target);
    let handled = false;
    try {
      const content = readFileSync(absTarget, 'utf8');
      if (SCANNABLE_EXTENSIONS.has(path.extname(absTarget).toLowerCase())) {
        files.push(absTarget);
      }
      void content;
      handled = true;
    } catch {
      // Directory or missing path
    }
    if (!handled) {
      walk(absTarget);
    }
  }

  return files;
}

export function scanPaths(
  rootDir,
  targetPaths = DEFAULT_SCAN_PATHS,
  options = {},
) {
  const absFiles = collectFiles(rootDir, targetPaths);
  const allViolations = [];
  for (const absFile of absFiles) {
    const relPath = toPosixPath(path.relative(rootDir, absFile));
    const content = readFileSync(absFile, 'utf8');
    allViolations.push(...scanContent(relPath, content, options));
  }
  return allViolations;
}

function violationKey(v) {
  return `${v.file}\0${v.rule}\0${v.match}`;
}

function matchesPathExclusion(filePath, pattern) {
  const expression = pattern
    .split('**')
    .map((part) =>
      part.replace(/[|\\{}()[\]^$+?.]/g, '\\$&').replaceAll('*', '[^/]*'),
    )
    .join('.*');
  return new RegExp(`^${expression}$`).test(filePath);
}

export function filterAgainstBaseline(
  violations,
  baselineEntries,
  pathExclusions = [],
) {
  const budget = new Map();
  for (const entry of baselineEntries) {
    const key = violationKey(entry);
    budget.set(key, (budget.get(key) ?? 0) + 1);
  }

  const remaining = [];
  for (const v of violations) {
    if (
      pathExclusions.some((pattern) => matchesPathExclusion(v.file, pattern))
    ) {
      continue;
    }
    const key = violationKey(v);
    const count = budget.get(key) ?? 0;
    if (count > 0) {
      budget.set(key, count - 1);
    } else {
      remaining.push(v);
    }
  }
  return remaining;
}

export function formatViolation(v) {
  return `${v.file}:${v.line}:${v.match} [${v.rule}]`;
}

export function parseArgs(argv) {
  const args = {
    baseline: null,
    updateBaseline: false,
    paths: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--baseline') {
      args.baseline = argv[++i] ?? null;
    } else if (token === '--update-baseline') {
      args.updateBaseline = true;
    } else if (!token.startsWith('-')) {
      args.paths.push(token);
    }
  }

  return args;
}

export function runCli(argv = process.argv.slice(2), rootDir = process.cwd()) {
  const { baseline, updateBaseline, paths } = parseArgs(argv);
  const scanTargets = paths.length > 0 ? paths : DEFAULT_SCAN_PATHS;
  const violations = scanPaths(rootDir, scanTargets);

  if (updateBaseline) {
    if (!baseline) {
      process.stderr.write(
        'check-design-tokens: --update-baseline requires --baseline <file>\n',
      );
      return 2;
    }
    const baselineAbs = path.resolve(rootDir, baseline);
    const payload = {
      version: 1,
      count: violations.length,
      violations,
    };
    writeFileSync(baselineAbs, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    process.stdout.write(
      `Wrote ${violations.length} baseline violation(s) to ${toPosixPath(baseline)}\n`,
    );
    return 0;
  }

  let activeViolations = violations;
  if (baseline) {
    const baselineAbs = path.resolve(rootDir, baseline);
    const raw = readFileSync(baselineAbs, 'utf8');
    const parsed = JSON.parse(raw);
    const entries = Array.isArray(parsed) ? parsed : (parsed.violations ?? []);
    const pathExclusions = Array.isArray(parsed)
      ? []
      : (parsed.pathExclusions ?? []);
    activeViolations = filterAgainstBaseline(
      violations,
      entries,
      pathExclusions,
    );
  }

  for (const v of activeViolations) {
    process.stderr.write(`${formatViolation(v)}\n`);
  }

  if (activeViolations.length > 0) {
    process.stderr.write(
      `Found ${activeViolations.length} design token violation(s).\n`,
    );
    return 1;
  }

  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  process.exitCode = runCli();
}
