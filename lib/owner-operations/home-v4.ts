import 'server-only';

type RpcClient = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: unknown }>;
};

export type WoHomeV4RegistrationItem = {
  id: string;
  client_id: string;
  name: string;
  username: string | null;
  days: number;
  amount_minor: string | null;
  currency: string | null;
  package_name: string | null;
  signed_up_on: string;
};

export type WoHomeV4InstallmentItem = {
  id: string;
  client_id: string;
  name: string;
  username: string | null;
  days: number;
  amount_minor: string;
  currency: string;
  package_name: string | null;
  part: [number, number];
  due_on: string;
  subscription_id: string;
  seq: number;
  revision: number;
  tail_event_id: string | null;
};

export type WoHomeV4WorkKind = 'checkin' | 'plan' | 'swap';

export type WoHomeV4OwnWorkItem = {
  client_id: string;
  name: string;
  username: string | null;
  kind: WoHomeV4WorkKind;
  days: number;
  since: string;
};

export type WoHomeV4CoachWorkItem = {
  client_id: string;
  name: string;
  kind: WoHomeV4WorkKind;
  days: number;
  since: string;
};

export type WoHomeV4CoachItem = {
  id: string;
  name: string;
  look: Record<string, unknown> | null;
  clients: number;
  waiting_count: number;
  oldest_days: number | null;
  oldest_items: WoHomeV4CoachWorkItem[];
};

export type WoHomeV4TurnsPayload = {
  status: 'ok';
  as_of: string;
  today: string;
  you: {
    count: number;
    approvals: number | null;
    payments: number | null;
    works: number;
    registrations: WoHomeV4RegistrationItem[];
    installments: WoHomeV4InstallmentItem[];
    own_work: WoHomeV4OwnWorkItem[];
  };
  coaches: {
    total_coaches: number;
    unassigned_clients: number;
    waiting_total: number;
    more: { coaches: number; waiting: number };
    items: WoHomeV4CoachItem[];
  };
};

export type WoHomeV4UnratedCurrency = {
  currency: string;
  amount_minor: string;
  count: number;
};

export type WoHomeV4MonthData = {
  month: string;
  paid_minor: string;
  share_minor: string;
  stays_minor: string;
  back_minor: string;
  previous_minor: string | null;
  unrated: WoHomeV4UnratedCurrency[];
  days: string[];
  before: string[];
};

export type WoHomeV4MonthPayload = {
  status: 'ok';
  as_of: string;
  today: string;
  month: WoHomeV4MonthData | null;
};

export type WoHomeV4EndingPerson = {
  subscription_id: string;
  client_id: string;
  name: string;
  username: string | null;
  package_name: string | null;
};

export type WoHomeV4EndingDay = {
  day: string;
  days_left: number;
  urgent: boolean;
  count: number;
  people: WoHomeV4EndingPerson[];
};

export type WoHomeV4PackageSlice = {
  package_id: string;
  name_en: string;
  name_ar: string | null;
  count: number;
};

export type WoHomeV4ClientsPayload = {
  status: 'ok';
  as_of: string;
  today: string;
  ends: {
    window_days: number;
    urgent_hours: number;
    count: number;
    urgent_count: number;
    by_day: WoHomeV4EndingDay[];
  };
  packs: {
    total_active: number;
    items: WoHomeV4PackageSlice[];
    other_count: number;
    other_packages: number;
  };
};

export type WoHomeV4ReadResult<T> =
  | T
  | { status: 'not_permitted' | 'unavailable' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function callHomeV4Rpc<T extends { status: 'ok' }>(
  client: RpcClient,
  rpcName: 'wo_home_turns' | 'wo_home_month' | 'wo_home_clients',
  workspaceId: string,
): Promise<WoHomeV4ReadResult<T>> {
  try {
    const { data, error } = await client.rpc(rpcName, {
      p_workspace_id: workspaceId,
    });
    if (error) {
      const code = isRecord(error) ? error.code : undefined;
      return code === '42501'
        ? { status: 'not_permitted' }
        : { status: 'unavailable' };
    }
    if (!isRecord(data) || typeof data.status !== 'string') {
      return { status: 'unavailable' };
    }
    if (data.status === 'not_permitted') return { status: 'not_permitted' };
    if (data.status !== 'ok') return { status: 'unavailable' };
    return data as T;
  } catch {
    return { status: 'unavailable' };
  }
}

export function readWoHomeTurns(
  client: RpcClient,
  workspaceId: string,
): Promise<WoHomeV4ReadResult<WoHomeV4TurnsPayload>> {
  return callHomeV4Rpc<WoHomeV4TurnsPayload>(
    client,
    'wo_home_turns',
    workspaceId,
  );
}

export function readWoHomeMonth(
  client: RpcClient,
  workspaceId: string,
): Promise<WoHomeV4ReadResult<WoHomeV4MonthPayload>> {
  return callHomeV4Rpc<WoHomeV4MonthPayload>(
    client,
    'wo_home_month',
    workspaceId,
  );
}

export function readWoHomeClients(
  client: RpcClient,
  workspaceId: string,
): Promise<WoHomeV4ReadResult<WoHomeV4ClientsPayload>> {
  return callHomeV4Rpc<WoHomeV4ClientsPayload>(
    client,
    'wo_home_clients',
    workspaceId,
  );
}

export async function readWoHomeV4(client: RpcClient, workspaceId: string) {
  const [turns, month, clients] = await Promise.all([
    readWoHomeTurns(client, workspaceId),
    readWoHomeMonth(client, workspaceId),
    readWoHomeClients(client, workspaceId),
  ]);
  return { turns, month, clients };
}
