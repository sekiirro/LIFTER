import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, createStaff, sql, twoWorkspaceFixture } from './harness';

const db = sql();
let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
beforeAll(async () => {
  f = await twoWorkspaceFixture();
});
afterAll(() => db.end());

const trainers = async (max: number | null, ws = f.wsA.id) => {
  const set = await f.po.client.rpc('po_set_workspace_limits', {
    p_workspace_id: ws,
    p_max_clients: null,
    p_max_trainers: max,
    p_max_sales: null,
  });
  expect(set.error).toBeNull();
};
type Episode = {
  id: string;
  seat_kind: string;
  started_at: Date | null;
  recorded_at: Date;
  ended_at: Date | null;
};
const episodes = (ws = f.wsA.id) =>
  db<Episode[]>`select id,seat_kind,started_at,recorded_at,ended_at
    from app_private.workspace_full_episodes where workspace_id=${ws} order by recorded_at,id`;
type Item = {
  event_key: string;
  kind: string;
  workspace_id: string | null;
  created_at: string;
  waiting_since: string | null;
  read: boolean;
};
async function inFeed(ws = f.wsA.id): Promise<Item | undefined> {
  let cursor: string | null = null;
  do {
    const page: { data: { items: Item[]; next_cursor: string | null } | null } =
      await f.po.client.rpc('po_read_priorities', {
        p_limit: 100,
        p_cursor: cursor,
      });
    const hit = page.data!.items.find(
      (item) => item.kind === 'capacity' && item.workspace_id === ws,
    );
    if (hit) return hit;
    cursor = page.data!.next_cursor;
  } while (cursor);
}

describe('when a workspace is full', () => {
  it('records the moment, closes on room, and opens a new unread episode the next time', async () => {
    const before = Date.now();
    expect(await inFeed()).toBeUndefined();
    await trainers(1);
    const [first] = await episodes();
    expect(first).toMatchObject({ seat_kind: 'trainers', ended_at: null });
    expect(first!.started_at!.getTime()).toBeGreaterThan(before - 5_000);
    const item = (await inFeed())!;
    expect(item.event_key).toBe(`capacity:${f.wsA.id}:${first!.id}`);
    expect(Date.parse(item.waiting_since!)).toBe(first!.started_at!.getTime());
    await f.po.client.rpc('po_mark_priority_read', {
      p_event_key: item.event_key,
      p_is_read: true,
    });
    expect((await inFeed())!.read).toBe(true);

    // A higher limit makes room, and the old episode keeps its dates.
    await trainers(2);
    expect(await inFeed()).toBeUndefined();
    expect((await episodes())[0]!.ended_at).not.toBeNull();

    // Full again, this time because someone took the last seat.
    const newcomer = await createStaff('trainer', 'full-newcomer');
    const joined = await admin()
      .from('workspace_memberships')
      .insert({
        workspace_id: f.wsA.id,
        user_id: newcomer.userId,
        granted_by: f.po.userId,
      })
      .select('id')
      .single();
    expect(joined.error).toBeNull();
    const [one, two, ...more] = await episodes();
    expect(more).toEqual([]);
    expect(one!.id).toBe(first!.id);
    expect(two!.ended_at).toBeNull();
    expect(two!.started_at!.getTime()).toBeGreaterThan(
      one!.ended_at!.getTime(),
    );
    expect(await inFeed()).toMatchObject({
      event_key: `capacity:${f.wsA.id}:${two!.id}`,
      read: false,
    });

    // A lower limit while it stays full is the same episode.
    await trainers(1);
    expect((await episodes()).filter((e) => !e.ended_at)[0]!.id).toBe(two!.id);

    // Someone leaving, and then the limit going away.
    await trainers(2);
    expect((await episodes()).filter((e) => !e.ended_at)[0]!.id).toBe(two!.id);
    await db`update public.workspace_memberships set revoked_at=now(), revoked_by=${f.po.userId}
      where id=${joined.data!.id as string}`;
    expect((await episodes()).every((e) => e.ended_at)).toBe(true);
    await trainers(1);
    expect((await episodes()).filter((e) => !e.ended_at)).toHaveLength(1);
    await trainers(null);
    expect((await episodes()).every((e) => e.ended_at)).toBe(true);
    expect(await episodes()).toHaveLength(3);
  });

  it('never makes up a start: already full, or found after a gap, stays unknown', async () => {
    const ws = f.wsB.id;
    const seeded = async (checkedAgo: string) => {
      await db`delete from app_private.workspace_full_episodes where workspace_id=${ws}`;
      await db.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into public.workspace_limits(workspace_id,max_trainers) values(${ws},1)
          on conflict(workspace_id) do update set max_trainers=1`;
        await tx`insert into app_private.workspace_full_check(checked_at)
          values(clock_timestamp() - ${checkedAgo}::text::interval)
          on conflict(only_row) do update set checked_at=excluded.checked_at`;
      });
      // Not recorded yet: the workspace is shown as full, with no claim about since when.
      expect(await inFeed(ws)).toMatchObject({
        event_key: `capacity:${ws}`,
        waiting_since: null,
      });
      await db`select app_private.check_workspace_full()`;
      return (await episodes(ws))[0]!;
    };
    const gap = await seeded('3 hours');
    expect(gap.started_at).toBeNull();
    expect(await inFeed(ws)).toMatchObject({
      event_key: `capacity:${ws}:${gap.id}`,
      waiting_since: null,
    });
    // Between two hourly checks the start is known to the hour.
    const seen = await seeded('1 hour');
    expect(seen.started_at).not.toBeNull();
    await db`select app_private.check_workspace_full()`;
    expect(await episodes(ws)).toHaveLength(1);
    await trainers(null, ws);
    expect((await episodes(ws))[0]!.ended_at).not.toBeNull();
  });

  it('stays right when the last seat is taken and freed at the same time', async () => {
    const g = await twoWorkspaceFixture();
    const other = await createStaff('trainer', 'full-race');
    const [mine] = await db`select m.id from public.workspace_memberships m
      join public.staff_profiles p using(user_id)
      where m.workspace_id=${g.wsA.id} and p.role='trainer' and m.revoked_at is null`;
    await trainers(2, g.wsA.id);
    await Promise.all([
      admin().from('workspace_memberships').insert({
        workspace_id: g.wsA.id,
        user_id: other.userId,
        granted_by: f.po.userId,
      }),
      db`update public.workspace_memberships set revoked_at=now(), revoked_by=${f.po.userId}
        where id=${mine!.id as string}`,
    ]);
    // Apart from the insert: those two already take the workspace and its limits in opposite orders.
    const [theirs] = await db`select id from public.workspace_memberships
      where workspace_id=${g.wsA.id} and user_id=${other.userId}`;
    await Promise.all([
      trainers(1, g.wsA.id),
      db`update public.workspace_memberships set revoked_at=now(), revoked_by=${f.po.userId}
        where id=${theirs!.id as string}`,
    ]);
    const [live] =
      await db`select app_private.workspace_full_kinds(${g.wsA.id}) as kinds`;
    expect(
      (await episodes(g.wsA.id))
        .filter((e) => !e.ended_at)
        .map((e) => e.seat_kind),
    ).toEqual(live!.kinds);
    await trainers(null, g.wsA.id);
  });

  it('counts a client seat from the write that takes it to the write that frees it', async () => {
    const undo = new Error('rollback');
    await db
      .begin(async (tx) => {
        await tx`select set_config('request.jwt.claims',
          ${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
        await tx`set local session_replication_role = replica`;
        const [ws, pack, offer, version, c, s] = Array.from({ length: 6 }, () =>
          randomUUID(),
        ) as [string, string, string, string, string, string];
        await tx`insert into public.workspaces(id,name,slug,created_by) values(${ws},'Full','full-${tx.unsafe(ws)}',${f.po.userId})`;
        await tx`insert into public.packages(id,workspace_id,code,created_by,market,type)
          values(${pack},${ws},${pack},${f.po.userId},'Egypt','Year-round')`;
        await tx`insert into public.package_offers(id,workspace_id,package_id,duration_days,tier_rank,current_version_id)
          values(${offer},${ws},${pack},61,1,${version})`;
        await tx`insert into public.package_versions(id,workspace_id,offer_id,version,name_ar,name_en,price_minor,
            currency,commission_rate_bp,duration_days,published_by,market,type)
          values(${version},${ws},${offer},1,'F','F',1000,'EGP',0,61,${f.po.userId},'Egypt','Year-round')`;
        await tx`insert into public.clients(id,workspace_id,auth_user_id,package_version_id,email_normalized,
            phone_e164,name,approval_state,client_code)
          values(${c},${ws},${c},${version},${`${c}@example.test`},'+201234509876','Seat','approved','ABCDEFGH')`;
        await tx`insert into public.subscriptions(id,workspace_id,client_id,package_version_id,price_minor,currency,
            commission_rate_bp,duration_days,created_by)
          values(${s},${ws},${c},${version},1000,'EGP',0,61,${f.po.userId})`;
        await tx`insert into public.workspace_limits(workspace_id,max_clients) values(${ws},1)`;
        const open = async () =>
          (
            await tx`select seat_kind from app_private.workspace_full_episodes
              where workspace_id=${ws} and ended_at is null`
          ).map((row) => row.seat_kind as string);
        await tx`set local session_replication_role = origin`;
        await tx`set constraints all immediate`;
        expect(await open()).toEqual([]);
        // Approved, but the subscription has not started: no seat yet.
        await tx`update public.workspace_limits set updated_at=now() where workspace_id=${ws}`;
        expect(await open()).toEqual([]);
        await tx`set local session_replication_role = replica`;
        await tx`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id)
          values(${ws},${s},now(),${randomUUID()})`;
        await tx`set local session_replication_role = origin`;
        await tx`update public.workspace_limits set updated_at=now() where workspace_id=${ws}`;
        expect(await open()).toEqual(['clients']);
        await tx`update public.workspace_limits set max_clients=2 where workspace_id=${ws}`;
        expect(await open()).toEqual([]);
        throw undo;
      })
      .catch((error: unknown) => {
        if (error !== undo) throw error;
      });
  });

  it('listens to every table that can move a seat', async () => {
    const rows = await db<
      { table: string }[]
    >`select tgrelid::regclass::text as table
      from pg_trigger where tgname like 'workspace_full_%' and not tgdeferrable order by 1`;
    expect(rows.map((row) => row.table.replace('public.', ''))).toEqual([
      'clients',
      'refund_operations',
      'staff_profiles',
      'subscription_activations',
      'subscription_manual_date_adjustments',
      'subscription_renewals',
      'subscription_upgrades',
      'subscriptions',
      'workspace_limits',
      'workspace_memberships',
    ]);
    expect(await db`select 1 from app_private.workspace_full_queue`).toEqual(
      [],
    );
    const [job] =
      await db`select schedule,command from cron.job where jobname='lifter-workspace-full'`;
    expect(job).toMatchObject({
      schedule: '0 * * * *',
      command: 'select app_private.check_workspace_full();',
    });
  });

  it('keeps the record away from every client role', async () => {
    for (const role of ['anon', 'authenticated', 'service_role'])
      for (const table of [
        'workspace_full_episodes',
        'workspace_full_check',
        'workspace_full_queue',
      ]) {
        const [row] =
          await db`select has_table_privilege(${role},${`app_private.${table}`},'select, insert, update, delete') as ok,
          (select relrowsecurity from pg_class where oid=${`app_private.${table}`}::regclass) as rls`;
        expect(row).toEqual({ ok: false, rls: true });
      }
  });
});
