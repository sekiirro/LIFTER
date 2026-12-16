import Link from 'next/link';
import { notFound } from 'next/navigation';
import status from './_gen/status.json';

export default function VendorHarnessIndex() {
  if (process.env.NODE_ENV === 'production') notFound();

  const entries = Object.entries(status).sort(([a], [b]) => a.localeCompare(b));
  const blockedCount = entries.filter(
    ([, value]) => value.state === 'BLOCKED',
  ).length;
  const readyCount = entries.length - blockedCount;

  return (
    <main
      lang="en"
      dir="ltr"
      className="mx-auto min-h-dvh w-full max-w-4xl p-6 text-foreground sm:p-10"
    >
      <header className="mb-8">
        <h1 className="text-title-2 font-semibold">Vendor harnesses</h1>
        <p className="mt-2 text-body text-label-secondary">
          {readyCount} ready · {blockedCount} blocked
        </p>
      </header>
      <ul className="m-0 list-none divide-y divide-separator p-0">
        {entries.map(([slug, value]) => (
          <li
            className="flex min-h-12 items-center justify-between gap-4 py-2"
            key={slug}
          >
            <Link
              className="min-w-0 break-all text-body text-label"
              href={`/dev/vendor/${slug}`}
            >
              {slug}
            </Link>
            <span className="shrink-0 text-footnote text-label-secondary">
              {value.state}
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}
