import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadActorRows } from '../../lib/auth/actor';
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
vi.mock('../../lib/supabase/server', async () => ({
  createSessionClient: async () =>
    sessionClientOverride
      ? sessionClientOverride()
      : (await import('./harness')).anonClient(),
}));

let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>;

beforeAll(async () => {
  loadEnv();
  f = await twoWorkspaceFixture();
});

afterAll(async () => {
  await db.end();
});

async function provisionInvitedStaff(
  role: 'workspace_owner' | 'trainer' | 'sales',
) {
  const key = randomUUID();
  const email = `invite-${role}-${randomUUID()}@example.test`;
  const name = `Invited ${role.replace('_', ' ')}`;
  const salary =
    role === 'workspace_owner'
      ? null
      : {
          amountMinor: '1200000',
          currency: 'EGP',
          market: 'Egypt',
          effectiveMonth: '2026-12-01',
        };
  const claim = await f.po.client.rpc('po_claim_staff_provision', {
    p_idempotency_key: key,
    p_name: name,
    p_email: email,
    p_role: role,
    p_workspace_ids: [f.wsA.id],
    p_salary: salary,
  });
  expect(claim.error).toBeNull();

  const created = await admin().auth.admin.createUser({
    email,
    email_confirm: false,
    user_metadata: { display_name: name, po_provision_key: key, locale: 'en' },
  });
  expect(created.error).toBeNull();
  const userId = created.data.user!.id;

  const provisioned = await f.po.client.rpc('po_provision_staff', {
    p_user_id: userId,
    p_name: name,
    p_email: email,
    p_role: role,
    p_workspace_ids: [f.wsA.id],
    p_salary: salary,
    p_idempotency_key: key,
  });
  expect(provisioned.error).toBeNull();
  expect(provisioned.data).toMatchObject({ status: 'ok', user_id: userId });

  return { userId, email };
}

describe('staff invitation & activation flow', () => {
  it.each(['workspace_owner', 'trainer', 'sales'] as const)(
    'completes invitation, scanner-safe verification, password setup, and login for %s',
    async (role) => {
      const { userId, email } = await provisionInvitedStaff(role);
      const generated = await admin().auth.admin.generateLink({
        type: 'recovery',
        email,
      });
      expect(generated.error).toBeNull();
      const tokenHash = generated.data.properties!.hashed_token;
      expect(tokenHash).toBeTruthy();

      // GET/HEAD on /auth/confirm and /auth/callback must forward without consuming the token.
      const { GET: confirmGet } = await import('../../app/auth/confirm/route');
      const { GET: callbackGet } =
        await import('../../app/auth/callback/route');
      for (const handler of [confirmGet, callbackGet]) {
        const res = await handler({
          nextUrl: new URL(
            `https://lifterclub.io/auth/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=recovery&flow=staff&locale=en`,
          ),
        } as never);
        expect(res.status).toBe(307);
        expect(res.headers.get('cache-control')).toBe('private, no-store');
        expect(res.headers.get('referrer-policy')).toBe('no-referrer');
        const loc = new URL(res.headers.get('location')!);
        expect(loc.pathname).toBe('/auth/recovery');
        expect(loc.searchParams.get('token_hash')).toBe(tokenHash);
      }

      const client = anonClient();
      sessionClientOverride = () => client;
      try {
        const { verifyRecovery, setNewPassword } =
          await import('../../app/auth/recovery/actions');

        const verifyForm = new FormData();
        verifyForm.set('token_hash', tokenHash);
        verifyForm.set('type', 'recovery');
        expect(await verifyRecovery(null, verifyForm)).toEqual({
          status: 'ok',
        });

        // Previously used single-use token must be rejected on replay.
        expect(await verifyRecovery(null, verifyForm)).toEqual({
          status: 'invalid_link',
        });

        const password = `StaffPass-${randomUUID()}-aA1!`;
        const pwForm = new FormData();
        pwForm.set('password', password);
        pwForm.set('confirm', password);
        await expect(setNewPassword(null, pwForm)).rejects.toThrow(
          'NEXT_REDIRECT',
        );

        // Staff account is now confirmed and can sign in with the new password.
        const loginClient = anonClient();
        const signedIn = await loginClient.auth.signInWithPassword({
          email,
          password,
        });
        expect(signedIn.error).toBeNull();
        expect(signedIn.data.user?.email_confirmed_at).toBeTruthy();

        const actor = await loadActorRows(loginClient, userId);
        expect(actor).toEqual({
          userId,
          role,
          activeWorkspaceIds: [f.wsA.id],
        });
      } finally {
        sessionClientOverride = null;
      }
    },
  );

  it('supports invite-type OTP tokens and rejects invalid types', async () => {
    const { email } = await provisionInvitedStaff('trainer');
    const generated = await admin().auth.admin.generateLink({
      type: 'invite',
      email,
    });
    expect(generated.error).toBeNull();
    const tokenHash = generated.data.properties!.hashed_token;

    const client = anonClient();
    sessionClientOverride = () => client;
    try {
      const { verifyRecovery } =
        await import('../../app/auth/recovery/actions');

      const badType = new FormData();
      badType.set('token_hash', tokenHash);
      badType.set('type', 'magiclink');
      expect(await verifyRecovery(null, badType)).toEqual({
        status: 'invalid_link',
      });

      const validInvite = new FormData();
      validInvite.set('token_hash', tokenHash);
      validInvite.set('type', 'invite');
      expect(await verifyRecovery(null, validInvite)).toEqual({ status: 'ok' });
    } finally {
      sessionClientOverride = null;
    }
  });

  it('establishes a recovery session from implicit hash tokens and rejects password-login tokens', async () => {
    const { email } = await provisionInvitedStaff('sales');
    const generated = await admin().auth.admin.generateLink({
      type: 'recovery',
      email,
    });
    const verified = await anonClient().auth.verifyOtp({
      type: 'recovery',
      token_hash: generated.data.properties!.hashed_token,
    });
    expect(verified.error).toBeNull();
    const { access_token, refresh_token } = verified.data.session!;

    const client = anonClient();
    sessionClientOverride = () => client;
    try {
      const { establishRecoverySession } =
        await import('../../app/auth/recovery/actions');
      expect(
        await establishRecoverySession(access_token, refresh_token),
      ).toEqual({ status: 'ok' });

      // A normal password session must NOT be accepted as a recovery session.
      const pwSession = await f.po.client.auth.getSession();
      expect(
        await establishRecoverySession(
          pwSession.data.session!.access_token,
          pwSession.data.session!.refresh_token,
        ),
      ).toEqual({ status: 'invalid_link' });
    } finally {
      sessionClientOverride = null;
    }
  });

  it('rejects expired recovery links', async () => {
    const { userId, email } = await provisionInvitedStaff('trainer');
    const generated = await admin().auth.admin.generateLink({
      type: 'recovery',
      email,
    });
    expect(generated.error).toBeNull();
    const tokenHash = generated.data.properties!.hashed_token;

    // Backdate recovery_sent_at and the one-time token past the 60-minute otp_expiry window.
    await db`
      update auth.users
      set recovery_sent_at = now() - interval '2 hours'
      where id = ${userId}
    `;
    await db`
      update auth.one_time_tokens
      set created_at = now() - interval '2 hours',
          updated_at = now() - interval '2 hours'
      where user_id = ${userId} and token_type = 'recovery_token'
    `;

    const client = anonClient();
    sessionClientOverride = () => client;
    try {
      const { verifyRecovery } =
        await import('../../app/auth/recovery/actions');
      const form = new FormData();
      form.set('token_hash', tokenHash);
      form.set('type', 'recovery');
      expect(await verifyRecovery(null, form)).toEqual({
        status: 'invalid_link',
      });
    } finally {
      sessionClientOverride = null;
    }
  });

  it('delivers actual branded emails to local Mailpit and completes activation without scanner consumption', async () => {
    const stack = process.env.LIFTER_SUPABASE_STACK;
    const mailpitPort = stack === 'c' ? 35424 : stack === 'd' ? 45424 : null;
    const smtpPort = stack === 'c' ? 35425 : stack === 'd' ? 45425 : null;
    if (!mailpitPort || !smtpPort) return;

    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const nodemailer = (await import('nodemailer')).default;

    const { userId, email } = await provisionInvitedStaff('trainer');
    const generated = await admin().auth.admin.generateLink({
      type: 'recovery',
      email,
    });
    expect(generated.error).toBeNull();
    const tokenHash = generated.data.properties!.hashed_token;

    const template = readFileSync(
      path.resolve(process.cwd(), 'supabase/templates/recovery.html'),
      'utf8',
    );
    const renderedHtml = template
      .replaceAll('{{ .SiteURL }}', 'https://lifterclub.io')
      .replaceAll('{{ .TokenHash }}', tokenHash);

    const smtp = nodemailer.createTransport({
      host: '127.0.0.1',
      port: smtpPort,
      secure: false,
    });
    await smtp.sendMail({
      from: 'noreply@lifterclub.io',
      to: email,
      subject: 'Reset your LIFTER password',
      html: renderedHtml,
    });

    // Fetch the delivered email from Mailpit.
    const mailpitBase = `http://127.0.0.1:${mailpitPort}`;
    let messageId: string | null = null;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const searchRes = await fetch(
        `${mailpitBase}/api/v1/search?query=${encodeURIComponent(email)}`,
      );
      if (searchRes.ok) {
        const body = (await searchRes.json()) as {
          messages?: { ID: string }[];
        };
        if (body.messages?.[0]?.ID) {
          messageId = body.messages[0].ID;
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    expect(messageId).toBeTruthy();

    const msgRes = await fetch(`${mailpitBase}/api/v1/message/${messageId}`);
    expect(msgRes.ok).toBe(true);
    const msg = (await msgRes.json()) as { HTML?: string };
    const hrefMatch =
      /href="(https:\/\/lifterclub\.io\/auth\/recovery\?[^"]+)"/i.exec(
        msg.HTML ?? '',
      );
    expect(hrefMatch?.[1]).toBeTruthy();
    const deliveredHref = hrefMatch?.[1];
    expect(deliveredHref).toBeTruthy();
    const deliveredUrl = new URL(deliveredHref!.replace(/&amp;/g, '&'));
    expect(deliveredUrl.pathname).toBe('/auth/recovery');
    expect(deliveredUrl.searchParams.get('token_hash')).toBe(tokenHash);
    expect(deliveredUrl.searchParams.get('type')).toBe('recovery');

    // Verify that the delivered link works via POST after any GET/HEAD pre-fetch.
    const recoveryClient = anonClient();
    sessionClientOverride = () => recoveryClient;
    try {
      const { verifyRecovery, setNewPassword } =
        await import('../../app/auth/recovery/actions');
      const form = new FormData();
      form.set('token_hash', deliveredUrl.searchParams.get('token_hash')!);
      form.set('type', deliveredUrl.searchParams.get('type')!);
      expect(await verifyRecovery(null, form)).toEqual({ status: 'ok' });

      const password = `Delivered-${randomUUID()}-aA1!`;
      const pwForm = new FormData();
      pwForm.set('password', password);
      pwForm.set('confirm', password);
      await expect(setNewPassword(null, pwForm)).rejects.toThrow(
        'NEXT_REDIRECT',
      );

      const loginClient = anonClient();
      const signedIn = await loginClient.auth.signInWithPassword({
        email,
        password,
      });
      expect(signedIn.error).toBeNull();
      expect(await loadActorRows(loginClient, userId)).toEqual({
        userId,
        role: 'trainer',
        activeWorkspaceIds: [f.wsA.id],
      });
    } finally {
      sessionClientOverride = null;
    }
  });
});
