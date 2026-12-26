import { currentTermsPolicyVersion } from '../integration/terms-policy-fixture';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import type { JSONValue } from 'postgres';
import { sql } from '../integration/harness';
import { clientContext } from '../integration/client-accounts-fixture';
import { graph } from '../integration/registration-approval-fixture';
import { getMessages } from '../../lib/i18n';
import { cairoCurrentMonth } from '../../lib/workforce/report';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { WORKFORCE_DISPUTE_REASON_LABELS } from '../../components/workforce/WorkforceLedgerDisputeEntry';
import { settleAnimations } from './settle-animations';

const origin = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000';
test.use({ reducedMotion: 'reduce' });
const locales = ['en', 'ar'] as const;
const themes = ['light', 'dark'] as const;
const viewports = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

type Locale = (typeof locales)[number];
type Theme = (typeof themes)[number];
type Viewport = keyof typeof viewports;

function screenshotsDir(): string {
  const custom = process.env.LIFTER_SCREENSHOT_DIR;
  if (custom) {
    mkdirSync(custom, { recursive: true });
    return custom;
  }
  const dir = join(tmpdir(), 'lifter-workforce-checkins');
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function signIn(
  context: BrowserContext,
  identity: {
    auth: {
      getSession: () => Promise<{
        data: {
          session: { access_token: string; refresh_token: string } | null;
        };
      }>;
    };
  },
) {
  const { data } = await identity.auth.getSession();
  if (!data.session) throw new Error('synthetic UI session missing');
  const cookies: Array<{
    name: string;
    value: string;
    options?: Record<string, unknown>;
  }> = [];
  const client = createServerClient(
    process.env.API_URL || process.env.SUPABASE_URL || '',
    process.env.ANON_KEY || process.env.SUPABASE_ANON_KEY || '',
    {
      cookies: {
        getAll: () => [],
        setAll: (values) => {
          cookies.push(...values);
        },
      },
    },
  );
  const installed = await client.auth.setSession(data.session);
  if (installed.error) throw new Error('could not install synthetic session');
  const now = Math.floor(Date.now() / 1000);
  await context.clearCookies({ name: /^sb-/ });
  await context.addCookies(
    cookies.map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      url: origin,
      expires:
        typeof cookie.options?.maxAge === 'number'
          ? now + Math.floor(cookie.options.maxAge)
          : now + 3600,
      httpOnly: cookie.options?.httpOnly === true,
      sameSite:
        cookie.options?.sameSite === 'strict'
          ? ('Strict' as const)
          : cookie.options?.sameSite === 'none'
            ? ('None' as const)
            : ('Lax' as const),
    })),
  );
}

const definition = {
  questions: [
    {
      id: 'workoutAdherence',
      sectionId: 'checkin',
      type: 'number',
      required: false,
      validation: { min: 0, max: 10, step: 1 },
    },
    {
      id: 'dietAdherence',
      sectionId: 'checkin',
      type: 'number',
      required: false,
      validation: { min: 0, max: 10, step: 1 },
    },
  ],
};

async function seedCheckinFixture() {
  const f = await clientContext();
  const db = sql();
  try {
    const res = await db.begin(async (tx) => {
      await tx`set transaction isolation level repeatable read`;
      // Keep this fixture's published terms version current through its form
      // version insert. Other e2e workers share the global policy table.
      await tx`lock table app_private.terms_policy_versions in share mode`;
      const ids = await graph(tx, f);
      const [clock] = await tx`
        select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today
      `;
      const today = clock!.today as string;
      await tx`insert into public.subscription_activations(
        workspace_id,subscription_id,activated_at,delivery_event_id,activation_source
      ) values(
        ${f.wsA.id},${ids.subscription},
        ((${today}::date - 7)::timestamp + interval '9 hours') at time zone 'Africa/Cairo',
        ${randomUUID()},'po_override'
      )`;

      const terms = await currentTermsPolicyVersion(tx);
      const formId = randomUUID();
      await tx`insert into public.forms(id,workspace_id,name)
        values(${formId},${f.wsA.id},'P7 e2e synthetic check-in')`;
      await tx`insert into public.form_versions(
        workspace_id,form_id,version_number,terms_policy_version,definition,status
      ) values(${f.wsA.id},${formId},1,${terms},${tx.json(definition as JSONValue)},'published')`;

      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.trainerA.userId, role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      await tx`select public.configure_weekly_checkin_form(${f.wsA.id},${formId},1)`;
      await tx`reset role`;

      await tx`select app_private.f23_weekly_checkin_run(${today}::date)`;
      const [assignment] = await tx`
        select id from public.form_assignments
        where workspace_id=${f.wsA.id} and client_id=${ids.client}
          and form_id=${formId} and occurrence_key=${'weekly_checkin:' + today}
      `;
      if (!assignment) {
        throw new Error('Synthetic form assignment was not generated');
      }
      const assignmentId = assignment.id as string;
      await tx`insert into public.form_answer_revisions(workspace_id,assignment_id,revision,answer_values)
        values
          (${f.wsA.id},${assignmentId},1,${tx.json({ workoutAdherence: 8, dietAdherence: 5 })})`;
      await tx`insert into app_private.form_submissions(workspace_id,assignment_id,revision,submitted_at)
        values(${f.wsA.id},${assignmentId},1,clock_timestamp() - interval '26 hours')`;

      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      await tx`select public.assign_client_responsible_trainer(${f.wsA.id},${ids.client},${f.trainerA.userId})`;
      await tx`reset role`;

      return { f, assignmentId, client: ids.client };
    });
    return res;
  } finally {
    await db.end();
  }
}

async function seedOpenDispute(
  f: Awaited<ReturnType<typeof clientContext>>,
  assignmentId: string,
) {
  const db = sql();
  const key = randomUUID();
  try {
    const [row] = await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into app_private.workforce_checkin_transitions(
        workspace_id,assignment_id,status,occurred_at
      ) values(
        ${f.wsA.id},${assignmentId},'Late',clock_timestamp()-interval '1 hour'
      )`;
      await tx`insert into public.p7_adjustment_entries(
        workspace_id,staff_user_id,points,effective_month,source_key,source_hash,reason_code
      ) values(
        ${f.wsA.id},${f.trainerA.userId},-0.50,
        date_trunc('month',clock_timestamp())::date,${assignmentId},${'a'.repeat(64)},'checkin_delay'
      )`;
      await tx`set local session_replication_role = origin`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      const opened = await tx`select public.open_workforce_checkin_dispute(
        ${f.wsA.id},${assignmentId},'follow_up_not_recorded',${key}::uuid
      ) as result`;
      await tx`reset role`;
      return opened;
    });
    const opened = row?.result as
      { status?: string; dispute_id?: string } | undefined;
    if (opened?.status !== 'ok' || !opened.dispute_id) {
      throw new Error(
        'Could not seed an open check-in dispute for the UI gate',
      );
    }
    return opened.dispute_id;
  } finally {
    await db.end();
  }
}

async function setPreferences(
  context: BrowserContext,
  locale: Locale,
  theme: Theme,
) {
  await context.addCookies([
    { name: LOCALE_COOKIE, value: locale, url: origin },
    { name: THEME_COOKIE, value: theme, url: origin },
  ]);
}

async function axeClean(page: Page) {
  await settleAnimations(page);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    results.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    ),
  ).toEqual([]);
  return results;
}

test.describe('P7 T006 Trainer Weekly Check-ins UI', () => {
  test('Trainer follow-up happy path and Sales denial', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const { f, assignmentId } = await seedCheckinFixture();

    // 1. Trainer A logs in and visits check-ins page
    await signIn(context, f.trainerA.client);
    await setPreferences(context, 'en', 'light');

    const checkinsUrl = `/workforce/check-ins?workspace=${encodeURIComponent(f.wsA.id)}`;
    await page.goto(checkinsUrl);

    const enMessages = getMessages('en');
    await expect(
      page.getByRole('heading', {
        name: enMessages['workforce.checkin.title'],
      }),
    ).toBeVisible();

    // Verify client row and status
    const row = page.getByTestId(`checkin-row-${assignmentId}`);
    await expect(row).toBeVisible();
    await expect(
      row.getByText(enMessages['workforce.checkin.formStatus.submitted'], {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      row.getByText(enMessages['workforce.checkin.followStatus.late'], {
        exact: true,
      }),
    ).toBeVisible();

    // Verify late warning is displayed since submission was 26 hours ago
    await expect(page.getByTestId('late-warning')).toBeVisible();

    // Click "Mark followed up"
    const markBtn = row.getByRole('button', {
      name: enMessages['workforce.checkin.followUp.action'],
    });
    await expect(markBtn).toBeVisible();
    await markBtn.click();

    // Confirm dialog opens
    await expect(
      page.getByRole('heading', {
        name: enMessages['workforce.checkin.followUp.confirmTitle'],
      }),
    ).toBeVisible();

    // Confirm action
    const confirmBtn = page.getByRole('button', {
      name: enMessages['dialog.confirm'],
    });
    await confirmBtn.click();

    // Success toast appears
    await expect(
      page.getByText(enMessages['workforce.checkin.followUp.success']),
    ).toBeVisible();

    await page.getByRole('tab', { name: /Reviewed \(/ }).click();

    // Row updates to "Followed up" badge
    await expect(
      row.getByText(enMessages['workforce.checkin.followStatus.followedUp'], {
        exact: true,
      }),
    ).toBeVisible();

    // 2. Sales A logs in and visits check-ins page -> Access denied without disclosure
    await signIn(context, f.salesA.client);
    await page.goto(checkinsUrl);

    // Sales sees denied message
    await expect(
      page.getByText(enMessages['workforce.checkin.denied']),
    ).toBeVisible();

    // Data table is NOT disclosed
    await expect(page.locator('table')).not.toBeVisible();
    await expect(page.getByTestId('followup-disputes')).toHaveCount(0);
    await expect(
      page.getByRole('button', {
        name: enMessages['workforce.checkin.followUp.action'],
      }),
    ).not.toBeVisible();
  });

  test('PO validates and resolves an additional-penalty dispute', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const { f, assignmentId } = await seedCheckinFixture();
    const disputeId = await seedOpenDispute(f, assignmentId);
    await signIn(context, f.po.client);
    await setPreferences(context, 'en', 'light');
    await page.goto(
      `/workforce/check-ins?workspace=${encodeURIComponent(f.wsA.id)}`,
    );

    await page.getByTestId(`resolve-dispute-${disputeId}`).click();
    const messages = getMessages('en');
    const additionalPenalty = page
      .getByLabel(
        messages['workforce.checkin.dispute.resolve.additionalPenalty'],
        { exact: true },
      )
      .first();
    await additionalPenalty.check();
    const amount = page.getByTestId('dispute-additional-amount');
    await amount.fill('0');
    const resolveDialog = page.getByRole('dialog').filter({
      hasText: messages['workforce.checkin.dispute.resolve.confirmTitle'],
    });
    const confirm = resolveDialog.getByTestId('dialog-confirm');
    await expect(confirm).toBeDisabled();
    await amount.fill('1.2');
    await expect(confirm).toBeEnabled();
    await axeClean(page);
    await confirm.click();
    await expect(
      page.getByText(messages['workforce.checkin.dispute.resolve.success']),
    ).toBeVisible();
  });

  test('Screenshot and Axe matrix across {AR, EN} x {light, dark} x {mobile, desktop}', async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    const { f, assignmentId } = await seedCheckinFixture();
    const disputeId = await seedOpenDispute(f, assignmentId);
    const dir = screenshotsDir();

    // The matrix exercises the PO-only dispute projection.
    await signIn(context, f.po.client);

    for (const locale of locales) {
      for (const theme of themes) {
        for (const [vpName, vp] of Object.entries(viewports) as [
          Viewport,
          (typeof viewports)[Viewport],
        ][]) {
          await page.setViewportSize(vp);
          await setPreferences(context, locale, theme);

          const checkinsUrl = `/workforce/check-ins?workspace=${encodeURIComponent(f.wsA.id)}`;
          await page.goto(checkinsUrl);

          const messages = getMessages(locale);
          await expect(
            page.getByRole('heading', {
              name: messages['workforce.checkin.title'],
            }),
          ).toBeVisible();
          const disputeRow = page
            .getByRole('region', {
              name: messages['workforce.checkin.dispute.resolveTitle'],
            })
            .getByTestId(`followup-dispute-${disputeId}`);
          await expect(disputeRow).toBeVisible();
          await expect(
            disputeRow.getByText(
              messages[
                'workforce.checkin.dispute.reason.follow_up_not_recorded'
              ],
            ),
          ).toBeVisible();
          await expect(disputeRow).not.toContainText(
            /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/i,
          );
          await expect(disputeRow).not.toContainText(/follow_up_not_recorded/i);
          await expect(disputeRow).not.toContainText(/\bopen\b|\bresolved\b/i);
          const checkinRow = page
            .getByRole('list', {
              name: messages['s93.checkins.resultLabel'],
            })
            .getByTestId(`checkin-row-${assignmentId}`);
          await expect(checkinRow).not.toContainText(f.trainerA.userId);
          await expect(
            disputeRow.getByTestId(`resolve-dispute-${disputeId}`),
          ).toBeVisible();

          // Axe accessibility check
          const axe = await axeClean(page);
          expect(axe.violations).toEqual([]);
          writeFileSync(
            join(dir, `checkins-${locale}-${theme}-${vpName}-axe.json`),
            JSON.stringify(
              { violations: axe.violations.length, passes: axe.passes.length },
              null,
              2,
            ),
          );

          // Take screenshot
          const shotPath = join(
            dir,
            `workforce-checkins-${locale}-${theme}-${vpName}.png`,
          );
          await page.screenshot({ path: shotPath, fullPage: true });
        }
      }
    }
  });
});

test('T037 opens a dispute from the PO ledger row across EN/AR, light/dark, and mobile/desktop', async ({
  page,
  context,
}) => {
  test.setTimeout(240_000);
  const { f, assignmentId } = await seedCheckinFixture();
  const db = sql();
  try {
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into app_private.workforce_checkin_transitions(
        workspace_id,assignment_id,status,occurred_at
      ) values(${f.wsA.id},${assignmentId},'Late',clock_timestamp()-interval '1 hour')`;
      await tx`insert into public.p7_adjustment_entries(
        workspace_id,staff_user_id,points,effective_month,source_key,source_hash,reason_code
      ) values(
        ${f.wsA.id},${f.trainerA.userId},-0.50,
        date_trunc('month',clock_timestamp() at time zone 'Africa/Cairo')::date,
        ${assignmentId},${'a'.repeat(64)},'checkin_delay'
      )`;
      await tx`set local session_replication_role = origin`;
    });
  } finally {
    await db.end();
  }

  const workspaceAccess = await f.po.client
    .from('workspaces')
    .select('id')
    .eq('id', f.wsA.id)
    .maybeSingle();
  expect(workspaceAccess.error?.code ?? null).toBeNull();
  expect(workspaceAccess.data?.id).toBe(f.wsA.id);
  const reportAccess = await f.po.client.rpc('p7_workforce_report', {
    p_workspace_id: f.wsA.id,
    p_month: `${cairoCurrentMonth()}-01`,
  });
  expect(reportAccess.error?.code ?? null).toBeNull();

  const directory = screenshotsDir();
  await signIn(context, f.po.client);

  for (const locale of locales) {
    for (const theme of themes) {
      for (const [viewportName, viewport] of Object.entries(viewports) as [
        Viewport,
        (typeof viewports)[Viewport],
      ][]) {
        await page.setViewportSize(viewport);
        await setPreferences(context, locale, theme);
        const month = new Intl.DateTimeFormat('en', {
          timeZone: 'Africa/Cairo',
          year: 'numeric',
          month: '2-digit',
        })
          .formatToParts(new Date())
          .reduce(
            (result, part) =>
              part.type === 'year'
                ? { ...result, year: part.value }
                : part.type === 'month'
                  ? { ...result, month: part.value }
                  : result,
            { year: '', month: '' },
          );
        await page.goto(
          `/workforce/report?workspace=${encodeURIComponent(f.wsA.id)}&month=${month.year}-${month.month}`,
        );

        const messages = getMessages(locale);
        const ledger = page.locator('[role="region"][aria-label]').filter({
          hasText: messages['workforce.report.ledger.title'],
        });
        const row = ledger
          .getByRole('row')
          .filter({
            hasText: messages['workforce.report.ledger.category.checkinDelay'],
          })
          .filter({ hasText: '-0.50' });
        await expect(row).toBeVisible();
        if (viewportName === 'mobile') {
          const ledgerTable = ledger.locator('table').filter({
            has: page
              .getByRole('row')
              .filter({
                hasText:
                  messages['workforce.report.ledger.category.checkinDelay'],
              })
              .filter({ hasText: '-0.50' }),
          });
          await expect(ledgerTable).toHaveClass(/ledgerTable/);
          const staffCell = row.locator('[id^="ledger-staff-"]');
          await expect(staffCell).toBeVisible();
          await expect(staffCell).toHaveClass(/ledgerStaffCell/);
          const staffBox = await staffCell.boundingBox();
          expect(staffBox).not.toBeNull();
          expect(staffBox!.x).toBeGreaterThanOrEqual(0);
          expect(staffBox!.x + staffBox!.width).toBeLessThanOrEqual(
            viewport.width,
          );
        }
        await row
          .getByRole('button', {
            name: messages['workforce.report.dispute.action'],
          })
          .click();
        const disputeRow = ledger.locator('[data-testid^="dispute-row-"]');
        await expect(
          disputeRow.getByText(messages['workforce.report.dispute.hint']),
        ).toBeVisible();
        const reason = disputeRow.getByRole('combobox', {
          name: messages['workforce.report.dispute.reason'],
        });
        await reason.selectOption('follow_up_not_recorded');
        await expect(reason).toHaveValue('follow_up_not_recorded');
        const selectedReason = disputeRow.getByTestId(
          'dispute-selected-reason',
        );
        await expect(selectedReason).toBeVisible();
        await expect(selectedReason).toHaveText(
          WORKFORCE_DISPUTE_REASON_LABELS.follow_up_not_recorded[locale],
        );
        const submit = disputeRow
          .getByRole('button', {
            name: messages['workforce.report.dispute.action'],
          })
          .last();
        await expect(submit).toBeEnabled();
        await expect(submit).toHaveCSS('opacity', '1');
        await expect(row).not.toContainText('checkin_delay');
        await expect(row).not.toContainText(assignmentId);

        if (viewportName === 'mobile') {
          const submitBox = await submit.boundingBox();
          expect(submitBox).not.toBeNull();
          expect(submitBox!.x).toBeGreaterThanOrEqual(0);
          expect(submitBox!.x + submitBox!.width).toBeLessThanOrEqual(
            viewport.width,
          );

          const hint = disputeRow.getByText(
            messages['workforce.report.dispute.hint'],
          );
          const hintBox = await hint.boundingBox();
          expect(hintBox).not.toBeNull();
          expect(hintBox!.x).toBeGreaterThanOrEqual(0);
          expect(hintBox!.x + hintBox!.width).toBeLessThanOrEqual(
            viewport.width,
          );

          const reasonSelect = disputeRow.getByRole('combobox', {
            name: messages['workforce.report.dispute.reason'],
          });
          const selectBox = await reasonSelect.boundingBox();
          expect(selectBox).not.toBeNull();
          expect(selectBox!.x).toBeGreaterThanOrEqual(0);
          expect(selectBox!.x + selectBox!.width).toBeLessThanOrEqual(
            viewport.width,
          );

          // Action buttons must not be taller than touch-min (44px) by more than 1.5x (66px)
          const actionButtons = row.locator('button');
          const count = await actionButtons.count();
          for (let i = 0; i < count; i++) {
            const btnBox = await actionButtons.nth(i).boundingBox();
            if (btnBox && btnBox.height > 0) {
              expect(btnBox.height).toBeLessThanOrEqual(44 * 1.5);
            }
          }
        }

        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .include('main')
          .analyze();
        expect(
          axe.violations.filter(
            (violation) =>
              violation.impact === 'serious' || violation.impact === 'critical',
          ),
        ).toEqual([]);
        await page.screenshot({
          path: join(
            directory,
            `workforce-ledger-dispute-${locale}-${theme}-${viewportName}.png`,
          ),
          fullPage: true,
        });
      }
    }
  }

  const messages = getMessages('ar');
  const ledger = page.locator('[role="region"][aria-label]').filter({
    hasText: messages['workforce.report.ledger.title'],
  });
  const row = ledger.getByRole('row').filter({
    hasText: messages['workforce.report.ledger.category.checkinDelay'],
  });
  const disputeRow = ledger.locator('[data-testid^="dispute-row-"]');
  await disputeRow
    .getByRole('button', { name: messages['workforce.report.dispute.action'] })
    .last()
    .click();
  await expect(
    row.getByText(messages['workforce.report.dispute.success']),
  ).toBeVisible();
  const statusLink = row.getByRole('link', {
    name: messages['workforce.report.dispute.status'],
  });
  await expect(statusLink).toBeVisible();
  await expect(statusLink).toHaveAttribute(
    'href',
    `/workforce/check-ins?workspace=${f.wsA.id}`,
  );

  await signIn(context, f.salesA.client);
  await setPreferences(context, 'en', 'light');
  await page.goto(
    `/workforce/report?workspace=${encodeURIComponent(f.wsA.id)}`,
  );
  await expect(
    page.getByText(getMessages('en')['workforce.report.denied']),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: getMessages('en')['workforce.report.dispute.action'],
    }),
  ).toHaveCount(0);
});
