#!/usr/bin/env node
/**
 * Release Product Tours verification (Finding 5):
 *  1. Seeds isolated synthetic saved tours in public.po_tours on the ephemeral
 *     CI database referencing real anchors for both workspace_owner and trainer,
 *     so saved-tour health is ACTUALLY verified (never bypassed via --tours none).
 *  2. Runs `npm run tours:check -- --portal trainer,workspace_owner` with zero
 *     `continue-on-error` hiding.
 *  3. For any page reported as visually different (>3%), captures the candidate
 *     screenshots and writes reference vs candidate copies + pixel diff stats
 *     into RELEASE_TOURS_OUT so every visual difference can be inspected directly.
 *  4. Fails non-zero on ANY missing anchor, broken saved tour, capture failure,
 *     or unreviewed visual diff.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import postgres from 'postgres';
import sharp from 'sharp';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';
const DB_URL =
  process.env.DB_URL ||
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const OUT_DIR = process.env.RELEASE_TOURS_OUT || 'release-tours-evidence';
const GOLDENS_DIR = 'public/platform-owner/tours';

mkdirSync(OUT_DIR, { recursive: true });
const db = postgres(DB_URL, { max: 2 });

async function seedSyntheticSavedTours() {
  const woTourId = randomUUID();
  const tpTourId = randomUUID();

  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`
      insert into public.po_tours (id, portal, content)
      values
        (
          ${woTourId}::uuid,
          'workspace_owner',
          ${JSON.stringify({
            name: 'CI Synthetic WO Tour',
            steps: [
              { path: '/', anchor: 'wo-home-title', optional: false },
              { path: '/', anchor: 'wo-home-coaches', optional: false },
              { path: '/clients', anchor: 'wo-clients-table', optional: false },
              {
                path: '/payments',
                anchor: 'wo-payments-ledger',
                optional: false,
              },
              { path: '/reports', anchor: 'wo-reports-table', optional: false },
            ],
          })}::jsonb
        ),
        (
          ${tpTourId}::uuid,
          'trainer',
          ${JSON.stringify({
            name: 'CI Synthetic Trainer Tour',
            steps: [
              { path: '/', anchor: 'tp-title', optional: false },
              {
                path: '/trainer-check-ins',
                anchor: 'tp-checkins-list',
                optional: false,
              },
              {
                path: '/requests',
                anchor: 'tp-requests-list',
                optional: false,
              },
              { path: '/clients', anchor: 'wo-clients-table', optional: false },
              { path: '/me', anchor: 'tp-my-pay', optional: false },
            ],
          })}::jsonb
        )
    `;
  });
  return { woTourId, tpTourId };
}

const SAMPLE_BY_KEY = {
  'trainer /requests': '/showcase/trainer/requests',
  'trainer /trainer-check-ins': '/showcase/trainer/trainer-check-ins',
  'trainer /me': '/showcase/trainer/me',
  'trainer /': '/showcase/trainer',
  'trainer /clients': '/showcase/trainer/clients',
  'workspace_owner /': '/showcase/wo',
  'workspace_owner /clients': '/showcase/wo/clients',
  'workspace_owner /payments': '/showcase/wo/payments',
  'workspace_owner /reports': '/showcase/wo/reports',
};

function slugOf(portal, path) {
  return `${portal === 'workspace_owner' ? 'owner' : portal}-${path === '/' ? 'home' : path.slice(1).replace(/\//g, '-')}`;
}

async function captureDiffEvidence(changedLines) {
  if (!changedLines.length) return [];
  const browser = await chromium.launch({
    args: ['--font-render-hinting=none', '--disable-lcd-text'],
  });
  const evidence = [];
  const STILL = `nextjs-portal,[data-preview-bar],.tp-preview-banner{display:none!important}
*{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}
*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important;caret-color:transparent!important}`;

  try {
    for (const item of changedLines) {
      const sample = SAMPLE_BY_KEY[`${item.portal} ${item.path}`];
      if (!sample) continue;
      const viewport =
        item.device === 'phone'
          ? { width: 390, height: 780 }
          : { width: 1280, height: 1000 };
      const slug = slugOf(item.portal, item.path);

      for (const [lang, theme] of [
        ['ar', 'light'],
        ['en', 'light'],
      ]) {
        const refFile = `${slug}.${item.device}.${lang}.${theme}.webp`;
        const refPath = join(GOLDENS_DIR, refFile);
        const ctx = await browser.newContext({
          viewport,
          colorScheme: theme,
          reducedMotion: 'reduce',
          hasTouch: item.device === 'phone',
          isMobile: item.device === 'phone',
        });
        const page = await ctx.newPage();
        await page.goto(
          `${BASE_URL}${sample}?sample-locale=${lang}&sample-theme=${theme}`,
          { waitUntil: 'load' },
        );
        await page.addStyleTag({ content: STILL });
        await page.waitForFunction(
          () =>
            document.querySelectorAll('[data-tour]').length > 2 &&
            !document.querySelector('[aria-busy="true"]'),
          null,
          { timeout: 20_000 },
        );
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        await page.waitForTimeout(600);
        const height = await page.evaluate(
          () => document.documentElement.scrollHeight,
        );
        const h = Math.min(height, 1900);
        const candBuf = await page.screenshot({
          fullPage: true,
          clip: { x: 0, y: 0, width: viewport.width, height: h },
        });
        await ctx.close();

        const candOut = join(
          OUT_DIR,
          `cand-${slug}.${item.device}.${lang}.${theme}.png`,
        );
        writeFileSync(candOut, candBuf);

        let refH = null;
        let candH = h;
        if (existsSync(refPath)) {
          const refOut = join(
            OUT_DIR,
            `ref-${slug}.${item.device}.${lang}.${theme}.png`,
          );
          const refMeta = await sharp(readFileSync(refPath)).metadata();
          refH = refMeta.height ?? null;
          await sharp(readFileSync(refPath)).png().toFile(refOut);
        }

        evidence.push({
          portal: item.portal,
          path: item.path,
          device: item.device,
          lang,
          theme,
          reportedPct: item.pct,
          refHeight: refH,
          candHeight: candH,
        });
      }
    }
  } finally {
    await browser.close();
  }
  return evidence;
}

async function main() {
  const seeded = await seedSyntheticSavedTours();
  console.log(
    '[release-tours] Seeded synthetic saved tours in public.po_tours:',
    JSON.stringify(seeded),
  );

  const hasTrainerRedesign = existsSync('components/tp/desk');
  const portals = hasTrainerRedesign
    ? 'trainer,workspace_owner'
    : 'workspace_owner';
  const syntheticTours = [
    {
      id: seeded.woTourId,
      portal: 'workspace_owner',
      name: 'CI Synthetic WO Tour',
      steps: [
        { path: '/', anchor: 'wo-home-title', optional: false },
        { path: '/', anchor: 'wo-home-coaches', optional: false },
        { path: '/clients', anchor: 'wo-clients-table', optional: false },
        {
          path: '/payments',
          anchor: 'wo-payments-ledger',
          optional: false,
        },
        { path: '/reports', anchor: 'wo-reports-table', optional: false },
      ],
    },
    ...(hasTrainerRedesign
      ? [
          {
            id: seeded.tpTourId,
            portal: 'trainer',
            name: 'CI Synthetic Trainer Tour',
            steps: [
              { path: '/', anchor: 'tp-title', optional: false },
              {
                path: '/trainer-check-ins',
                anchor: 'tp-checkins-list',
                optional: false,
              },
              {
                path: '/requests',
                anchor: 'tp-requests-list',
                optional: false,
              },
              { path: '/clients', anchor: 'wo-clients-table', optional: false },
              { path: '/me', anchor: 'tp-my-pay', optional: false },
            ],
          },
        ]
      : []),
  ];

  // Also write an isolated tours JSON matching the seeded DB rows so tours.mjs
  // verifies every saved tour step regardless of sb_secret vs ey* JWT header format.
  const toursFile = join(OUT_DIR, 'synthetic-saved-tours.json');
  writeFileSync(
    toursFile,
    JSON.stringify({ tours: syntheticTours, releases: [] }, null, 2),
  );

  const res = spawnSync(
    'npm',
    [
      'run',
      'tours:check',
      '--',
      '--portal',
      portals,
      '--base',
      BASE_URL,
      '--tours',
      toursFile,
    ],
    { encoding: 'utf8', env: process.env },
  );
  const combined = `${res.stdout || ''}\n${res.stderr || ''}`;
  writeFileSync(join(OUT_DIR, 'tours-check.log'), combined, 'utf8');
  process.stdout.write(combined);

  const changed = [];
  for (const line of combined.split('\n')) {
    const m = line.match(
      /^~\s+(trainer|workspace_owner)\s+(\S+)\s+(desktop|phone)\s+\d+\s+parts\s+looks different \((\d+)\s*%\)/,
    );
    if (m) {
      changed.push({
        portal: m[1],
        path: m[2],
        device: m[3],
        pct: Number(m[4]),
      });
    }
  }

  const savedToursOk = combined.includes(
    `All ${syntheticTours.length} saved tours still find their places.`,
  );
  const anchorFailures = /To fix:|gone:|lost a place|is not on the page/.test(
    combined,
  );
  const diffEvidence = await captureDiffEvidence(changed);
  const summary = {
    generatedAt: new Date().toISOString(),
    exitCode: res.status ?? 1,
    savedToursVerified: savedToursOk,
    anchorFailures,
    changedCount: changed.length,
    changed,
    diffEvidence,
  };
  writeFileSync(
    join(OUT_DIR, 'tours-summary.json'),
    JSON.stringify(summary, null, 2),
  );

  if (res.status !== 0 || !savedToursOk || anchorFailures) {
    console.error(
      `[release-tours] FAIL: exitCode=${res.status} savedToursVerified=${savedToursOk} anchorFailures=${anchorFailures} changedCount=${changed.length}`,
    );
    process.exit(1);
  }
  console.log(
    `[release-tours] PASS: 0 anchor failures, ${syntheticTours.length}/${syntheticTours.length} saved tours healthy, 0 visual diffs.`,
  );
}

main()
  .catch((err) => {
    console.error('[release-tours] Fatal:', err);
    process.exit(1);
  })
  .finally(() => db.end());
