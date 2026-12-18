'use client';

import RouteError from '../../../../components/owner-operations/RouteError';
import { useShellCopy } from '../../../../components/shell/wo/hooks';

export default function RegistrationLinksError(props: {
  error?: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}) {
  const { m } = useShellCopy();
  return (
    <RouteError
      {...props}
      title={m['registration.unavailable']}
      retryLabel={m['registration.reload']}
    />
  );
}
