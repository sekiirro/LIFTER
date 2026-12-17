'use client';

import RouteError from '../../../../../components/owner-operations/RouteError';
import { useShellCopy } from '../../../../../components/shell/wo/hooks';

export default function ClientDetailsError(props: {
  error?: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}) {
  const { m } = useShellCopy();
  return (
    <RouteError
      {...props}
      title={m['states.error.title']}
      body={m['states.error.description']}
      retryLabel={m['states.retry']}
    />
  );
}
