import type { ChangePasswordResult } from '../../../lib/auth/change-password';
import type { Look } from '../../../lib/platform-owner/workspace-studio-model';

/** One line of the list. It carries only its own small mark; what the screens look like is asked for when it opens. */
export type LookRow = {
  id: string;
  label: string;
  mark: {
    colour: string | null;
    corners: Look['corners'];
    logo: string | null;
  };
  /** The newest published change, whoever made it. null: still LIFTER's own look. `name` null: it was you. */
  last: { part: string; name: string | null; at: string } | null;
};
export type LookPage = {
  rows: LookRow[];
  /** How many the search found, and how many there are at all. */
  total: number;
  all: number;
};
export const PAGE_SIZE = 10;
/** What the page asks of the outside world. `null` means it could not be read. */
export type SettingsPort = {
  /** `first` is the workspace the person came from. It leads the list. */
  looks(ask: {
    q: string;
    page: number;
    first: string | null;
  }): Promise<LookPage | null>;
  look(id: string): Promise<Look | null>;
  changePassword(form: FormData): Promise<ChangePasswordResult>;
};
