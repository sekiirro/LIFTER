import type { StaffFormDraft } from './staff-contracts';

export type StudioVersion = {
  number: number;
  status: StaffFormDraft['status'];
  createdAt: string;
  publishedAt: string | null;
};
export type StudioVersionHistory =
  | { status: 'ok'; versions: StudioVersion[]; snapshot: StaffFormDraft | null }
  | { status: 'unavailable' };

export type StudioVersionReader = (
  formId: string,
  version?: number,
) => Promise<StudioVersionHistory>;
