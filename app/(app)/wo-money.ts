'use server';

/**
 * A gym owner's Money and Payments ask and act here; one client's plan and upgrade also for the platform owner (UpgradeWindow). Reads are bounded and one gym's; a payment goes through the service that
 * already owns recording, an upgrade through the shared upgrade of both owners. Both are safe to send twice under the same key.
 */
import type { Answer } from '../../components/home/day/model';
import type { Keep, PayPage } from '../../components/money/book';
import type {
  Month,
  Offer,
  Open,
  OpenKind,
  OpenPage,
  Plan,
  Step,
  Upgrade,
} from '../../components/money/model';

const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;
const DAY = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const id = (x: unknown): x is string => typeof x === 'string' && UUID.test(x);
const page = (size: unknown) =>
  Math.min(50, Math.max(1, Math.trunc(Number(size)) || 20));

/* What only a server has is brought in when it is needed, so a test of the page never meets it. */
async function mine(
  who: string,
  ws: string,
  may: 'mayRead' | 'mayUpgrade' = 'mayRead',
) {
  const [{ getActor }, read, shape] = await Promise.all([
    import('../../lib/auth/actor'),
    import('../../lib/owner-money/read.server'),
    import('../../lib/owner-money/shape'),
  ]);
  const actor = await getActor();
  return actor &&
    !actor.deleted &&
    actor.userId === who &&
    id(ws) &&
    read[may](actor, ws)
    ? { ...read, ...shape }
    : null;
}

export async function readMoneyAction(
  who: string,
  ws: string,
  month: string,
  withOpen: boolean,
): Promise<{ today: string; month: Month; open: Open | null } | null> {
  if (!MONTH.test(month)) return null;
  const s = await mine(who, ws);
  if (!s) return null;
  const [a, b] = await Promise.all([
    s.askMoney('wo_money_month', { p_workspace: ws, p_month: `${month}-01` }),
    withOpen ? s.askMoney('wo_money_open', { p_workspace: ws }) : null,
  ]);
  const got = s.monthFrom(a);
  const open = withOpen ? s.openFrom(b) : null;
  return got && (!withOpen || open) ? { ...got, open } : null;
}
export async function readMonthsAction(
  who: string,
  ws: string,
): Promise<{ month: string; net: number; paid: number }[] | null> {
  const s = await mine(who, ws);
  return s
    ? s.monthsFrom(await s.askMoney('wo_money_months', { p_workspace: ws }))
    : null;
}
export async function readLinesAction(
  who: string,
  ws: string,
  month: string,
  keep: Keep,
  q: string,
  at: number,
  size: number,
  asked: string | null,
): Promise<PayPage | null> {
  if (!MONTH.test(month)) return null;
  const s = await mine(who, ws);
  if (!s) return null;
  return s.linesFrom(
    await s.askMoney('wo_money_lines', {
      p_workspace: ws,
      p_month: `${month}-01`,
      p_day: Number.isSafeInteger(keep?.day) ? keep.day : null,
      p_pack: id(keep?.pack) ? keep.pack : null,
      p_search: String(q ?? '').slice(0, 80) || null,
      p_page: Math.max(1, Math.trunc(Number(at)) || 1),
      p_size: page(size),
      p_asked: id(asked) ? asked : null,
    }),
  );
}
export async function readOpenPageAction(
  who: string,
  ws: string,
  kind: OpenKind,
  q: string,
  at: number,
  size: number,
  today: string,
): Promise<OpenPage | null> {
  if (!DAY.test(today)) return null;
  const s = await mine(who, ws);
  if (!s) return null;
  return s.openPageFrom(
    await s.askMoney('wo_money_open_page', {
      p_workspace: ws,
      p_kind: kind,
      p_search: String(q ?? '').slice(0, 80) || null,
      p_page: Math.max(1, Math.trunc(Number(at)) || 1),
      p_size: page(size),
    }),
    today,
  );
}
export async function readPlanAction(
  who: string,
  ws: string,
  open: string,
): Promise<Plan | null> {
  if (!id(open)) return null;
  const s = await mine(who, ws, 'mayUpgrade');
  return s
    ? s.planFrom(
        await s.askMoney('wo_money_plan', { p_workspace: ws, p_id: open }),
        open,
      )
    : null;
}
export async function readUpgradesAction(
  who: string,
  ws: string,
  sub: string,
): Promise<Upgrade | null> {
  if (!id(sub)) return null;
  const s = await mine(who, ws, 'mayUpgrade');
  return s
    ? s.upgradeFrom(
        await s.askMoney('staff_upgrade_options', {
          p_workspace: ws,
          p_subscription: sub,
        }),
      )
    : null;
}

export async function recordMoneyAction(
  who: string,
  ws: string,
  plan: Pick<Plan, 'sub' | 'clientId' | 'cur'>,
  step: Pick<Step, 'id' | 'seq' | 'minor' | 'revision' | 'tail'>,
  on: string,
  key: string,
): Promise<Answer> {
  if (!id(plan?.sub) || !id(plan.clientId) || !id(step?.id) || !id(key))
    return 'changed';
  if (!DAY.test(on) || !Number.isSafeInteger(step.minor)) return 'changed';
  const s = await mine(who, ws);
  if (!s) return 'denied';
  const [{ executeRegistrationApprovalAction }, { answerOf }] =
    await Promise.all([
      import('../../lib/registration-approval/service'),
      import('../../lib/owner-operations/home-day'),
    ]);
  const got = await executeRegistrationApprovalAction('collect', {
    workspaceId: ws,
    clientId: plan.clientId,
    subscriptionId: plan.sub,
    obligationId: step.id,
    requestKey: key,
    expectedInstallmentSeq: step.seq,
    expectedRevision: step.revision,
    expectedPreviousEventId: step.tail,
    expectedAmountMinor: String(step.minor),
    currency: plan.cur ?? 'EGP',
    collectedOn: on,
    paymentConfirmed: true,
  });
  const answer = answerOf(got.status);
  if (answer !== 'stale') return answer;
  /* Somebody was first, or something about it changed. Only the first may be called done. */
  const now = await readPlanAction(who, ws, step.id);
  return now?.steps.find((x) => x.id === step.id)?.paid ? 'already' : 'changed';
}
export async function upgradeMoneyAction(
  who: string,
  ws: string,
  plan: Pick<Plan, 'sub' | 'clientId' | 'cur'>,
  offer: Pick<Offer, 'id' | 'add'>,
  rev: number,
  key: string,
): Promise<Answer> {
  if (![plan?.sub, plan?.clientId, offer?.id, key].every(id)) return 'changed';
  if (
    !Number.isSafeInteger(offer.add) ||
    offer.add < 0 ||
    !Number.isSafeInteger(rev)
  )
    return 'changed';
  const s = await mine(who, ws, 'mayUpgrade');
  if (!s) return 'denied';
  const { data, code, message } = await s.tellMoney('po_finance_upgrade', {
    p_upgrade: {
      ws,
      client: plan.clientId,
      sub: plan.sub,
      offer: offer.id,
      add: String(offer.add),
      cur: plan.cur ?? 'EGP',
      rev: String(rev),
      key,
    },
  });
  if (code === '42501') return 'denied';
  if (message.includes('upgrade_price_changed')) return 'changed';
  if (code) return 'lost';
  switch ((data as { status?: string } | null)?.status) {
    case 'ok':
      return 'done';
    case 'changed':
    case 'conflict':
    case 'invalid_input':
      return 'changed';
    case 'not_permitted':
      return 'denied';
    default:
      return 'lost';
  }
}
