import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { pending } from './client-accounts-fixture';
import {
  clientContext,
  sql,
  type Context,
} from './registration-approval-payment-fixture';

const db = sql();
let f: Context;
let fixtureClientId: string;
let fixtureAuthUserId: string;
const fixtureName = `T005 priority parity ${randomUUID()}`;

beforeAll(async () => {
  f = await clientContext();
  const fixture = await db.begin((tx) => pending(tx, f, { name: fixtureName }));
  fixtureClientId = fixture.id as string;
  fixtureAuthUserId = fixture.auth_user_id as string;
});

afterAll(async () => {
  if (fixtureClientId) {
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from app_private.client_avatars where client_id=${fixtureClientId}::uuid`;
      await tx`delete from public.clients where id=${fixtureClientId}::uuid`;
      await tx`delete from auth.users where id=${fixtureAuthUserId}::uuid`;
      await tx`update public.registration_links set consumed_at=null where id=${f.link}::uuid`;
    });
  }
  await db.end();
});

it('T005 matches the legacy Cairo approval, payment, directory and alert sources', async () => {
  await db.begin(async (tx) => {
    const [actor] = await tx`
      select s.user_id::text as user_id
      from public.staff_profiles s
      join public.workspace_memberships m on m.user_id=s.user_id
      where m.workspace_id=${f.wsA.id}::uuid and m.revoked_at is null
        and s.role::text='workspace_owner'
      order by s.user_id limit 1`;
    expect(actor?.user_id).toBeTruthy();
    /* The source of every reader, one function since 20270329001000. */
    const [readerDefinition] = await tx`
      select pg_get_functiondef('app_private.wo_priorities_feed(uuid,uuid,boolean)'::regprocedure) as body`;
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: actor!.user_id, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;

    expect(readerDefinition!.body).toContain(
      "'/payments/' || p.subscription_id::text",
    );
    expect(readerDefinition!.body).toContain(
      "'?workspace=' || p_workspace_id::text || '&client=' || p.client_id::text",
    );
    for (const stage of [
      'client_owners_immediate',
      'client_trainer_24h',
      'client_owners_24h',
      'client_owners_48h',
      'trainer_initial',
      'trainer_owners_24h',
    ]) {
      expect(readerDefinition!.body).toContain(stage);
    }
    const [canonicalRow] = await tx`
      select public.read_priorities(${f.wsA.id}::uuid,null,100) as value`;
    const [approvalRow] = await tx`
      select public.registration_approval_queue(${f.wsA.id}::uuid,'pending-approval',null,100) as value`;
    const [paymentRow] = await tx`
      select public.package_installment_report(${f.wsA.id}::uuid) as value`;
    // The directory pages at 100 rows; read every page before comparing.
    const directoryClients: unknown[] = [];
    let directoryCursor: string | null = null;
    let directoryStatus: string;
    do {
      const [page] = await tx`
        select public.staff_client_directory_v2(${f.wsA.id}::uuid,
          ${tx.json({
            search_tokens: [],
            filters: {},
            sort: { field: 'status', direction: 'asc' },
            page: { limit: 100, cursor: directoryCursor },
          })}) as value`;
      const value = page!.value as {
        status: string;
        clients: unknown[];
        next_cursor: string | null;
      };
      directoryStatus = value.status;
      directoryClients.push(...value.clients);
      directoryCursor = value.next_cursor;
    } while (directoryCursor !== null);
    const legacyAlerts =
      await tx`select * from public.read_form_alert_inbox(100,null)`;
    const [noticeRow] =
      await tx`select public.read_staff_notices(100,null) as value`;

    const canonical = canonicalRow!.value as {
      status: string;
      next_cursor: string | null;
      total_count: number;
      unread_count: number;
      items: Array<{
        event_key: string;
        created_at: string;
        source_ref: string;
        kind: string;
        read_at: string | null;
        activities: Array<{
          assignmentId: string;
          stage: string;
          createdAt: string;
          readAt: string | null;
        }>;
        display: { href?: string };
      }>;
    };
    const approvalFeed = approvalRow!.value as {
      status: string;
      items: Array<{ client_id: string; approval_state: string }>;
    };
    const paymentFeed = paymentRow!.value as {
      status: string;
      installments: Array<{
        installment_id: string;
        subscription_id: string;
        client_id: string;
        due_on: string | null;
        amount_minor: string;
        paid_minor: string;
      }>;
    };
    const directoryFeed = {
      status: directoryStatus,
      clients: directoryClients as Array<{
        urgencyKind: 'plan' | 'review' | null;
        urgencySourceAssignmentId: string | null;
        urgencySourceSubmissionId: string | null;
      }>,
    };
    const noticeFeed = noticeRow!.value as {
      status: string;
      notices: Array<{
        notice_id: string;
        notice_kind: string;
        source_key: string;
      }>;
    };

    expect(canonical.status).toBe('ok');
    let nextCursor = canonical.next_cursor;
    while (nextCursor !== null) {
      const cursor = JSON.parse(
        Buffer.from(nextCursor, 'base64url').toString('utf8'),
      ) as Record<string, string>;
      const [page] = await tx`
        select public.read_priorities(
          ${f.wsA.id}::uuid,${tx.json(cursor)},100
        ) as value`;
      const next = page!.value as {
        status: string;
        next_cursor: string | null;
        total_count: number;
        unread_count: number;
        items: typeof canonical.items;
      };
      expect(next.status).toBe('ok');
      expect(next.total_count).toBe(canonical.total_count);
      expect(next.unread_count).toBe(canonical.unread_count);
      canonical.items.push(...next.items);
      nextCursor = next.next_cursor;
    }
    expect(canonical.total_count).toBe(canonical.items.length);
    expect(canonical.unread_count).toBe(
      canonical.items.filter((item) => item.read_at === null).length,
    );
    expect(approvalFeed.status).toBe('ok');
    expect(paymentFeed.status).toBe('ok');
    expect(directoryFeed.status).toBe('ok');
    expect(noticeFeed.status).toBe('ok');
    expect(canonical.items.length).toBeGreaterThan(0);
    expect(directoryFeed.clients.length).toBeGreaterThan(0);
    const expectedCompleteOrder = [...canonical.items].sort(
      (a, b) =>
        Date.parse(b.created_at) - Date.parse(a.created_at) ||
        a.event_key.localeCompare(b.event_key),
    );
    expect(canonical.items.map((item) => item.event_key)).toEqual(
      expectedCompleteOrder.map((item) => item.event_key),
    );
    expect(new Set(canonical.items.map((item) => item.event_key)).size).toBe(
      canonical.items.length,
    );

    const approvalKeys = canonical.items
      .filter((item) => item.kind === 'approval')
      .map((item) => item.event_key)
      .sort();
    const legacyApprovals = approvalFeed.items
      .filter((item) => item.approval_state === 'pending-approval')
      .map((item) => `approval:${item.client_id}`)
      .sort();
    expect(approvalKeys).toEqual(legacyApprovals);

    const todayCairo = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const legacyPayments = paymentFeed.installments
      .filter(
        (item) =>
          item.due_on !== null &&
          item.due_on <= todayCairo &&
          BigInt(item.amount_minor) > BigInt(item.paid_minor),
      )
      .map((item) => `payment:${item.installment_id}`)
      .sort();
    const canonicalPayments = canonical.items
      .filter((item) => item.kind === 'payment')
      .map((item) => item.event_key)
      .sort();
    expect(canonicalPayments).toEqual(legacyPayments);
    for (const item of canonical.items.filter(
      (row) => row.kind === 'payment',
    )) {
      const source = paymentFeed.installments.find(
        (row) => `payment:${row.installment_id}` === item.event_key,
      );
      expect(source).toBeDefined();
      const destination = new URL(item.display.href!, 'https://lifter.invalid');
      expect(destination.pathname).toBe(`/payments/${source!.subscription_id}`);
      expect(destination.searchParams.get('workspace')).toBe(f.wsA.id);
      expect(destination.searchParams.get('client')).toBe(source!.client_id);
    }

    const allowedStages = new Set([
      'client_owners_immediate',
      'client_trainer_24h',
      'client_owners_24h',
      'client_owners_48h',
      'trainer_initial',
      'trainer_owners_24h',
    ]);
    const directoryKeys = directoryFeed.clients
      .filter((row) => row.urgencyKind !== null)
      .map(
        (row) =>
          `${row.urgencyKind}:${row.urgencySourceAssignmentId}:${row.urgencySourceSubmissionId ?? 'none'}`,
      )
      .sort();
    const canonicalUrgencyKeys = canonical.items
      .filter((item) => item.kind === 'plan' || item.kind === 'review')
      .map((item) => item.event_key)
      .sort();
    expect(canonicalUrgencyKeys).toEqual(directoryKeys);

    const oldAlertRows = legacyAlerts as unknown as Array<{
      source_assignment_id: string;
      stage: string;
      created_at: string;
      read_at: string | null;
    }>;
    for (const item of canonical.items.filter(
      (candidate) => candidate.kind === 'plan' || candidate.kind === 'review',
    )) {
      for (const activity of item.activities) {
        expect(allowedStages.has(activity.stage)).toBe(true);
        expect(
          oldAlertRows.some(
            (alert) =>
              alert.source_assignment_id === activity.assignmentId &&
              alert.stage === activity.stage &&
              alert.created_at === activity.createdAt &&
              alert.read_at === activity.readAt,
          ),
        ).toBe(true);
      }
    }

    await tx`reset role`;
    const [currentExpiry] = await tx`
      select coalesce(array_agg(n.id::text order by n.id),'{}') as ids
      from app_private.staff_inbox_notices n
      join public.subscriptions s on s.workspace_id=n.workspace_id and s.id=n.source_key
        and s.client_id=n.client_id
      cross join lateral (select app_private.f22_subscription_core(n.workspace_id,n.client_id) as summary) core
      where n.workspace_id=${f.wsA.id}::uuid and n.recipient_user_id=${actor!.user_id}::uuid
        and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
        and n.source_revision=core.summary->>'effective_end_exclusive'
        and ((n.notice_kind='subscription_expired' and core.summary->>'status'='expired')
          or (n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead')
            and core.summary->>'status'='active'))`;
    const canonicalExpiryIds = canonical.items
      .filter((item) => item.kind === 'notice')
      .map((item) => item.event_key.replace(/^notice:/, ''))
      .sort();
    expect(canonicalExpiryIds).toEqual((currentExpiry!.ids as string[]).sort());
    const currentExpirySet = new Set(currentExpiry!.ids as string[]);
    const oldExpiryIds = noticeFeed.notices
      .filter((notice) => notice.notice_kind.startsWith('subscription_'))
      .map((notice) => notice.notice_id)
      .filter((id) => currentExpirySet.has(id));
    expect(oldExpiryIds.every((id) => canonicalExpiryIds.includes(id))).toBe(
      true,
    );

    const canonicalReplacementRefs = canonical.items
      .filter((item) => item.kind === 'replacement')
      .map((item) => item.source_ref);
    const legacyReplacementRefs = noticeFeed.notices
      .filter((notice) => notice.notice_kind === 'food_replacement_open')
      .map((notice) => notice.source_key);
    expect(
      canonicalReplacementRefs.every((id) =>
        legacyReplacementRefs.includes(id),
      ),
    ).toBe(true);
  });
});
