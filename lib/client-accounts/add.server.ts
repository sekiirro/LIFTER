import 'server-only';
import { cookies } from 'next/headers';
import { getActor } from '../auth/actor';
import { authorize } from '../auth/authorize';
import { LOCALE_COOKIE, parseLocale } from '../design/preferences';
import { linkOffersOf } from '../packages/owner-offers';
import {
  linksOwner,
  readOwnerOffers,
} from '../platform-owner/registration-links.server';
import { isUuid } from '../registration-links/validation';
import { createSessionClient } from '../supabase/server';
import { GROUP, MAX_ASKED, type Added, type AddFirst, type InUse } from './add';
import { parseManualClientRequest } from './manual-create-contract';
import {
  internationalPhone,
  normalizePhone,
  phoneCountryOptions,
} from './phone';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
const record = (v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
const text = (v: unknown, max = 300) =>
  typeof v === 'string' && v.length <= max ? v : null;

/** Whoever may add people to this gym, with their own database session. The database decides again on every call. */
async function owner(ws: unknown): Promise<Session | null> {
  const actor = isUuid(ws) ? await getActor() : null;
  if (
    !actor ||
    (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner') ||
    !authorize(actor, 'approve_registration', ws as string)
  )
    return null;
  return createSessionClient();
}
const language = async () =>
  parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
const numberOf = (country: unknown, typed: unknown) =>
  country === ''
    ? internationalPhone(typed)
    : normalizePhone(JSON.stringify({ country, nationalNumber: typed }));

/** What the window needs before the first step: what is on sale, and the countries of a number. */
export async function readAddFirst(
  ws: unknown,
): Promise<AddFirst | 'denied' | null> {
  if (!isUuid(ws)) return 'denied';
  try {
    const all = await readOwnerOffers(await linksOwner(), ws);
    if (all === 'denied') return 'denied';
    return (
      all && {
        offers: linkOffersOf(all),
        countries: phoneCountryOptions(await language()),
      }
    );
  } catch {
    return null;
  }
}

/** Which of these people's numbers, addresses and usernames are in use. null: it could not be asked. */
export async function readInUse(
  ws: unknown,
  people: unknown,
): Promise<InUse[] | null> {
  if (
    !Array.isArray(people) ||
    !people.length ||
    people.length > MAX_ASKED ||
    people.some((p) => !record(p))
  )
    return null;
  try {
    const client = await owner(ws);
    if (!client) return null;
    const asked = people.map((x) => {
      const p = record(x)!;
      return {
        email: text(p.email) ?? '',
        phone: p.phone ? numberOf(p.country, p.phone) : '',
        username: text(p.username) ?? '',
      };
    });
    const { data, error } = await client.rpc('manual_client_known', {
      p_workspace_id: ws,
      p_people: asked.map((p) => ({ ...p, phone: p.phone ?? '' })),
    });
    if (error || !Array.isArray(data) || data.length !== asked.length)
      return null;
    return data.map((d, i) => {
      const got = record(d) ?? {};
      const out: InUse = {};
      for (const k of ['phone', 'email', 'username'] as const)
        if (got[k] === 'here' || got[k] === 'taken') out[k] = got[k];
      if (asked[i]!.phone === null) out.phone = 'format';
      return out;
    });
  } catch {
    return null;
  }
}

/** Other usernames for one nobody chose: the same beginning, with a number behind it. */
const spares = (username: string) =>
  Array.from({ length: 4 }, () => {
    const n = String(
      100 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 9900),
    );
    return `${username.slice(0, 20 - n.length)}${n}`;
  });

async function addOne(
  client: Session,
  ws: string,
  value: unknown,
  locale: string,
): Promise<Added> {
  const p = record(value);
  if (!p || !isUuid(p.key)) return { status: 'refused' };
  const phone = numberOf(p.country, p.phone);
  if (!phone) return { status: 'taken', taken: { phone: 'format' } };
  const r = parseManualClientRequest({
    workspaceId: ws,
    packageVersionId: p.versionId,
    fields: {
      name: p.name,
      email: p.email,
      phone,
      password: p.password,
      dateOfBirth: p.birth,
      username: p.username,
      telegramUsername: p.telegram,
    },
    installments: p.parts,
  });
  if (!r) return { status: 'refused' };
  try {
    const { data, error } = await client.rpc('manual_client_create_once', {
      p_request_key: p.key,
      request: {
        workspace_id: ws,
        package_version_id: r.packageVersionId,
        fields: {
          name: r.fields.name,
          date_of_birth: r.fields.dateOfBirth,
          username: r.fields.username,
          telegram_username: r.fields.telegramUsername,
          email: r.fields.email,
          phone: r.fields.phone,
          password: r.fields.password,
          locale,
        },
        installments:
          r.installments?.map((x) => ({
            seq: x.seq,
            amount_minor: x.amountMinor,
            due_offset_days: x.dueOffsetDays,
          })) ?? null,
      },
      p_spare: p.chosen === true ? [] : spares(r.fields.username),
    });
    const a = error ? null : record(data);
    if (a?.status === 'ok' && typeof a.client_id === 'string')
      return {
        status: 'in',
        id: a.client_id,
        username:
          typeof a.username === 'string' ? a.username : r.fields.username,
        kept: a.password_kept === true,
      };
    if (a?.status === 'key_used') return { status: 'earlier' };
    if (a?.status === 'duplicate') {
      const f = a.field;
      if (f !== 'phone' && f !== 'email' && f !== 'username')
        return { status: 'refused' };
      const known = await readInUse(ws, [p]);
      return {
        status: 'taken',
        taken: { ...known?.[0], [f]: known?.[0]?.[f] ?? 'taken' },
      };
    }
    if (a?.status === 'invalid_input' || a?.status === 'not_permitted') {
      /* The database says no without saying to what. A package that isn't sold here any more is the usual reason. */
      const all = await readOwnerOffers(await linksOwner(), ws);
      if (
        all &&
        all !== 'denied' &&
        !linkOffersOf(all).some((o) => o.versionId === r.packageVersionId)
      )
        return { status: 'gone' };
      return {
        status: a.status === 'not_permitted' ? 'denied' : 'refused',
      };
    }
    return { status: 'unsure' };
  } catch {
    return { status: 'unsure' };
  }
}
/** A few people, one after another; each is saved or not on their own. null: these are not a few people. */
export async function addPeople(
  ws: unknown,
  people: unknown,
): Promise<Added[] | null> {
  if (!Array.isArray(people) || !people.length || people.length > GROUP)
    return null;
  let client: Session | null;
  try {
    client = await owner(ws);
  } catch {
    return people.map(() => ({ status: 'unsure' }));
  }
  if (!client) return people.map(() => ({ status: 'denied' }));
  const locale = await language();
  const out: Added[] = [];
  for (const p of people) {
    let a = await addOne(client, ws as string, p, locale);
    if (a.status === 'unsure')
      a = await addOne(client, ws as string, p, locale);
    out.push(a);
    /* No right any more: nobody after this one gets in either. */
    if (a.status === 'denied') {
      while (out.length < people.length) out.push({ status: 'denied' });
      break;
    }
  }
  return out;
}
