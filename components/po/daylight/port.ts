/** Everything the page asks of the outside. The Lab answers from the database, the showcase from samples; the page is the same. */
import type {
  Ask,
  Change,
  Deal,
  Draft,
  Kept,
  Known,
  Listing,
  Opened,
  Saved,
  Seen,
} from '../../../lib/platform-owner/directory';

export type Act = 'suspend' | 'archive' | 'resume' | 'unarchive';
export type Place =
  | 'studio'
  | 'clients'
  | 'team'
  | 'finance'
  | 'links'
  | 'packages'
  | 'registration'
  | 'overdue'
  | 'fx';
export type Invited = {
  sent: 'ok' | 'too_soon' | 'too_many' | 'joined' | 'failed';
  deal: Deal | null;
};
export type Port = {
  list(ask: Ask, stop?: AbortSignal): Promise<Listing | null>;
  deal(id: string, stop?: AbortSignal): Promise<Deal | 'missing' | null>;
  drafts(): Promise<Draft[] | null>;
  address(
    slug: string,
    stop?: AbortSignal,
  ): Promise<{ free: boolean; next: string } | null>;
  owners(q: string, stop?: AbortSignal): Promise<Known[] | null>;
  save(
    id: string,
    seen: Seen,
    change: Change,
    logo: string | null,
  ): Promise<Saved>;
  open(draft: Draft): Promise<Opened>;
  act(id: string, what: Act): Promise<Deal | null>;
  invite(id: string): Promise<Invited>;
  keep(draft: Draft): Promise<Kept>;
  drop(id: string): Promise<boolean>;
  to(id: string, place: Place): string;
};
/** What the page starts with. */
export type Start = {
  listing: Listing;
  drafts: Draft[];
  deal: Deal | null;
} | null;
