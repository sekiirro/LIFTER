import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type postgres from 'postgres';
import {
  clientNotesFixture,
  type ClientNotesFixture,
} from './client-notes-fixture';

/* 20270310000000 and 20270310001000: whose book a workspace's clients get, and the designs only the Platform Owner brings in.
   Every case is rolled back. */
type Tx = postgres.TransactionSql;
type Json = postgres.JSONValue;
let fixture: ClientNotesFixture;
let f: Pick<
  ClientNotesFixture['context'],
  'wsA' | 'wsB' | 'trainerA' | 'trainerB' | 'po' | 'woA' | 'salesA'
>;
let who: { po: string; owner: string; client: string };
const ROLLBACK = 'plan_books_rollback';

beforeAll(async () => {
  fixture = await clientNotesFixture();
  f = fixture.context;
  const [client] =
    await fixture.db`select auth_user_id from public.clients where id=${fixture.clientId}`;
  who = {
    po: f.po.userId,
    owner: f.woA.userId,
    client: client!.auth_user_id as string,
  };
});
afterAll(async () => fixture?.close());

const as = async (tx: Tx, id: string | null) => {
  await tx`select set_config('role', ${id ? 'authenticated' : 'anon'}, true)`;
  await tx`select set_config('request.jwt.claims', ${JSON.stringify(id ? { sub: id, role: 'authenticated' } : { role: 'anon' })}, true)`;
};
const alone = (tx: Tx) => tx`select set_config('role', 'postgres', true)`;
/** Runs, then takes everything back. */
const once = (body: (tx: Tx) => Promise<void>) =>
  expect(
    fixture.db.begin(async (tx) => {
      /* Only an approved client may hold a book. How one is approved is another test's subject. */
      await tx`set local session_replication_role = replica`;
      await tx`update public.clients set approval_state='approved' where id=${fixture.clientId}`;
      await tx`set local session_replication_role = origin`;
      await body(tx);
      throw new Error(ROLLBACK);
    }),
  ).rejects.toThrow(ROLLBACK);
/** One statement that must be refused, without ending the case. */
const refused = (tx: Tx, code: string, run: (point: Tx) => Promise<unknown>) =>
  expect(
    tx.savepoint((point) => run(point as unknown as Tx)),
  ).rejects.toMatchObject({ code });

const HASH = 'a'.repeat(64);
const page = (role: string, area = [8, 9, 104, 182]) => ({
  role,
  area,
  ink: 'dark',
});
const PAGES: Json = [page('cover'), page('inside')];
const slot = (templateId: string) => ({
  edition: 2,
  templateId,
  colorMode: 'workspace',
  accentColor: null,
});
const own = (artwork: string) => ({ ...slot('own'), artwork });
const books = (nutrition: Json, workout: Json = slot('pulse')): Json => ({
  schemaVersion: 2,
  nutrition,
  workout,
  useWorkspaceLogo: true,
  showCover: true,
  localeMode: 'client',
});
const FIRST: Json = {
  schemaVersion: 1,
  nutrition: {
    templateId: 'elite',
    colorMode: 'custom',
    accentColor: '#AABBCC',
  },
  workout: { templateId: 'spectrum', colorMode: 'template', accentColor: null },
  useWorkspaceLogo: false,
  showCover: true,
  localeMode: 'ar',
};

const begin = async (tx: Tx, ws: string, pages: Json = PAGES, name = 'a.pdf') =>
  (
    await tx`select public.po_book_artwork_begin(${ws}, ${name}, ${tx.json(pages)}) as id`
  )[0]!.id as string;
const expectFile = async (tx: Tx, ws: string, id: string, n: number) =>
  (
    await tx`select public.po_book_artwork_expect(${ws}, ${id}, ${n}, ${HASH}, ${10 + n},
      ${n ? 'image/webp' : 'application/pdf'}, ${n ? 1425 : null}, ${n ? 2375 : null}) as name`
  )[0]!.name as string;
const put = (tx: Tx, name: string, size: number, type: string) =>
  tx`insert into storage.objects(bucket_id, name, metadata)
    values ('book-artwork', ${name}, ${tx.json({ size, mimetype: type })})`;
/** A whole design, brought in the way the server does it. */
const design = async (tx: Tx, ws: string) => {
  await as(tx, who.po);
  const id = await begin(tx, ws);
  const names: string[] = [];
  for (const n of [0, 1, 2]) {
    const name = await expectFile(tx, ws, id, n);
    await put(tx, name, 10 + n, n ? 'image/webp' : 'application/pdf');
    names.push(name);
  }
  await tx`select public.po_book_artwork_finish(${ws}, ${id})`;
  return { id, names };
};
const save = async (tx: Tx, ws: string, revision: number, config: Json) =>
  Number(
    (
      await tx`select public.po_document_draft_save(${ws}, ${revision}, ${tx.json(config)}) as r`
    )[0]!.r,
  );
const publish = (tx: Tx, ws: string, revision: number) =>
  tx`select public.po_document_publish(${ws}, ${revision})`;
const given = async (tx: Tx, ws: string) =>
  (await tx`select public.document_config_current_read(${ws}) as c`)[0]!
    .c as Record<string, unknown> | null;
const seen = async (tx: Tx, names: string[]) =>
  (
    await tx`select name from storage.objects where bucket_id='book-artwork' and name = any(${names}) order by name`
  ).map((row) => row.name as string);
const readable = async (tx: Tx, id: string) =>
  (await tx`select public.book_artwork_read(${id}) as a`)[0]!.a as {
    pages: unknown[];
  } | null;
const others = () =>
  [
    who.owner,
    f.trainerA.userId,
    f.salesA.userId,
    f.trainerB.userId,
    who.client,
  ] as const;

describe('the book of a workspace', () => {
  it('is LIFTER’s new one, without a row, where nothing was ever published', () =>
    once(async (tx) => {
      await as(tx, who.po);
      const [row] =
        await tx`select public.po_document_draft_read(${f.wsA.id}) as d`;
      expect(row!.d).toMatchObject({
        revision: 0,
        hasDraft: false,
        published: null,
        config: { schemaVersion: 2, nutrition: { edition: 2 } },
      });
      await as(tx, who.client);
      expect(await given(tx, f.wsA.id)).toBeNull();
    }));

  it('stays what was published in the first edition, whatever the draft becomes, until it is published again', () =>
    once(async (tx) => {
      await alone(tx);
      await tx`insert into app_private.po_document_publications(workspace_id, sequence, config, published_by)
        values (${f.wsA.id}, 1, ${tx.json(FIRST)}, ${who.po})`;
      await as(tx, who.po);
      const next = books(slot('spectrum'));
      const revision = await save(tx, f.wsA.id, 0, next);
      for (const id of [who.client, f.trainerA.userId]) {
        await as(tx, id);
        expect(await given(tx, f.wsA.id)).toEqual(FIRST);
      }
      await as(tx, who.po);
      await publish(tx, f.wsA.id, revision);
      await as(tx, who.client);
      expect(await given(tx, f.wsA.id)).toEqual(next);
    }));

  it('refuses a configuration that names an edition or a design that does not exist', () =>
    once(async (tx) => {
      await as(tx, who.po);
      for (const wrong of [
        books({ ...slot('pulse'), edition: 3 }),
        books({ ...slot('own') }),
        books(own('../../secret')),
        books(own(randomUUID())),
        books({ ...own(randomUUID()), colorMode: 'custom' }),
        { ...(FIRST as object), nutrition: own(randomUUID()) },
      ])
        await refused(tx, '22023', (p) =>
          save(p, f.wsA.id, 0, wrong as unknown as Json),
        );
    }));

  it('says its name, colour and logo only to people of that workspace', () =>
    once(async (tx) => {
      const ask = async () =>
        (
          await tx`select public.workspace_book_brand_read(${f.wsA.id}) as b`
        )[0]!.b as { name: string } | null;
      for (const id of [who.po, who.owner, f.trainerA.userId, who.client]) {
        await as(tx, id);
        expect((await ask())?.name).toBeTruthy();
      }
      await as(tx, f.trainerB.userId);
      expect(await ask()).toBeNull();
      await as(tx, null);
      await refused(
        tx,
        '42501',
        (p) => p`select public.workspace_book_brand_read(${f.wsA.id})`,
      );
    }));
});

describe('a design from a PDF', () => {
  it('is brought in by the Platform Owner and nobody else', () =>
    once(async (tx) => {
      const { id, names } = await design(tx, f.wsA.id);
      const ws = f.wsA.id;
      const calls: ((p: Tx) => Promise<unknown>)[] = [
        (p) => begin(p, ws),
        (p) => expectFile(p, ws, id, 0),
        (p) => p`select public.po_book_artwork_finish(${ws}, ${id})`,
        (p) => p`select public.po_book_artworks_read(${ws})`,
        (p) => p`select public.po_book_artwork_put_away(${ws}, ${id})`,
        (p) => save(p, ws, 0, books(own(id))),
        (p) => publish(p, ws, 1),
        (p) => put(p, `${ws}/${id}/page-3.webp`, 1, 'image/webp'),
        (p) => p`select 1 from app_private.po_book_artworks`,
      ];
      for (const person of [...others(), null]) {
        await as(tx, person);
        for (const call of calls) await refused(tx, '42501', call);
        expect(await seen(tx, names)).toEqual([]);
        await refused(tx, '42501', async (p) => {
          if (await readable(p, id)) throw new Error('readable');
          throw Object.assign(new Error('nothing'), { code: '42501' });
        });
      }
    }));

  it('is only what was announced, and never changes once it is whole', () =>
    once(async (tx) => {
      await as(tx, who.po);
      const ws = f.wsA.id;
      const id = await begin(tx, ws);
      const stranger = (name: string) => (p: Tx) =>
        put(p, name, 1, 'image/webp');
      await refused(tx, '42501', stranger(`${ws}/${id}/page-9.webp`));
      await refused(tx, '42501', stranger(`${ws}/${randomUUID()}/page-1.webp`));
      await refused(tx, '42501', stranger(`${f.wsB.id}/${id}/page-1.webp`));
      const finish = (p: Tx) =>
        p`select public.po_book_artwork_finish(${ws}, ${id})`;
      await refused(tx, '55000', finish);
      const names: string[] = [];
      for (const n of [0, 1, 2]) names.push(await expectFile(tx, ws, id, n));
      await put(tx, names[0]!, 10, 'application/pdf');
      await put(tx, names[1]!, 11, 'image/webp');
      await refused(tx, '55000', finish);
      /* The right name with something else in it. */
      await tx
        .savepoint(async (point) => {
          const p = point as unknown as Tx;
          await put(p, names[2]!, 999, 'image/webp');
          await refused(p, '55000', finish);
          throw new Error(ROLLBACK);
        })
        .catch((e: Error) => expect(e.message).toBe(ROLLBACK));
      await put(tx, names[2]!, 12, 'image/webp');
      await finish(tx);
      await refused(tx, '22023', (p) => expectFile(p, ws, id, 1));
      await refused(tx, '42501', stranger(`${ws}/${id}/page-1.png`));
      /* No policy lets anybody change or delete a file: the statements find nothing. */
      expect(
        await tx`update storage.objects set name = name || 'x' where bucket_id='book-artwork' and name = any(${names}) returning 1`,
      ).toEqual([]);
    }));

  it('is refused when its pages leave no room for a plan', () =>
    once(async (tx) => {
      await as(tx, who.po);
      for (const pages of [
        [page('cover')],
        [page('inside'), page('cover')],
        [page('cover'), page('inside', [8, 9, 104, 90])],
        [page('cover'), page('inside', [0, 0, 120, 200])],
        [page('cover'), { ...page('inside'), src: 'https://example.test' }],
        [page('cover'), page('inside'), page('inside')],
        'pages',
      ])
        await refused(tx, '22023', (p) => begin(p, f.wsA.id, pages as Json));
      for (const name of ['', '../a.pdf', 'a\nb.pdf', 'x'.repeat(161)])
        await refused(tx, '22023', (p) => begin(p, f.wsA.id, PAGES, name));
      await refused(tx, '22023', (p) => begin(p, randomUUID()));
    }));

  it('belongs to one workspace', () =>
    once(async (tx) => {
      const { id } = await design(tx, f.wsA.id);
      await refused(tx, '22023', (p) => save(p, f.wsB.id, 0, books(own(id))));
      await refused(
        tx,
        '22023',
        (p) => p`select public.po_book_artwork_put_away(${f.wsB.id}, ${id})`,
      );
      const [row] =
        await tx`select public.po_book_artworks_read(${f.wsB.id}) as all`;
      expect(row!.all).toEqual([]);
    }));

  it('reaches clients and staff only while it is published, and the uploaded file never', () =>
    once(async (tx) => {
      const ws = f.wsA.id;
      const { id, names } = await design(tx, ws);
      let revision = await save(tx, ws, 0, books(own(id)));
      const inside = [who.client, f.trainerA.userId];
      const nothing = async () => {
        for (const person of inside) {
          await as(tx, person);
          expect(await readable(tx, id)).toBeNull();
          expect(await seen(tx, names)).toEqual([]);
        }
      };
      /* A draft is nobody's business. */
      await nothing();
      expect(await given(tx, ws)).toBeNull();
      await as(tx, who.po);
      expect(await seen(tx, names)).toHaveLength(3);
      await publish(tx, ws, revision);
      for (const person of inside) {
        await as(tx, person);
        expect((await readable(tx, id))?.pages).toHaveLength(2);
        expect(await seen(tx, names)).toEqual(names.slice(1).sort());
      }
      await as(tx, f.trainerB.userId);
      expect(await readable(tx, id)).toBeNull();
      expect(await seen(tx, names)).toEqual([]);
      /* Another design is chosen, but only published a moment later. */
      await as(tx, who.po);
      revision = await save(tx, ws, revision, books(slot('elite')));
      await as(tx, who.client);
      expect(await readable(tx, id)).not.toBeNull();
      await as(tx, who.po);
      await publish(tx, ws, revision);
      await nothing();
    }));

  it('cannot be put away while a book uses it, and is kept when it is', () =>
    once(async (tx) => {
      const ws = f.wsA.id;
      const { id, names } = await design(tx, ws);
      const away = (p: Tx) =>
        p`select public.po_book_artwork_put_away(${ws}, ${id})`;
      let revision = await save(tx, ws, 0, books(slot('pulse'), own(id)));
      await refused(tx, '55006', away);
      await publish(tx, ws, revision);
      revision = await save(tx, ws, revision, books(slot('elite')));
      await refused(tx, '55006', away);
      await publish(tx, ws, revision);
      await away(tx);
      await refused(tx, '22023', (p) => save(p, ws, revision, books(own(id))));
      expect(await seen(tx, names)).toHaveLength(3);
      await alone(tx);
      expect(
        (
          await tx`select action from public.audit_events where workspace_id=${ws} and target_id=${id} order by occurred_at, action`
        ).map((row) => row.action),
      ).toEqual(['po_document.design_added', 'po_document.design_put_away']);
    }));
});
