#!/usr/bin/env node
/**
 * Captures for the Product Tours studio, and what a redesign did to the tours. docs/product-tours/REFRESH.md
 *
 *   npm run tours:capture -- [options]   photographs the sample pages again and measures every named part on them
 *   npm run tours:check   -- [options]   changes nothing: says what is out of date, which names are gone, and which
 *                                        saved tours that hurts
 *
 *   --portal trainer,client   only these portals (trainer, client, workspace_owner, sales)
 *   --page requests,me        only these pages, by their real address
 *   --device desktop          only this screen (desktop, phone)
 *   --base http://…           where the app runs with LIFTER_SHOWCASE=1 (default http://localhost:3000)
 *   --jobs 3                  how many pages at once (default 3)
 *   --tours tours.json        check: read the tours from a file instead of the local database ("none" to leave it out)
 *
 * One page on one screen is the unit: it is always captured in both languages and both themes, and it is written only
 * when all four worked, so a failure leaves the captures of before in place. Sample data only; it never signs in.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { format, resolveConfig } from 'prettier';
import sharp from 'sharp';
import {
  effectiveStatus,
  EVERY_PORTAL,
  likelyMatch,
  nameNow,
  PLACES,
  tourHealth,
} from './tours-data.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DIR = join(ROOT, 'public/platform-owner/tours');
/** The two sizes the studio shows pages in, and how far down a photograph goes. */
const SCREENS = {
  desktop: { width: 1280, height: 1000 },
  phone: { width: 390, height: 780 },
};
const TALLEST = 1900;
const LOOKS = [
  ['ar', 'dark'],
  ['ar', 'light'],
  ['en', 'dark'],
  ['en', 'light'],
];
/** Share of the picture that may differ before it counts as another look: clocks and dates move by themselves. */
const SAME_LOOK = 0.03;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    portal: { type: 'string' },
    page: { type: 'string' },
    device: { type: 'string' },
    base: { type: 'string', default: 'http://localhost:3000' },
    jobs: { type: 'string', default: '3' },
    tours: { type: 'string' },
  },
});
const command = positionals[0];
if (!['capture', 'check'].includes(command)) {
  console.error(
    'Say "capture" or "check". The options are at the top of scripts/product-tours/tours.mjs.',
  );
  process.exit(2);
}
const list = (value) =>
  value
    ?.split(',')
    .map((v) => v.trim())
    .filter(Boolean);
const wanted = {
  portal: list(opt.portal),
  // "requests" is as good as "/requests", which Git Bash turns into a Windows folder.
  page: list(opt.page)?.map(
    (p) => `/${p.replace(/^[A-Z]:\/.*?\/Git(?=\/|$)/i, '').replace(/^\//, '')}`,
  ),
  device: list(opt.device),
};
const unknown = [
  ...(wanted.portal ?? []).filter(
    (p) => !EVERY_PORTAL.some((x) => x.portal === p),
  ),
  ...(wanted.device ?? []).filter((d) => !SCREENS[d]),
  ...(wanted.page ?? []).filter(
    (p) => !EVERY_PORTAL.some((x) => x.pages.some((y) => y.path === p)),
  ),
];
if (unknown.length) {
  console.error(`Not known: ${unknown.join(', ')}`);
  process.exit(2);
}
const base = opt.base.replace(/\/$/, '');

const slugOf = (portal, path) =>
  `${portal === 'workspace_owner' ? 'owner' : portal}-${path === '/' ? 'home' : path.slice(1).replace(/\//g, '-')}`;
const fileOf = (portal) => join(DIR, `${portal.replace('_', '-')}.json`);
const readCaptures = (portal) =>
  existsSync(fileOf(portal))
    ? JSON.parse(readFileSync(fileOf(portal), 'utf8'))
    : { portal, pages: {} };

/* One page ------------------------------------------------------------------------------------------------------- */

const STILL = `nextjs-portal,[data-preview-bar],.tp-preview-banner{display:none!important}
*{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}
*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important;caret-color:transparent!important}`;

/** Runs in the page: every named part, where it is, and what is written on it. */
const measure = () => {
  const parts = {};
  for (const el of document.querySelectorAll('[data-tour]')) {
    const name = el.dataset.tour;
    const r = el.getBoundingClientRect();
    const part = (parts[name] ??= { n: 0, box: null, says: '' });
    const seen =
      r.width > 0 &&
      r.height > 0 &&
      r.right > 0 &&
      r.left < innerWidth &&
      getComputedStyle(el).visibility !== 'hidden';
    if (!seen) continue;
    part.n += 1;
    if (part.n > 1) continue;
    part.box = [r.x, r.y + scrollY, r.width, r.height].map(Math.round);
    part.says = (
      el.getAttribute('aria-label') ||
      document.getElementById(el.getAttribute('aria-labelledby') ?? '')
        ?.textContent ||
      el.querySelector('h1,h2,h3,[role="heading"]')?.textContent ||
      // The words of a whole list are no name for it.
      (el.matches('a,button,[role="button"]') ? el.textContent : '') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
  }
  return { parts, height: document.documentElement.scrollHeight };
};

/** Runs in the page: hides the bar that belongs to the bottom of the window, not to the page. Says whether there was one. */
const hideBar = () => {
  let found = false;
  for (const el of document.querySelectorAll('body *')) {
    const { position } = getComputedStyle(el);
    if (position !== 'fixed' && position !== 'sticky') continue;
    const r = el.getBoundingClientRect();
    if (
      r.width <= innerWidth * 0.6 ||
      r.height <= 20 ||
      r.height >= 170 ||
      r.bottom <= innerHeight - 24 ||
      r.top <= innerHeight * 0.6
    )
      continue;
    for (const part of [el, ...el.querySelectorAll('*')])
      part.style.setProperty('visibility', 'hidden', 'important');
    found = true;
  }
  return found;
};

async function look(page, { portal, sample, device, lang, theme }) {
  const url = `${base}${sample}?sample-locale=${lang}&sample-theme=${theme}`;
  const answer = await page.goto(url, { waitUntil: 'load' });
  if (!answer?.ok())
    throw new Error(
      answer?.status() === 404
        ? `${sample} is closed or gone (404). The app has to run with LIFTER_SHOWCASE=1.`
        : `${sample} answered ${answer?.status()}`,
    );
  if (new URL(page.url()).pathname !== sample)
    throw new Error(`${sample} led to ${new URL(page.url()).pathname}`);
  await page.addStyleTag({ content: STILL });
  // Drawn, not only loaded: its own parts are there and nothing says it is still busy.
  await page
    .waitForFunction(
      () =>
        document.querySelectorAll('[data-tour]').length > 2 &&
        !document.querySelector('[aria-busy="true"]'),
      null,
      { timeout: 20_000 },
    )
    .catch(() => {
      throw new Error(
        `${sample} has fewer than three named parts, or never stopped loading`,
      );
    });
  await page.evaluate(async () => {
    for (const img of document.querySelectorAll('img[loading="lazy"]'))
      img.loading = 'eager';
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((img) => img.decode().catch(() => undefined)),
    );
  });
  await page.waitForTimeout(600);
  const { parts, height } = await page.evaluate(measure);
  const h = Math.min(height, TALLEST);
  const clip = { x: 0, y: 0, width: SCREENS[device].width, height: h };
  const shot = async () =>
    sharp(await page.screenshot({ fullPage: true, clip }))
      .webp({ quality: 82 })
      .toBuffer();
  const picture = await shot();
  const bare =
    device === 'phone' &&
    h > SCREENS.phone.height &&
    (await page.evaluate(hideBar))
      ? await shot()
      : null;
  return { portal, lang, theme, parts, h, picture, bare };
}

/** A page on one screen, in all four looks. */
async function shoot(browser, job) {
  const looks = [];
  for (const [lang, theme] of LOOKS) {
    const context = await browser.newContext({
      viewport: SCREENS[job.device],
      colorScheme: theme,
      reducedMotion: 'reduce',
      hasTouch: job.device === 'phone',
      isMobile: job.device === 'phone',
    });
    try {
      const page = await context.newPage();
      page.setDefaultNavigationTimeout(90_000);
      looks.push(await look(page, { ...job, lang, theme }));
    } finally {
      await context.close();
    }
  }
  const at = (lang) =>
    looks.find((l) => l.lang === lang && l.theme === 'light');
  const boxes = (lang) =>
    Object.fromEntries(
      Object.entries(at(lang).parts).map(([name, { n, box }]) => [
        name,
        box && (n > 1 ? [...box, n] : box),
      ]),
    );
  const files = looks.flatMap(({ lang, theme, picture, bare }) => {
    const name = `${slugOf(job.portal, job.path)}.${job.device}.${lang}.${theme}`;
    return [
      ...(bare ? [{ name: `${name}.bare.webp`, data: bare }] : []),
      { name: `${name}.webp`, data: picture },
    ];
  });
  files.sort((a, b) => (a.name < b.name ? -1 : 1));
  const print = createHash('sha1');
  for (const { data } of files) print.update(data);
  // Parts nobody gave a name yet are called by what is written on them.
  const said = Object.fromEntries(
    Object.keys(at('en').parts)
      .filter((name) => !PLACES[name])
      .map((name) => [
        name,
        { en: at('en').parts[name].says, ar: at('ar').parts[name]?.says ?? '' },
      ])
      .filter(([, words]) => words.en && words.ar),
  );
  return {
    ...job,
    files,
    entry: {
      v: print.digest('hex').slice(0, 8),
      ...(looks.every((l) => l.bare) ? { bare: 1 } : {}),
      h: { en: at('en').h, ar: at('ar').h },
      en: boxes('en'),
      ar: boxes('ar'),
      ...(Object.keys(said).length ? { said } : {}),
    },
  };
}

/* Against what was there ----------------------------------------------------------------------------------------- */

/** How much of a picture is another picture now, from 0 to 1. Small, grey and blurred: text that moved a hair is the same. */
async function difference(before, after) {
  const small = (input) =>
    sharp(input)
      .resize(160, 240, { fit: 'fill' })
      .greyscale()
      .blur(1)
      .raw()
      .toBuffer();
  const [a, b] = await Promise.all([small(before), small(after)]);
  let other = 0;
  for (let i = 0; i < a.length; i += 1)
    if (Math.abs(a[i] - b[i]) > 14) other += 1;
  return other / a.length;
}

const namesOn = (page) =>
  new Set(Object.values(page ?? {}).flatMap((entry) => Object.keys(entry.en)));
const seenOn = (page) =>
  new Set(
    Object.values(page ?? {}).flatMap((entry) =>
      Object.entries(entry.en).flatMap(([name, box]) => (box ? [name] : [])),
    ),
  );

/** The tours of the local database and the releases that open them, read only. */
async function savedTours() {
  if (opt.tours === 'none') return null;
  if (opt.tours) {
    const given = JSON.parse(readFileSync(opt.tours, 'utf8'));
    return Array.isArray(given) ? { tours: given, releases: [] } : given;
  }
  if (!process.env.SUPABASE_URL && existsSync(join(ROOT, '.env.local')))
    process.loadEnvFile(join(ROOT, '.env.local'));
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  if (!url || !key) return null;
  // The service key opens everything, so it is only ever used on this computer.
  if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) return null;
  const rows = async (table, columns) => {
    const answer = await fetch(`${url}/rest/v1/${table}?select=${columns}`, {
      headers: {
        apikey: key,
        ...(key.startsWith('ey') ? { Authorization: `Bearer ${key}` } : {}),
      },
    });
    if (!answer.ok) throw new Error(`${table}: ${answer.status}`);
    return answer.json();
  };
  const [tours, releases] = await Promise.all([
    rows('po_tours', '*'),
    rows('po_releases', 'id,version,status,publish_at,content'),
  ]);
  return {
    tours: tours.map((t) => ({
      ...t.content,
      id: t.id,
      portal: t.portal,
      draft: t.draft ?? null,
    })),
    releases: releases.map((r) => ({
      version: r.version,
      status: r.status,
      publishAt: r.publish_at,
      tourIds: r.content.tourIds ?? [],
    })),
  };
}

function reportTours(saved, captures) {
  const known = (portal, path, device) => {
    const boxes = captures[portal]?.pages[path]?.[device]?.en;
    return (
      (boxes &&
        Object.fromEntries(
          Object.entries(boxes).map(([name, box]) => [
            name,
            box ? (box[4] ?? 1) : 0,
          ]),
        )) ??
      null
    );
  };
  let hurt = 0;
  for (const tour of saved.tours) {
    const versions = [
      [tour, ''],
      ...(tour.draft
        ? [[{ ...tour.draft, portal: tour.portal }, ' (unsent changes)']]
        : []),
    ];
    for (const [version, which] of versions) {
      const { lost } = tourHealth(version, known);
      if (!lost.length) continue;
      hurt += 1;
      const now = new Date();
      const live = saved.releases
        .filter(
          (r) =>
            r.tourIds.includes(tour.id) &&
            effectiveStatus(r, now) === 'published',
        )
        .map((r) => r.version);
      console.log(
        `\n  ${tour.name || 'A tour without a name'}${which}: ${tour.portal}${live.length ? `, people have it now (${live.join(', ')})` : ''}`,
      );
      for (const i of lost) {
        const step = version.steps[i];
        const maybe =
          step.anchor &&
          likelyMatch(
            nameNow(step.anchor),
            known(tour.portal, step.path, 'desktop') ?? {},
          );
        console.log(
          `    step ${i + 1}, ${step.path}: "${step.anchor}" is gone${maybe ? `, perhaps "${maybe}" now` : ''}. People ${step.optional ? 'skip it' : 'see it in the middle of the page'}.`,
        );
      }
    }
  }
  console.log(
    hurt
      ? `\n${hurt} of ${saved.tours.length} tours lost a place. A part with a new name belongs in "renamed" of its portal's file; anything else is repaired in the studio.`
      : `\nAll ${saved.tours.length} saved tours still find their places.`,
  );
  return hurt;
}

/* All of them ----------------------------------------------------------------------------------------------------- */

const jobs = EVERY_PORTAL.filter(
  (p) => !wanted.portal || wanted.portal.includes(p.portal),
).flatMap((p) =>
  p.pages
    .filter(
      (page) =>
        page.preview && (!wanted.page || wanted.page.includes(page.path)),
    )
    .flatMap((page) =>
      Object.keys(SCREENS)
        .filter((d) => !wanted.device || wanted.device.includes(d))
        .map((device) => ({
          portal: p.portal,
          path: page.path,
          sample: page.preview,
          device,
          clock: page.clock === true,
        })),
    ),
);
if (!jobs.length) {
  console.error('No page matches.');
  process.exit(2);
}
mkdirSync(DIR, { recursive: true });
const before = Object.fromEntries(
  EVERY_PORTAL.map((p) => [p.portal, readCaptures(p.portal)]),
);
const after = structuredClone(before);
const troubles = [];
/** Parts with neither a name in their portal's file nor a label of their own. */
const unnamed = new Map();
let stale = 0;

const started = Date.now();
const browser = await chromium.launch({
  args: ['--font-render-hinting=none', '--disable-lcd-text'],
});
const queue = [...jobs];
await Promise.all(
  Array.from(
    { length: Math.max(1, Math.min(6, Number(opt.jobs) || 3)) },
    async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const where = `${job.portal} ${job.path} ${job.device}`;
        try {
          const got = await shoot(browser, job);
          const was = before[job.portal].pages[job.path]?.[job.device];
          const changes = [];
          const lost = Object.keys(was?.en ?? {}).filter(
            (n) => !(n in got.entry.en),
          );
          const met = Object.keys(got.entry.en).filter(
            (n) => was && !(n in was.en),
          );
          if (lost.length) changes.push(`gone: ${lost.join(', ')}`);
          if (met.length) changes.push(`new: ${met.join(', ')}`);
          let most = was ? 0 : 1;
          for (const { name, data } of got.files) {
            const old = join(DIR, name);
            most = Math.max(
              most,
              existsSync(old) ? await difference(readFileSync(old), data) : 1,
            );
          }
          const nameless = Object.keys(got.entry.en).filter(
            (name) => !PLACES[name] && !got.entry.said?.[name],
          );
          if (nameless.length)
            unnamed.set(job.portal, [
              ...(unnamed.get(job.portal) ?? []),
              ...nameless,
            ]);
          if (most > SAME_LOOK)
            changes.push(
              was
                ? `looks different (${Math.round(most * 100)} %)`
                : 'captured for the first time',
            );
          // By name and place it is the same page: at another hour it only shows other work.
          const onlyTheHour =
            job.clock && changes.length === 1 && was && most > SAME_LOOK;
          if (onlyTheHour) changes[0] += ', which may be the hour of the day';
          if (changes.length && !onlyTheHour) stale += 1;
          if (command === 'capture')
            for (const { name, data } of got.files)
              writeFileSync(join(DIR, name), data);
          (after[job.portal].pages[job.path] ??= {})[job.device] = got.entry;
          console.log(
            `${changes.length ? '~' : ' '} ${where.padEnd(44)} ${String(Object.keys(got.entry.en).length).padStart(2)} parts  ${changes.join('; ') || 'same'}`,
          );
        } catch (error) {
          troubles.push(`${where}: ${String(error.message).split('\n')[0]}`);
          console.log(
            `! ${where.padEnd(44)} ${String(error.message).split('\n')[0]}`,
          );
        }
      }
    },
  ),
);
await browser.close();
for (const [portal, names] of unnamed)
  troubles.push(
    `${portal}: give a name to ${[...new Set(names)].join(', ')} ("places" in its file), or put an aria-label on it`,
  );

for (const { portal, pages } of EVERY_PORTAL) {
  if (!jobs.some((j) => j.portal === portal)) continue;
  for (const page of pages) {
    const now = after[portal].pages[page.path];
    if (!now || !jobs.some((j) => j.portal === portal && j.path === page.path))
      continue;
    const gone = page.keeps.filter((name) => !seenOn(now).has(name));
    if (gone.length)
      troubles.push(
        `${portal} ${page.path}: promised ${gone.join(', ')}, and ${gone.length > 1 ? 'they are' : 'it is'} not on the page`,
      );
  }
  if (command === 'capture') {
    // Pages in the order of the portal's file, so a page that is captured again changes only its own lines.
    after[portal].pages = Object.fromEntries(
      pages.flatMap((p) =>
        after[portal].pages[p.path]
          ? [[p.path, after[portal].pages[p.path]]]
          : [],
      ),
    );
    for (const page of Object.values(after[portal].pages))
      for (const device of Object.keys(SCREENS))
        if (page[device]) {
          const entry = page[device];
          delete page[device];
          page[device] = entry;
        }
    // The way the repository formats JSON, so the next one to touch it changes nothing by accident.
    writeFileSync(
      fileOf(portal),
      await format(JSON.stringify(after[portal]), {
        ...(await resolveConfig(fileOf(portal))),
        parser: 'json',
      }),
    );
  }
  const everything = new Set(
    Object.values(after[portal].pages).flatMap((p) => [...namesOn(p)]),
  );
  for (const [old, now] of Object.entries(
    EVERY_PORTAL.find((p) => p.portal === portal).renamed,
  ))
    if (!everything.has(nameNow(old)))
      troubles.push(
        `${portal}: "${old}" was renamed to "${now}", which is on no page`,
      );
}

console.log(
  `\n${jobs.length} captures of ${jobs.length / (wanted.device?.length === 1 ? 1 : 2)} pages in ${Math.round((Date.now() - started) / 1000)} s.`,
);
let hurt = 0;
try {
  const saved = await savedTours();
  if (saved) hurt = reportTours(saved, after);
  else
    console.log(
      'Saved tours were not checked: no local database, and no --tours file.',
    );
} catch (error) {
  console.log(`Saved tours were not checked: ${error.message}`);
}
if (command === 'check' && stale)
  console.log(
    `\n${stale} captures are out of date. Run: npm run tours:capture`,
  );
if (troubles.length)
  console.log(`\nTo fix:\n${troubles.map((t) => `  ${t}`).join('\n')}`);
process.exitCode =
  troubles.length || hurt || (command === 'check' && stale) ? 1 : 0;
