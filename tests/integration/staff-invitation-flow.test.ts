import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadActorRows } from '../../lib/auth/actor';
import { testStaffDisplayName } from '../helpers/staff-display-name';
import {
  admin,
  anonClient,
  loadEnv,
  sql,
  twoWorkspaceFixture,
} from './harness';

const db = sql();
let sessionClientOverride: (() => ReturnType<typeof anonClient>) | null = null;

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../lib/supabase/server', async () => ({
  createSessionClient: async () =>
    sessionClientOverride
      ? sessionClientOverride()
      : (await import('./harness')).anonClient(),
}));

let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>;

beforeAll(async () => {
  process.env.APP_ORIGIN ??= 'http://localhost:3104';
  loadEnv();
  f = await twoWorkspaceFixture();
  sessionClientOverride = () => f.po.client;
});

afterAll(async () => {
  sessionClientOverride = null;
  await db.end();
});

function mailpitUrl(pathname: string) {
  const url = new URL(pathname, loadEnv().apiUrl);
  url.port = String(Number(url.port) + 3);
  return url;
}

type MailSummary = { ID: string };
type MailMessage = {
  Subject: string;
  From: { Address: string };
  To: Array<{ Address: string }>;
  HTML: string;
};

async function messagesFor(email: string): Promise<MailSummary[]> {
  const url = mailpitUrl('/api/v1/search');
  url.searchParams.set('query', `to:"${email}"`);
  const response = await fetch(url);
  if (!response.ok) throw new Error('Mailpit search failed');
  return (
    ((await response.json()) as { messages?: MailSummary[] }).messages ?? []
  );
}

async function waitForMessages(email: string, count: number) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const messages = await messagesFor(email);
    if (messages.length >= count) return messages;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(
    `Mailpit did not receive ${count} messages for synthetic recipient`,
  );
}

async function readMessage(id: string): Promise<MailMessage> {
  const response = await fetch(mailpitUrl(`/api/v1/message/${id}`));
  if (!response.ok) throw new Error('Mailpit message read failed');
  return (await response.json()) as MailMessage;
}

async function clearPriorSyntheticRecoveryUser() {
  const [prior] = await db<{ id: string }[]>`
    select id from auth.users where lower(email) = 'staff-reset@example.test' limit 1
  `;
  if (!prior) return;
  const removed = await admin().auth.admin.deleteUser(prior.id);
  if (removed.error)
    throw new Error('Could not clear prior synthetic test user');
}

async function expectDeliveredLink(
  email: string,
  count: number,
  type: 'invite' | 'recovery',
  locale: 'en' | 'ar',
  subject: string | null,
) {
  const summaries = await waitForMessages(email, count);
  const message = await readMessage(summaries[summaries.length - 1]!.ID);
  if (subject) expect(message.Subject).toBe(subject);
  else expect(message.Subject).toMatch(/[\u0600-\u06ff]/);
  expect(message.To.map((recipient) => recipient.Address)).toContain(email);
  expect(message.From.Address).toBe('noreply@example.test');
  if (locale === 'ar') {
    expect(message.HTML).toContain('lang="ar"');
    expect(message.HTML).toContain('dir="rtl"');
  } else {
    expect(message.HTML).toContain('lang="en"');
    expect(message.HTML).toContain('dir="ltr"');
  }
  const match = /href="([^"]*\/auth\/confirm\?[^\"]+)"/i.exec(message.HTML);
  expect(match?.[1]).toBeTruthy();
  const link = new URL(match![1]!.replaceAll('&amp;', '&'));
  expect(link.origin).toBe(process.env.APP_ORIGIN ?? 'http://localhost:3104');
  expect(link.pathname).toBe('/auth/confirm');
  expect(link.searchParams.get('type')).toBe(type);
  expect(link.searchParams.get('locale')).toBe(locale);
  expect(link.searchParams.get('token_hash')).toBeTruthy();
  return link;
}

async function verifyAndSetPassword(
  link: URL,
  email: string,
  role: string,
  userId: string,
) {
  const { GET } = await import('../../app/auth/confirm/route');
  const handoff = await GET({ nextUrl: link } as never);
  expect(handoff.status).toBe(307);
  expect(handoff.headers.get('cache-control')).toBe('private, no-store');
  expect(handoff.headers.get('referrer-policy')).toBe('no-referrer');
  const destination = new URL(handoff.headers.get('location')!);
  expect(destination.pathname).toBe('/auth/recovery');

  const client = anonClient();
  sessionClientOverride = () => client;
  try {
    const { verifyRecovery, setNewPassword } =
      await import('../../app/auth/recovery/actions');
    const form = new FormData();
    form.set('token_hash', link.searchParams.get('token_hash')!);
    form.set('type', link.searchParams.get('type')!);
    expect(await verifyRecovery(null, form)).toEqual({ status: 'ok' });
    const password = `Staff-${randomUUID()}-aA1!`;
    const passwordForm = new FormData();
    passwordForm.set('password', password);
    passwordForm.set('confirm', password);
    await expect(setNewPassword(null, passwordForm)).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    const login = anonClient();
    const signedIn = await login.auth.signInWithPassword({ email, password });
    expect(signedIn.error).toBeNull();
    expect(await loadActorRows(login, userId)).toMatchObject({ userId, role });
  } finally {
    sessionClientOverride = () => f.po.client;
  }
}

describe('staff invitation and recovery delivery', () => {
  it.each([
    ['en', 'Activate your LIFTER staff account'],
    ['ar', null],
  ] as const)(
    '%s invitation, resend, activation and recovery',
    async (locale, inviteSubject) => {
      const email =
        locale === 'en'
          ? 'staff-reset@example.test'
          : `s97-ar-${randomUUID()}@example.test`;
      if (locale === 'en') await clearPriorSyntheticRecoveryUser();
      const { provisionStaffAction, resendStaffSetupEmailAction } =
        await import('../../app/(app)/(gated)/team/po-actions');
      const provisioned = await provisionStaffAction({
        idempotencyKey: randomUUID(),
        name: testStaffDisplayName(),
        email,
        role: 'workspace_owner',
        workspaceIds: [f.wsA.id],
        locale,
      });
      if (!provisioned.ok)
        throw new Error(
          `Synthetic staff provisioning failed: ${provisioned.code}`,
        );
      const invite = await expectDeliveredLink(
        email,
        1,
        'invite',
        locale,
        inviteSubject,
      );

      expect(await resendStaffSetupEmailAction(provisioned.userId)).toEqual({
        ok: true,
      });
      const resentInvite = await expectDeliveredLink(
        email,
        2,
        'invite',
        locale,
        inviteSubject,
      );
      await verifyAndSetPassword(
        resentInvite,
        email,
        'workspace_owner',
        provisioned.userId,
      );

      const { requestStaffReset } = await import('../../app/login/actions');
      const resetForm = new FormData();
      resetForm.set('email', email);
      resetForm.set('locale', locale);
      expect((await requestStaffReset(null, resetForm)).status).toBe('ok');
      const recoverySubject =
        locale === 'ar' ? null : 'Reset your LIFTER password';
      const recovery = await expectDeliveredLink(
        email,
        3,
        'recovery',
        locale,
        recoverySubject,
      );
      expect(recovery.searchParams.get('flow')).toBeNull();
      expect(invite.searchParams.get('type')).toBe('invite');
    },
  );
});
