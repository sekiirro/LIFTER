import type { Sql } from 'postgres';

export type StorageBucketDefinition = {
  id: string;
  name: string;
  public: boolean;
  file_size_limit: number | null;
  allowed_mime_types: string[] | null;
  owner?: string | null;
  owner_id?: string | null;
};

export function captureStorageDefinitions(
  sql: Sql,
): Promise<StorageBucketDefinition[]>;
export function prepareStorageBackup(
  sql: Sql,
  root: string,
  target: string,
): Promise<StorageBucketDefinition[]>;
export function restoreStorageDefinitions(
  sql: Sql,
  captured: StorageBucketDefinition[],
): Promise<StorageBucketDefinition[]>;
export type StoragePolicy = {
  schemaname: 'storage';
  tablename: string;
  policyname: string;
  permissive: 'PERMISSIVE' | 'RESTRICTIVE';
  roles: string[];
  cmd: 'ALL' | 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';
  qual: string | null;
  with_check: string | null;
};
export function captureStoragePolicies(sql: Sql): Promise<StoragePolicy[]>;
export function restoreStoragePolicies(
  sql: Sql,
  captured: StoragePolicy[],
): Promise<StoragePolicy[]>;
