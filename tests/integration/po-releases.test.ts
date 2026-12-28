import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { clientContext, pending } from './client-accounts-fixture';
import {
  admin,
  anonClient,
  createStaff,
  sql,
  twoWorkspaceFixture,
} from './harness';
import {
  desk,
  putRelease,
  update,
  words,
  type Target,
  type Update,
} from './support/releases';

/*
 * Updates on the real database: who gets one, whose pictures can be opened, and that nothing goes out twice, late or
 * by accident. Every caller is signed in for real; storage is asked the way the app asks it.
 */
const db = sql();
let fx: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
type Person = Awaited<ReturnType<typeof createStaff>>;
let clientOn: Person;
let clientOff: Person;
let clientLeft: Person;
let wsOn: string;
let wsOff: string;
let wsLeft: string;
let salesBoth: Person;
const made = {
  releases: [] as string[],
  tours: [] as string[],
  files: [] as string[],
};
const BUCKET = 'po-release-media';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const all = (portal: string): Target => ({ portal, workspaceId: null });
const make = (targets: Target[], more: Record<string, unknown> = {}) => {
  const r = update(targets, more);
  made.releases.push(r.id);
  return r;
};
type News = {
  status: string;
  viewer?: string;
  releases: (Update & {
    publishAt: string;
    viewerState: Record<string, unknown>;
  })[];
  tours: { id: string }[];
};
const news = async (
  who: { client: SupabaseClient },
  portal: string,
  workspace: string | null,
) => {
  const { data, error } = await who.client.rpc('po_read_eligible_releases', {
    p_portal: portal,
    p_workspace: workspace,
  });
  if (error) throw Object.assign(new Error(error.message), error);
  return data as News;
};
const has = async (id: string, ...of: Parameters<typeof news>) =>
  ((await news(...of)).releases ?? []).some((r) => r.id === id);
const note = (
  who: { client: SupabaseClient },
  id: string,
  event: string,
  step: number | null = null,
) =>
  who.client.rpc('po_record_release_state', {
    p_release: id,
    p_event: event,
    p_step: step,
  });
const picture = async () => {
  const path = `${randomUUID()}.png`;
  const up = await fx.po.client.storage
    .from(BUCKET)
    .upload(path, PNG, { contentType: 'image/png' });
  if (up.error) throw up.error;
  made.files.push(path);
  return path;
};
const opens = async (who: { client: SupabaseClient }, path: string) =>
  !(await who.client.storage.from(BUCKET).download(path)).error;
const signs = async (who: { client: SupabaseClient }, path: string) =>
  !(await who.client.storage.from(BUCKET).createSignedUrl(path, 60)).error;
const lists = async (who: { client: SupabaseClient }) =>
  (
    (await who.client.storage.from(BUCKET).list('', { limit: 1000 })).data ?? []
  ).map((f) => f.name);
const screen = (path: string, id = 's1') => ({
  id,
  blocks: [
    {
      id: 'p',
      type: 'image',
      src: `storage://${BUCKET}/${path}`,
      alt: words('Picture'),
    },
  ],
});
const stored = async (id: string) =>
  (
    await db`select status, revision, version, content, publish_at, planned_at from public.po_releases where id = ${id}::uuid`
  )[0]!;
const move = (id: string, minutes: number) =>
  db`update public.po_releases set publish_at = now() + ${minutes} * interval '1 minute' where id = ${id}::uuid`;
/** A client whose plan runs. Only the state matters here, not the approval, payment and plans that lead to it. */
const run = (who: Person, day = 0, days = 30) =>
  db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`update public.clients set approval_state = 'approved' where auth_user_id = ${who.userId}::uuid`;
    const [s] =
      await tx`insert into public.subscriptions(workspace_id, client_id, registration_link_id, package_version_id, price_minor, currency, commission_rate_bp, duration_days, created_by)
        select c.workspace_id, c.id, c.registration_link_id, c.package_version_id, 1000, 'EGP', 0, ${days}, ${fx.po.userId}::uuid
        from public.clients c where c.auth_user_id = ${who.userId}::uuid returning id, workspace_id`;
    await tx`insert into public.subscription_activations(workspace_id, subscription_id, activated_at, delivery_event_id, activation_source)
      values (${s!.workspace_id}, ${s!.id}, now() + ${day} * interval '1 day', ${randomUUID()}, 'po_override')`;
    return s!.id as string;
  });
const switchTo = async (workspace: string, on: boolean) => {
  const { error } = await fx.po.client.rpc('po_set_workspace_feature', {
    p_workspace_id: workspace,
    p_feature_id: 'client_tours',
    p_enabled: on,
  });
  if (error) throw error;
};

beforeAll(async () => {
  fx = await twoWorkspaceFixture();
  const person = async (label: string) => {
    const f = await clientContext();
    const who = await createStaff(null, label);
    await db.begin(async (tx) => void (await pending(tx, f, {}, who.userId)));
    return [who, f.p.offer.workspace_id] as const;
  };
  [clientOn, wsOn] = await person('client-on');
  [clientOff, wsOff] = await person('client-off');
  [clientLeft, wsLeft] = await person('client-left');
  for (const who of [clientOn, clientOff, clientLeft]) await run(who);
  await switchTo(wsOff, false);
  salesBoth = await createStaff('sales', 'sales-both');
  await admin()
    .from('workspace_memberships')
    .insert(
      [fx.wsA.id, fx.wsB.id].map((workspace_id) => ({
        workspace_id,
        user_id: salesBoth.userId,
        granted_by: fx.po.userId,
      })),
    );
}, 120_000);

afterAll(async () => {
  try {
    await db`delete from public.po_releases where id = any(${made.releases}::uuid[])`;
    await db`delete from public.po_tours where id = any(${made.tours}::uuid[])`;
    if (made.files.length)
      await admin().storage.from(BUCKET).remove(made.files);
  } finally {
    await db.end();
  }
});

describe('who gets an update', () => {
  it('reaches the chosen apps in the chosen workspaces, and only once it is out', async () => {
    const everyone = make([all('trainer')]);
    await putRelease(fx.po.client, db, everyone, [all('trainer')], 'published');
    const onlyB = make([{ portal: 'trainer', workspaceId: fx.wsB.id }]);
    await putRelease(
      fx.po.client,
      db,
      onlyB,
      [{ portal: 'trainer', workspaceId: fx.wsB.id }],
      'published',
    );
    expect(await has(everyone.id, fx.trainerA, 'trainer', fx.wsA.id)).toBe(
      true,
    );
    expect(await has(onlyB.id, fx.trainerA, 'trainer', fx.wsA.id)).toBe(false);
    expect(await has(onlyB.id, fx.trainerB, 'trainer', fx.wsB.id)).toBe(true);
    expect(await has(everyone.id, fx.woA, 'workspace_owner', fx.wsA.id)).toBe(
      false,
    );

    const draft = make([all('trainer')]);
    await putRelease(fx.po.client, db, draft, [all('trainer')], 'draft');
    const planned = make([all('trainer')]);
    await putRelease(
      fx.po.client,
      db,
      planned,
      [all('trainer')],
      'scheduled',
      Date.now() + 600_000,
    );
    const down = make([all('trainer')]);
    await putRelease(fx.po.client, db, down, [all('trainer')], 'archived');
    for (const r of [draft, planned, down])
      expect(await has(r.id, fx.trainerA, 'trainer', fx.wsA.id)).toBe(false);
    // Its minute comes: nobody has to press anything.
    await move(planned.id, -1);
    expect(await has(planned.id, fx.trainerA, 'trainer', fx.wsA.id)).toBe(true);
  });

  it('refuses another role, another workspace and nobody at all', async () => {
    for (const [who, portal, ws] of [
      [fx.woA, 'trainer', fx.wsA.id],
      [fx.trainerA, 'trainer', fx.wsB.id],
      [fx.trainerA, 'client', null],
      [clientOn, 'client', wsOff],
      [clientOn, 'trainer', null],
      [fx.po, 'trainer', null],
      [fx.trainerA, 'owner', null],
    ] as const)
      await expect(news(who, portal, ws)).rejects.toMatchObject({
        code: '42501',
      });
    expect(
      (
        await anonClient().rpc('po_read_eligible_releases', {
          p_portal: 'trainer',
          p_workspace: null,
        })
      ).error,
    ).toBeTruthy();
  });

  it('finds somebody who works in two workspaces without being told which one', async () => {
    const forB = make([{ portal: 'sales', workspaceId: fx.wsB.id }]);
    await putRelease(
      fx.po.client,
      db,
      forB,
      [{ portal: 'sales', workspaceId: fx.wsB.id }],
      'published',
    );
    expect(await has(forB.id, salesBoth, 'sales', null)).toBe(true);
    expect(await has(forB.id, salesBoth, 'sales', fx.wsA.id)).toBe(false);
    expect(await has(forB.id, fx.salesA, 'sales', null)).toBe(false);
    // Somebody whose access ended is left out at once.
    await db`update public.workspace_memberships set revoked_at = now(), revoked_by = ${fx.po.userId}::uuid where user_id = ${salesBoth.userId}::uuid and workspace_id = ${fx.wsB.id}::uuid`;
    expect(await has(forB.id, salesBoth, 'sales', null)).toBe(false);
  });

  it('gives nothing to whoever the app itself turns away', async () => {
    const path = await picture();
    const r = make([all('trainer'), all('client')], {
      screens: [screen(path)],
    });
    const revision = await putRelease(
      fx.po.client,
      db,
      r,
      [all('trainer'), all('client')],
      'published',
    );
    const refused = async (
      who: { client: SupabaseClient },
      portal: string,
      workspace: string,
    ) => {
      // Neither with their workspace named nor without, by no way in.
      for (const ws of [workspace, null]) {
        const { data } = await who.client.rpc('po_read_eligible_releases', {
          p_portal: portal,
          p_workspace: ws,
        });
        expect((data as News | null)?.releases ?? []).toEqual([]);
      }
      expect((await note(who, r.id, 'seen')).error?.code).toBe('42501');
      expect(await opens(who, path)).toBe(false);
    };
    const leaver = await createStaff('trainer', 'leaver');
    await admin().from('workspace_memberships').insert({
      workspace_id: fx.wsA.id,
      user_id: leaver.userId,
      granted_by: fx.po.userId,
    });
    expect(await has(r.id, leaver, 'trainer', fx.wsA.id)).toBe(true);
    expect(await opens(leaver, path)).toBe(true);
    await db`update public.workspace_memberships set revoked_at = now(), revoked_by = ${fx.po.userId}::uuid where user_id = ${leaver.userId}::uuid`;
    await refused(leaver, 'trainer', fx.wsA.id);

    expect(await has(r.id, clientOn, 'client', wsOn)).toBe(true);
    try {
      await db`update public.workspaces set suspended_at = now() where id in (${wsOn}::uuid, ${fx.wsB.id}::uuid)`;
      await refused(clientOn, 'client', wsOn);
      await refused(fx.trainerB, 'trainer', fx.wsB.id);
    } finally {
      await db`update public.workspaces set suspended_at = null where id in (${wsOn}::uuid, ${fx.wsB.id}::uuid)`;
    }
    expect(await has(r.id, clientOn, 'client', wsOn)).toBe(true);
    // For good: nobody comes back from this one.
    expect(await has(r.id, clientLeft, 'client', wsLeft)).toBe(true);
    // Only the state matters here, not the closure that leads to it, so the guards of that rest for a moment.
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update public.clients set deactivated_at = now(), deactivation_reason = 'closure' where auth_user_id = ${clientLeft.userId}::uuid`;
    });
    await refused(clientLeft, 'client', wsLeft);
    await desk(fx.po.client).move(r.id, 'archived', revision);
  });

  it('never hands one app the words, audience or workspace names meant for another', async () => {
    const r = make([all('trainer'), all('client')], {
      contentMode: 'per_portal',
      screens: [
        {
          id: 'old',
          blocks: [{ id: 'x', type: 'text', text: words('SHARED-LEFTOVER') }],
        },
      ],
      screensByPortal: {
        trainer: [
          {
            id: 't',
            blocks: [{ id: 'x', type: 'text', text: words('FOR-TRAINERS') }],
          },
        ],
        client: [
          {
            id: 'c',
            blocks: [{ id: 'x', type: 'text', text: words('FOR-CLIENTS') }],
          },
        ],
      },
      audience: {
        scope: 'workspaces',
        workspaceIds: [],
        labels: { x: 'SECRET-GYM' },
      },
    });
    await putRelease(
      fx.po.client,
      db,
      r,
      [all('trainer'), all('client')],
      'published',
    );
    const got = JSON.stringify(
      (await news(clientOn, 'client', wsOn)).releases.find(
        (x) => x.id === r.id,
      ),
    );
    expect(got).toContain('FOR-CLIENTS');
    for (const secret of ['FOR-TRAINERS', 'SHARED-LEFTOVER', 'SECRET-GYM'])
      expect(got).not.toContain(secret);
  });
});

describe('a workspace that switched updates off', () => {
  it('gives its clients nothing: no list, no must-read, no tour, no picture, nothing kept about them', async () => {
    const path = await picture();
    const tour = {
      id: randomUUID(),
      name: 'Off',
      portal: 'client',
      steps: [
        {
          id: 's',
          path: '/home',
          anchor: null,
          title: words('Step'),
          body: words(''),
          placement: 'auto',
          spotlight: false,
          waitForClick: false,
          optional: true,
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    made.tours.push(tour.id);
    expect(
      (await fx.po.client.rpc('po_save_tour', { p_tour: tour })).data,
    ).toMatchObject({ status: 'ok' });
    const must = make([all('client')], {
      dismissal: 'until_finished',
      screens: [screen(path)],
      tourIds: [tour.id],
    });
    const named = make([{ portal: 'client', workspaceId: wsOff }], {
      screens: [screen(path)],
    });
    await putRelease(fx.po.client, db, must, [all('client')], 'published');
    await putRelease(
      fx.po.client,
      db,
      named,
      [{ portal: 'client', workspaceId: wsOff }],
      'published',
    );

    for (const ws of [wsOff, null])
      expect(await news(clientOff, 'client', ws)).toEqual({ status: 'off' });
    expect(await opens(clientOff, path)).toBe(false);
    expect(await signs(clientOff, path)).toBe(false);
    for (const id of [must.id, named.id])
      expect((await note(clientOff, id, 'seen')).error?.code).toBe('42501');
    expect(
      await db`select 1 from public.po_release_views where user_id = ${clientOff.userId}::uuid`,
    ).toHaveLength(0);

    // The neighbour with updates on gets the one meant for everybody.
    const on = await news(clientOn, 'client', wsOn);
    expect(on.releases.map((r) => r.id)).toContain(must.id);
    expect(on.releases.map((r) => r.id)).not.toContain(named.id);
    expect(on.tours.map((t) => t.id)).toContain(tour.id);
    expect(await opens(clientOn, path)).toBe(true);

    // Before it goes out, the owner is told who is left out.
    const told = await fx.po.client.rpc('po_release_audience', {
      p_workspaces: [wsOn, wsOff],
    });
    expect(told.data).toMatchObject({ status: 'ok', total: 2, off: 1 });
    expect((told.data as { names: string[] }).names).toHaveLength(1);
    expect(
      (await fx.woA.client.rpc('po_release_audience', { p_workspaces: null }))
        .error?.code,
    ).toBe('42501');

    // Switched on again everything is back, and switched off again it is gone at once.
    await switchTo(wsOff, true);
    expect(await has(named.id, clientOff, 'client', wsOff)).toBe(true);
    expect(await opens(clientOff, path)).toBe(true);
    await switchTo(wsOff, false);
    expect(await news(clientOff, 'client', wsOff)).toEqual({ status: 'off' });
    expect(await opens(clientOff, path)).toBe(false);
  });
});

describe('a client whose plan is not running', () => {
  it('gets updates while it runs or is paused, and at no other time, by no way in', async () => {
    const path = await picture();
    const f = await clientContext(),
      who = await createStaff(null, 'client-states'),
      ws = f.p.offer.workspace_id as string;
    await db.begin(async (tx) => void (await pending(tx, f, {}, who.userId)));
    const everybody = make([all('client')], {
        dismissal: 'until_finished',
        screens: [screen(path)],
      }),
      named = make([{ portal: 'client', workspaceId: ws }]);
    await putRelease(fx.po.client, db, everybody, [all('client')], 'published');
    await putRelease(
      fx.po.client,
      db,
      named,
      [{ portal: 'client', workspaceId: ws }],
      'published',
    );
    const gets = async (yes: boolean) => {
      for (const at of [ws, null]) {
        const n = await news(who, 'client', at);
        if (yes)
          expect(n.releases.map((r) => r.id)).toEqual(
            expect.arrayContaining([everybody.id, named.id]),
          );
        else expect(n).toEqual({ status: 'off' });
      }
      expect(await opens(who, path)).toBe(yes);
      expect(await signs(who, path)).toBe(yes);
      for (const id of [everybody.id, named.id])
        for (const event of ['seen', 'finished'])
          expect((await note(who, id, event)).error?.code ?? null).toBe(
            yes ? null : '42501',
          );
    };
    const raw = (run: (tx: import('postgres').TransactionSql) => unknown) =>
      db.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await run(tx);
      });
    const approval = (to: string) =>
      raw(
        (tx) =>
          tx`update public.clients set approval_state = ${to} where auth_user_id = ${who.userId}::uuid`,
      );
    // Waits for approval, then turned down.
    await gets(false);
    await approval('rejected');
    await gets(false);
    // Running. The session is the same one all the way.
    const sub = await run(who);
    await gets(true);
    // Paused: the app is closed for them, updates are not.
    const freeze = randomUUID();
    await raw(
      (tx) =>
        tx`insert into public.subscription_freezes(id, workspace_id, subscription_id, applied_on, duration_days, applied_by, recorded_at)
          values (${freeze}, ${ws}, ${sub}, (now() at time zone 'Africa/Cairo')::date, 5, ${fx.po.userId}, now() + interval '1 second')`,
    );
    const [state] =
      await db`select app_private.f13_project_entitlement(${ws}, ${sub}, (now() at time zone 'Africa/Cairo')::date)->>'status' as s`;
    expect(state!.s).toBe('frozen');
    await gets(true);
    // The workspace's own switch still wins, also over what must be finished.
    await switchTo(ws, false);
    await gets(false);
    await switchTo(ws, true);
    await gets(true);
    // Ended, and started again: an unread answer from before changes nothing.
    await raw(
      (tx) => tx`delete from public.subscription_freezes where id = ${freeze}`,
    );
    const began = (days: number) =>
      raw(
        (tx) =>
          tx`update public.subscription_activations set activated_at = now() + ${days} * interval '1 day' where subscription_id = ${sub}`,
      );
    await began(-40);
    await gets(false);
    await began(0);
    await gets(true);
    // Approved and paid, and the first day has not come: not running yet.
    await raw(
      (tx) =>
        tx`delete from public.subscription_activations where subscription_id = ${sub}`,
    );
    await gets(false);
  });
});

describe('pictures', () => {
  it('open only for whoever gets the update that shows them, while they get it', async () => {
    const [mine, theirs, loose] = [
      await picture(),
      await picture(),
      await picture(),
    ];
    const targets: Target[] = [
      { portal: 'trainer', workspaceId: fx.wsA.id },
      { portal: 'workspace_owner', workspaceId: fx.wsA.id },
    ];
    const r = make(targets, {
      contentMode: 'per_portal',
      screens: [],
      screensByPortal: {
        trainer: [screen(mine)],
        workspace_owner: [screen(theirs)],
      },
    });
    const d = desk(fx.po.client);
    let rev = (await d.save(r, targets, 0)).revision!;
    // A draft: nobody but the owner, whichever way it is asked for.
    for (const who of [fx.trainerA, fx.trainerB, fx.woA, clientOn])
      for (const path of [mine, theirs, loose]) {
        expect(await opens(who, path)).toBe(false);
        expect(await signs(who, path)).toBe(false);
      }
    expect(await lists(fx.trainerA)).toEqual([]);
    expect(
      (await anonClient().storage.from(BUCKET).download(mine)).error,
    ).toBeTruthy();
    expect(await opens(fx.po, loose)).toBe(true);

    rev = (
      await d.publish(r, targets, rev, {
        when: new Date(Date.now() + 3_600_000).toISOString(),
      })
    ).revision!;
    expect(await opens(fx.trainerA, mine)).toBe(false);
    await move(r.id, -1);
    expect(await opens(fx.trainerA, mine)).toBe(true);
    expect(await lists(fx.trainerA)).toEqual([mine]);
    expect(await opens(fx.trainerA, theirs)).toBe(false);
    expect(await opens(fx.woA, theirs)).toBe(true);
    expect(await opens(fx.woA, mine)).toBe(false);
    expect(await opens(fx.trainerB, mine)).toBe(false);
    expect(await opens(clientOn, mine)).toBe(false);
    // Taken down: closed again at once.
    expect(await d.move(r.id, 'archived', rev)).toMatchObject({
      status: 'ok',
      now: 'archived',
    });
    expect(await opens(fx.trainerA, mine)).toBe(false);
  });

  it('can only be put there or taken away by the platform owner, and are private and small', async () => {
    const [bucket] =
      await db`select public, file_size_limit from storage.buckets where id = ${BUCKET}`;
    expect(bucket).toMatchObject({ public: false });
    expect(Number(bucket!.file_size_limit)).toBe(2_097_152);
    const path = await picture();
    for (const who of [fx.woA, fx.trainerA, clientOn]) {
      expect(
        (
          await who.client.storage
            .from(BUCKET)
            .upload(`${randomUUID()}.png`, PNG, { contentType: 'image/png' })
        ).error,
      ).toBeTruthy();
      await who.client.storage.from(BUCKET).remove([path]);
    }
    expect(await opens(fx.po, path)).toBe(true);
  });
});

describe('sending it out', () => {
  it('happens once for one press, however often it is asked', async () => {
    const r = make([all('trainer')]);
    const d = desk(fx.po.client);
    const { revision } = await d.save(r, [all('trainer')], 0);
    const key = randomUUID();
    const at = d.next();
    const [a, b] = await Promise.all([
      d.publish(r, [all('trainer')], revision!, { key, at }),
      d.publish(r, [all('trainer')], revision!, { key, at }),
    ]);
    expect([a.status, b.status]).toEqual(['ok', 'ok']);
    expect(a.publishAt).toBe(b.publishAt);
    expect(await d.check(r.id, key)).toMatchObject({
      status: 'ok',
      now: 'published',
      mine: true,
    });
    expect(await d.check(r.id, randomUUID())).toMatchObject({
      now: 'published',
      mine: false,
    });
    expect(
      await db`select 1 from public.audit_events where target_id = ${r.id}::uuid`,
    ).toHaveLength(1);
    expect(
      (await news(fx.trainerA, 'trainer', fx.wsA.id)).releases.filter(
        (x) => x.id === r.id,
      ),
    ).toHaveLength(1);
  });

  it('stays unsent after the answer was "it did not go out", even if the lost message arrives later', async () => {
    const r = make([all('trainer')]);
    const d = desk(fx.po.client);
    const { revision } = await d.save(r, [all('trainer')], 0);
    const key = randomUUID();
    const lost = d.next();
    const asked = await d.check(r.id, key);
    expect(asked).toMatchObject({ status: 'ok', now: 'draft' });
    expect(
      await d.publish(r, [all('trainer')], revision!, { key, at: lost }),
    ).toMatchObject({ status: 'late' });
    expect((await stored(r.id)).status).toBe('draft');
    // The same from another window, after this one was closed.
    const second = randomUUID();
    const other = desk(fx.po.client);
    await other.check(r.id, second);
    expect(
      await d.publish(r, [all('trainer')], asked.revision!, { key: second }),
    ).toMatchObject({ status: 'late' });
    expect((await stored(r.id)).status).toBe('draft');
    // A new press is a new press.
    expect(await d.publish(r, [all('trainer')], asked.revision!)).toMatchObject(
      { status: 'ok', now: 'published' },
    );
  });

  it('asking about a lost press never lets older words over newer ones', async () => {
    const r = make([all('trainer')]);
    const a = desk(fx.po.client);
    const b = desk(fx.po.client);
    const { revision } = await a.save(r, [all('trainer')], 0);
    const newer = { ...r, title: words('Newer words') };
    expect(await b.save(newer, [all('trainer')], revision!)).toMatchObject({
      status: 'ok',
    });
    // Window A never saw them. Its press got lost, it asks, and tries again.
    const key = randomUUID();
    expect(await a.check(r.id, key)).toMatchObject({ now: 'draft' });
    for (const again of [
      await a.publish(r, [all('trainer')], revision!),
      await a.save(r, [all('trainer')], revision!),
    ])
      expect(again).toMatchObject({ status: 'conflict' });
    const now = await stored(r.id);
    expect([now.status, now.content.title.en]).toEqual([
      'draft',
      'Newer words',
    ]);
    // Window B was not disturbed by the question.
    expect(await b.save(newer, [all('trainer')], revision! + 1)).toMatchObject({
      status: 'ok',
    });
  });

  it('is never undone by a save that arrives late', async () => {
    const r = make([all('trainer')]);
    const d = desk(fx.po.client);
    const { revision } = await d.save(r, [all('trainer')], 0);
    const late = d.next();
    await d.publish(r, [all('trainer')], revision!);
    expect(
      await d.save(
        { ...r, title: words('Older words') },
        [all('trainer')],
        revision!,
        late,
      ),
    ).toMatchObject({ status: 'not_draft', now: 'published' });
    const now = await stored(r.id);
    expect(now.status).toBe('published');
    expect(now.content.title.en).toBe('Synthetic update');
  });

  it('refuses what people could not read or follow', async () => {
    const d = desk(fx.po.client);
    const tour = {
      id: randomUUID(),
      name: 'Owners',
      portal: 'workspace_owner',
      steps: [],
      updatedAt: new Date().toISOString(),
    };
    made.tours.push(tour.id);
    await fx.po.client.rpc('po_save_tour', { p_tour: tour });
    const path = await picture();
    for (const [why, more, targets, when] of [
      [
        'invalid',
        { title: { en: 'Only English', ar: '' } },
        [all('trainer')],
        null,
      ],
      ['invalid', { version: ' ' }, [all('trainer')], null],
      ['invalid', { screens: [] }, [all('trainer')], null],
      ['invalid', {}, [], null],
      ['past', {}, [all('trainer')], new Date(Date.now() - 1000).toISOString()],
      ['tour_missing', { tourIds: [randomUUID()] }, [all('trainer')], null],
      ['tour_missing', { tourIds: [tour.id] }, [all('trainer')], null],
      [
        'media_missing',
        { screens: [screen(`${randomUUID()}.png`)] },
        [all('trainer')],
        null,
      ],
      [
        'media_missing',
        {
          screens: [
            {
              id: 's',
              blocks: [
                {
                  id: 'p',
                  type: 'image',
                  src: 'data:image/png;base64,AAAA',
                  alt: words('x'),
                },
              ],
            },
          ],
        },
        [all('trainer')],
        null,
      ],
      [
        'workspace_missing',
        {},
        [{ portal: 'trainer', workspaceId: randomUUID() }],
        null,
      ],
    ] as const) {
      const r = make([all('trainer')], more);
      // A draft may be unfinished in every one of these ways, except for a workspace that is not there.
      const saved = await d.save(r, [], 0);
      expect(saved.status).toBe('ok');
      expect(
        await d.publish(r, targets, saved.revision!, { when }),
        why,
      ).toMatchObject({ status: why });
      expect((await stored(r.id)).status).toBe('draft');
    }
    const good = make([all('trainer')], { screens: [screen(path)] });
    const saved = await d.save(good, [], 0);
    expect(
      await d.publish(good, [all('trainer')], saved.revision!),
    ).toMatchObject({ status: 'ok' });
    const twin = { ...make([all('trainer')]), version: good.version };
    const second = await d.save(twin, [], 0);
    expect(
      await d.publish(twin, [all('trainer')], second.revision!),
    ).toMatchObject({ status: 'version_conflict', taken: { id: good.id } });
  });
});

describe('two windows and a bad connection', () => {
  it('accepts the same window after a lost answer and refuses another one that did not see it', async () => {
    const r = make([all('trainer')]);
    const a = desk(fx.po.client);
    const b = desk(fx.po.client);
    const first = await a.save(r, [], 0);
    // The answer to the first save never came: the window still believes it is new.
    expect(await a.save({ ...r, title: words('Second') }, [], 0)).toMatchObject(
      { status: 'ok' },
    );
    expect(
      await a.save({ ...r, title: words('Older') }, [], 0, 1),
    ).toMatchObject({ status: 'late' });
    expect(
      await b.save(
        { ...r, title: words('From elsewhere') },
        [],
        first.revision!,
      ),
    ).toMatchObject({ status: 'conflict' });
    const now = await stored(r.id);
    expect(now.content.title.en).toBe('Second');
    expect(
      await b.save({ ...r, title: words('From elsewhere') }, [], now.revision),
    ).toMatchObject({ status: 'ok' });
    expect(
      await a.save({ ...r, title: words('Third') }, [], now.revision),
    ).toMatchObject({ status: 'conflict' });
    expect(await a.save(r, [], 5)).toMatchObject({ status: 'conflict' });
    await fx.po.client.rpc('po_delete_release', { p_id: r.id });
    expect(await b.save(r, [], now.revision + 1)).toMatchObject({
      status: 'gone',
    });
  });
});

describe('planned, taken back, taken down', () => {
  it('goes back to a draft with its time kept, and not once people have it', async () => {
    const r = make([all('trainer')]);
    const d = desk(fx.po.client);
    const when = new Date(Date.now() + 86_400_000).toISOString();
    let rev = (await d.save(r, [all('trainer')], 0)).revision!;
    rev = (await d.publish(r, [all('trainer')], rev, { when })).revision!;
    expect(await d.move(r.id, 'archived', rev)).toMatchObject({
      status: 'invalid',
    });
    const back = await d.move(r.id, 'draft', rev);
    expect(back).toMatchObject({ status: 'ok', now: 'draft' });
    expect(new Date(back.plannedAt as string).toISOString()).toBe(when);
    const { data } = await fx.po.client.rpc('po_release_catalog');
    expect(
      (data as { releases: Record<string, unknown>[] }).releases.find(
        (x) => x.id === r.id,
      ),
    ).toMatchObject({
      status: 'draft',
      publishAt: null,
      revision: back.revision,
    });
    rev = (await d.publish(r, [all('trainer')], back.revision!, { when }))
      .revision!;
    expect((await stored(r.id)).planned_at).toBeNull();
    // Its minute passes while somebody is still deciding.
    await move(r.id, -1);
    expect(await d.move(r.id, 'draft', rev)).toMatchObject({
      status: 'already_out',
      now: 'published',
    });
    expect(await has(r.id, fx.trainerA, 'trainer', fx.wsA.id)).toBe(true);
    expect(await d.move(r.id, 'archived', rev - 1)).toMatchObject({
      status: 'conflict',
    });
    expect(
      (await fx.po.client.rpc('po_delete_release', { p_id: r.id })).data,
    ).toMatchObject({ status: 'must_archive' });
    expect(await d.move(r.id, 'archived', rev)).toMatchObject({ status: 'ok' });
    const told = (await fx.po.client.rpc('po_release_history', { p_id: r.id }))
      .data as { events: { from: string; to: string }[] };
    expect(told.events.map((e) => `${e.from}>${e.to}`)).toEqual([
      'draft>scheduled',
      'scheduled>draft',
      'draft>scheduled',
      'published>archived',
    ]);
  });
});

describe('what people did with it', () => {
  it('is kept for each person, counted once, and stays when it is put out again', async () => {
    const r = make([all('trainer')], { dismissal: 'until_finished' });
    let rev = await putRelease(
      fx.po.client,
      db,
      r,
      [all('trainer')],
      'published',
    );
    const d = desk(fx.po.client);
    const state = async (who = fx.trainerA, ws = fx.wsA.id) =>
      (await news(who, 'trainer', ws)).releases.find((x) => x.id === r.id)!
        .viewerState;
    const reach = async () =>
      (
        (await fx.po.client.rpc('po_release_catalog')).data as {
          releases: { id: string; reach: Record<string, unknown> }[];
        }
      ).releases.find((x) => x.id === r.id)!.reach;
    expect(await state()).toMatchObject({ seenAt: null, finishedAt: null });
    for (const [event, step] of [
      ['seen', null],
      ['seen', null],
      ['last_step', 1],
      ['dismissed', null],
    ] as const)
      expect((await note(fx.trainerA, r.id, event, step)).error).toBeNull();
    expect(await state()).toMatchObject({
      seenAt: expect.any(String),
      dismissedAt: expect.any(String),
      finishedAt: null,
      lastStep: 1,
    });
    expect(await state(fx.trainerB, fx.wsB.id)).toMatchObject({ seenAt: null });
    expect(await reach()).toMatchObject({
      views: 1,
      dismissals: 1,
      completions: 0,
      drop_off_step: 1,
    });
    await note(fx.trainerA, r.id, 'finished');
    expect(await reach()).toMatchObject({
      views: 1,
      completions: 1,
      drop_off_step: null,
    });
    // Nobody can write for an update that is not theirs, and nobody reads what somebody else did.
    expect((await note(fx.woA, r.id, 'seen')).error?.code).toBe('42501');
    expect((await note(fx.trainerA, r.id, 'last_step', -1)).error?.code).toBe(
      '42501',
    );
    expect(
      (
        await fx.trainerB.client
          .from('po_release_views')
          .select('user_id')
          .eq('release_id', r.id)
      ).data,
    ).toEqual([]);
    for (const who of [fx.trainerA, fx.po]) {
      expect(
        (
          await who.client
            .from('po_release_views')
            .update({ seen_at: null })
            .eq('release_id', r.id)
        ).error,
      ).toBeTruthy();
      expect(
        (
          await who.client
            .from('po_releases')
            .update({ status: 'draft' })
            .eq('id', r.id)
        ).error,
      ).toBeTruthy();
    }
    // Taken down, changed and out again: whoever finished it is not asked a second time, as the owner is told.
    rev = (await d.move(r.id, 'archived', rev)).revision!;
    rev = (await d.move(r.id, 'draft', rev)).revision!;
    expect((await d.publish(r, [all('trainer')], rev)).status).toBe('ok');
    expect(await state()).toMatchObject({
      seenAt: expect.any(String),
      finishedAt: expect.any(String),
    });
    expect(await reach()).toMatchObject({ views: 1, completions: 1 });
    const told = (await fx.po.client.rpc('po_release_history', { p_id: r.id }))
      .data as { events: { to: string; reach?: { completions: number } }[] };
    expect(told.events.find((e) => e.to === 'archived')?.reach).toMatchObject({
      completions: 1,
    });
  });

  it('marks what went out before somebody joined, so a newcomer starts with a clean page', async () => {
    const r = make([all('trainer')]);
    await putRelease(
      fx.po.client,
      db,
      r,
      [all('trainer')],
      'published',
      Date.now() - 40 * 86_400_000,
    );
    const got = (await news(fx.trainerA, 'trainer', fx.wsA.id)).releases.find(
      (x) => x.id === r.id,
    )!;
    expect(got.viewerState).toMatchObject({ before: true, seenAt: null });
  });
});

describe('the owner’s side', () => {
  it('belongs to the platform owner alone', async () => {
    const r = make([all('trainer')]);
    const d = desk(fx.po.client);
    await d.save(r, [], 0);
    const w = randomUUID();
    const calls: [string, Record<string, unknown>][] = [
      ['po_release_catalog', {}],
      [
        'po_save_release_draft',
        { p_release: r, p_targets: [], p_revision: 1, p_writer: w, p_seq: 1 },
      ],
      [
        'po_publish_release',
        {
          p_release: r,
          p_targets: [all('trainer')],
          p_revision: 1,
          p_writer: w,
          p_seq: 1,
          p_key: w,
          p_at: null,
        },
      ],
      ['po_check_release_publish', { p_id: r.id, p_key: randomUUID() }],
      ['po_move_release', { p_id: r.id, p_to: 'archived', p_revision: 1 }],
      ['po_release_audience', { p_workspaces: null }],
      ['po_release_history', { p_id: r.id }],
      ['po_delete_release', { p_id: r.id }],
    ];
    for (const [name, who] of [
      ['owner', fx.woA.client],
      ['trainer', fx.trainerA.client],
      ['sales', fx.salesA.client],
      ['client', clientOn.client],
      ['nobody', anonClient()],
    ] as const) {
      for (const [fn, args] of calls)
        expect((await who.rpc(fn, args)).error?.code, `${name} ${fn}`).toBe(
          '42501',
        );
      for (const table of ['po_releases', 'po_release_targets'])
        expect(
          (await who.from(table).select('*')).data ?? [],
          `${name} ${table}`,
        ).toEqual([]);
    }
    expect((await stored(r.id)).status).toBe('draft');
  });

  it('keeps the inner helpers out of everybody’s reach', async () => {
    const rows = await db<{ name: string; roles: string[] }[]>`
      select p.oid::regprocedure::text as name,
        array(select r from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r, p.oid, 'execute')) as roles
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public','app_private') and p.proname in ('my_release_places','my_releases','release_screens','can_read_release_media',
        'release_write_ok','release_reach','release_note_change','release_put_targets','release_content','po_read_eligible_releases','po_record_release_state',
        'po_save_release_draft','po_publish_release','po_check_release_publish','po_move_release','po_release_catalog','po_release_audience','po_release_history','po_save_release','po_release_reach')`;
    expect(rows).toHaveLength(18);
    for (const { name, roles } of rows)
      expect(roles, name).toEqual(
        name.startsWith('app_private') &&
          !name.includes('can_read_release_media')
          ? []
          : ['authenticated'],
      );
    const grants =
      await db`select grantee, table_name, privilege_type from information_schema.role_table_grants
      where table_name in ('po_releases','po_release_targets','po_release_views') and grantee in ('anon','authenticated') and privilege_type <> 'SELECT'`;
    expect(grants).toHaveLength(0);
  });
});
