/** Wire shape of public.workspace_payments_ledger. Money is integer minor units as text. */
export type LedgerObligation = {
  obligation_id: string;
  seq: number;
  amount_minor: string;
  currency: string;
  due_on: string | null;
  paid: boolean;
  collected_on: string | null;
  revision: number;
  tail_event_id: string | null;
  refunded_minor: string;
  cancelled: boolean;
  payable: boolean;
};
export type LedgerEvent = {
  seq: number;
  kind: 'collection' | 'correction_reversal';
  amount_minor: string;
  currency: string;
  effective_on: string;
  recorded_at: string;
};
/** What a client added to move to a bigger package, and how much of it went back. */
export type LedgerUpgrade = {
  upgrade_id: string;
  package_name: string | null;
  amount_minor: string;
  currency: string;
  recorded_at: string;
  refunded_minor: string;
};
export type LedgerRow = {
  client_id: string;
  subscription_id: string | null;
  name: string;
  approval_state: 'pending-approval' | 'approved' | 'rejected';
  registered_at: string;
  package_name: string | null;
  price_minor: string;
  currency: string;
  obligations: LedgerObligation[];
  /** Left out by older samples. */
  upgrades?: LedgerUpgrade[];
  events: LedgerEvent[];
};
