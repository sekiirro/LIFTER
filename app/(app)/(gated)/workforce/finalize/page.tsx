import {
  toPerformance,
  type OldSearch,
} from '../../../../../lib/platform-owner/performance-redirect';

/** Now a part of Team: old links keep working. */
export default async function Page({
  searchParams,
}: {
  searchParams: OldSearch;
}) {
  await toPerformance('/finalize', searchParams);
}
