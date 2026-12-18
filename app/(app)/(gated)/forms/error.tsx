'use client';

import RouteError from '../../../../components/owner-operations/RouteError';
import { useShellCopy } from '../../../../components/shell/wo/hooks';

export default function FormsError(props: {
  error?: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}) {
  const { m } = useShellCopy();
  return (
    <RouteError
      {...props}
      title={m['s93.fm.loadFailedTitle']}
      retryLabel={m['states.retry']}
    />
  );
}
