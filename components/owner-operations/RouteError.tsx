'use client';

import { FetchError } from '../shell/wo/states';

/** Route error boundary body; renders inside the persistent shell (RCA R6). */
export default function RouteError(props: {
  error?: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
  title?: string;
}) {
  const retry = props.retry ?? props.reset ?? (() => window.location.reload());
  return <FetchError retry={retry} title={props.title} />;
}
