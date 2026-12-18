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
  events: LedgerEvent[];
};
