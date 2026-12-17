import type { ReactNode } from 'react';
import './harness-palette.css';

/** Dev-only fidelity harness: upstream palette classes the canonical theme resets (see scripts/gen-vendor-harness-palette.mjs). */
export default function VendorHarnessLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
