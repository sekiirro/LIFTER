'use client';

import { FetchError } from '../components/shell/wo/states';

export default function ErrorPage({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <FetchError retry={retry} fullScreen />;
}
