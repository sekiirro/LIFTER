import 'server-only';
import type { Month, Slice } from '../../components/po/finance/port';
import { pointsMonthOf } from '../../components/po/finance/model';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import {
  cairoDay,
  clientsFrom,
  duesFrom,
  linesFrom,
  peopleFrom,
  plansFrom,
  pricesFrom,
  ratesFrom,
  salariesFrom,
  workspacesFrom,
  yearFrom,
} from './finance';

type Client = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
type Raw = Record<string, unknown>;
const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;
/** More than this at once is nobody's page. */
const MANY = 8;

/** The signed-in Platform Owner's own database session, or null. The database asks once more. */
export async function financeOwner(): Promise<Client | null> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}

/** Some months, and with `all` everything that is open and the year. All of it, or null. */
export async function readFinance(
  client: Client,
  months: readonly string[],
  all: boolean,
): Promise<Slice | null> {
  const today = cairoDay();
  const wanted = [...new Set(months)].filter(
    (m) => MONTH.test(m) && m <= today.slice(0, 7),
  );
  if (!wanted.length || wanted.length > MANY) return null;
  const ask = async (name: string, args: Raw = {}): Promise<Raw> => {
    const { data, error } = await client.rpc(name, args);
    if (error || (data as Raw | null)?.status !== 'ok')
      throw new Error(`${name}: ${error?.code ?? 'no answer'}`);
    return data as Raw;
  };
  try {
    const [open, year, ...read] = await Promise.all([
      all ? ask('po_finance_open') : null,
      all
        ? ask('po_finance_year', { p_month: `${today.slice(0, 7)}-01` })
        : null,
      ...wanted.map((m) =>
        Promise.all([
          ask('po_finance_month', { p_month: `${m}-01` }),
          ask('po_payroll_month', { p_month: `${m}-01`, p_employee_ids: null }),
          ask('po_points_pay', {
            p_points_month: `${pointsMonthOf(m)}-01`,
            p_employee_ids: null,
            p_trial_minor: null,
          }),
          ask('po_finance_people', { p_month: `${m}-01` }),
        ]),
      ),
    ]);
    const parts: Record<string, Month> = {};
    wanted.forEach((m, i) => {
      const [money, payroll, points, people] = read[i]!;
      parts[m] = {
        ...linesFrom(money.lines),
        ...salariesFrom(m, payroll, points, people),
      };
    });
    const people = read[read.length - 1]![3];
    const sources = [...read.map((r) => r[0]), ...(open ? [open] : [])];
    return {
      today,
      clients: Object.assign({}, ...sources.map((s) => clientsFrom(s.clients))),
      plans: Object.assign({}, ...sources.map((s) => plansFrom(s.plans))),
      months: parts,
      people: peopleFrom(people, parts),
      prices: pricesFrom(people.values),
      rates: ratesFrom(read[read.length - 1]![0].rates),
      ...(open
        ? {
            open: {
              workspaces: workspacesFrom(open.workspaces),
              dues: duesFrom(open.dues),
            },
          }
        : {}),
      ...(year ? { year: yearFrom(year) } : {}),
    };
  } catch (e) {
    console.error('finance_read_failed', e instanceof Error ? e.message : e);
    return null;
  }
}
