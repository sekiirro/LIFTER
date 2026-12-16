import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_ALLOWLIST,
  filterAgainstBaseline,
  runCli,
  scanContent,
  scanPaths,
} from '../../scripts/check-design-tokens.mjs';

const tempDirs: string[] = [];

function makeTempDir() {
  const dir = mkdtempSync(path.join(tmpdir(), 'check-design-tokens-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('check-design-tokens', () => {
  it('flags hex colors (#rgb, #rrggbb, #rrggbbaa) in TS/TSX/CSS', () => {
    const violations = scanContent(
      'components/Card.tsx',
      `
        const a = '#fff';
        const b = '#123456';
        const c = '#123456cc';
      `,
    );
    expect(violations).toHaveLength(3);
    expect(violations.map((v) => v.match)).toEqual([
      '#fff',
      '#123456',
      '#123456cc',
    ]);
    expect(violations.every((v) => v.rule === 'hex-color')).toBe(true);
  });

  it('flags rgb(), rgba(), hsl(), oklch(), and literal color-mix() calls', () => {
    const violations = scanContent(
      'components/Panel.module.css',
      `
        .a { color: rgb(10, 10, 11); }
        .b { background: rgba(255, 255, 255, 0.5); }
        .c { border-color: hsl(120, 50%, 40%); }
        .d { fill: oklch(0.75 0.2 130); }
        .e { background: color-mix(in srgb, #B8F34A 20%, transparent); }
        .ok { background: color-mix(in srgb, var(--color-card) 50%, transparent); }
      `,
    );
    expect(violations.map((v) => [v.rule, v.match])).toEqual([
      ['color-function', 'rgb(10, 10, 11)'],
      ['color-function', 'rgba(255, 255, 255, 0.5)'],
      ['color-function', 'hsl(120, 50%, 40%)'],
      ['color-function', 'oklch(0.75 0.2 130)'],
      ['color-function', 'color-mix(in srgb, #B8F34A 20%, transparent)'],
    ]);
  });

  it('flags Tailwind arbitrary colour classes without double-counting inner hex', () => {
    const violations = scanContent(
      'app/page.tsx',
      `<div className="bg-[#123456] text-[rgb(10,10,11)] border-[#abc]" />`,
    );
    expect(violations.map((v) => [v.rule, v.match])).toEqual([
      ['tailwind-arbitrary-color', 'bg-[#123456]'],
      ['tailwind-arbitrary-color', 'text-[rgb(10,10,11)]'],
      ['tailwind-arbitrary-color', 'border-[#abc]'],
    ]);
  });

  it('flags numeric vec3/vec4 colour literals in shader files and inline shader strings', () => {
    const glslViolations = scanContent(
      'components/Hero.glsl',
      `
        void main() {
          gl_FragColor = vec4(0.1, 0.2, 0.3, 1.0);
        }
      `,
    );
    expect(glslViolations).toHaveLength(1);
    expect(glslViolations[0]).toMatchObject({
      rule: 'shader-vec-color',
      match: 'vec4(0.1, 0.2, 0.3, 1.0)',
    });

    const inlineViolations = scanContent(
      'components/HeroCanvas.tsx',
      `
        const frag = \`
          uniform float u_time;
          vec3 col = vec3(0.1, 0.2, 0.3);
        \`;
      `,
    );
    expect(inlineViolations).toHaveLength(1);
    expect(inlineViolations[0]).toMatchObject({
      rule: 'shader-vec-color',
      match: 'vec3(0.1, 0.2, 0.3)',
    });
  });

  it('allows token source files in DEFAULT_ALLOWLIST', () => {
    for (const allowedPath of DEFAULT_ALLOWLIST) {
      const violations = scanContent(
        allowedPath,
        `export const x = '#123456'; body { font-family: Arial; }`,
      );
      expect(violations).toEqual([]);
    }
  });

  it('flags unapproved font-family declarations and permits approved token variables', () => {
    const violations = scanContent(
      'components/Card.module.css',
      `
        .good1 { font-family: var(--font-sans); }
        .good2 { font-family: var(--font-arabic); }
        .good3 { font-family: inherit; }
        .bad1 { font-family: 'Inter', sans-serif; }
        .bad2 { font-family: var(--font-geist); }
      `,
    );
    expect(violations).toHaveLength(2);
    expect(violations.map((v) => v.match)).toEqual([
      "font-family: 'Inter', sans-serif",
      'font-family: var(--font-geist)',
    ]);

    const tsxViolations = scanContent(
      'components/Title.tsx',
      `<h1 style={{ fontFamily: 'Arial, sans-serif' }} />`,
    );
    expect(tsxViolations).toHaveLength(1);
    expect(tsxViolations[0].rule).toBe('unapproved-font-family');
  });

  it('flags external font and CDN URLs per Finding 10', () => {
    const violations = scanContent(
      'app/page.tsx',
      `
        const a = 'https://fonts.googleapis.com/css2?family=Inter';
        const b = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.min.js';
        const c = 'https://unpkg.com/lucide-react';
        const ok = 'https://example.supabase.co/rest/v1/clients';
      `,
    );
    expect(violations.map((v) => v.rule)).toEqual([
      'external-font-or-cdn-url',
      'external-font-or-cdn-url',
      'external-font-or-cdn-url',
    ]);
  });

  it('supports --baseline mode to ignore baselined violations and fail only on new ones', () => {
    const root = makeTempDir();
    mkdirSync(path.join(root, 'components'), { recursive: true });
    const fileA = path.join(root, 'components', 'A.tsx');
    writeFileSync(fileA, `export const c = '#112233';\n`, 'utf8');

    expect(
      runCli(['--baseline', 'baseline.json', '--update-baseline'], root),
    ).toBe(0);

    // Same file passes with baseline
    expect(runCli(['--baseline', 'baseline.json'], root)).toBe(0);

    // Adding a new violation fails with exit 1
    writeFileSync(
      fileA,
      `export const c = '#112233';\nexport const d = '#445566';\n`,
      'utf8',
    );
    expect(runCli(['--baseline', 'baseline.json'], root)).toBe(1);

    // Direct filter check
    const current = scanPaths(root, ['components']);
    const remaining = filterAgainstBaseline(current, [
      {
        file: 'components/A.tsx',
        line: 1,
        rule: 'hex-color',
        match: '#112233',
      },
    ]);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].match).toBe('#445566');

    const excludedUpstream = filterAgainstBaseline(
      [
        {
          file: 'components/vendor/sean0205__area-charts-1/upstream/Demo.tsx',
          line: 145,
          rule: 'color-function',
          match: 'rgba(0,0,0,0.5)',
        },
        {
          file: 'components/vendor/skiper__skiper63/upstream/skiper63.tsx',
          line: 227,
          rule: 'tailwind-arbitrary-color',
          match: 'to-[#4F4F4E]',
        },
      ],
      [],
      ['components/vendor/**/upstream/**'],
    );
    expect(excludedUpstream).toHaveLength(0);

    const productionSource = filterAgainstBaseline(
      [
        {
          file: 'components/vendor/sean0205__area-charts-1/Component.tsx',
          line: 145,
          rule: 'color-function',
          match: 'rgba(0,0,0,0.5)',
        },
        {
          file: 'components/vendor/skiper__skiper63/Component.tsx',
          line: 227,
          rule: 'tailwind-arbitrary-color',
          match: 'to-[#4F4F4E]',
        },
      ],
      [],
      ['components/vendor/**/upstream/**'],
    );
    expect(productionSource).toHaveLength(2);
  });
});
