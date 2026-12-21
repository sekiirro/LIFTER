export type MasterIntakeHistoryEntry = {
  versionNumber: number;
  name: string;
  status: 'draft' | 'published';
  termsPolicyVersion: string;
  publishedAt: string | null;
  updatedAt: string;
  questionCount: number;
};

export type MasterIntakeVersionRecord = {
  versionNumber: number;
  name: string;
  definition: Record<string, unknown>;
  status: 'draft' | 'published';
  termsPolicyVersion: string;
  publishedAt: string | null;
  updatedAt: string;
};

export type MasterIntakeReadResult =
  | {
      status: 'ok';
      currentTermsPolicyVersion: string | null;
      published: MasterIntakeVersionRecord | null;
      draft: MasterIntakeVersionRecord | null;
      history: readonly MasterIntakeHistoryEntry[];
    }
  | { status: 'forbidden' | 'unavailable' };

export type MasterIntakeMutationResult =
  | {
      status: 'ok';
      versionNumber: number;
      name: string;
      termsPolicyVersion: string;
    }
  | {
      status: 'forbidden' | 'invalid' | 'conflict' | 'missing' | 'unavailable';
    };
