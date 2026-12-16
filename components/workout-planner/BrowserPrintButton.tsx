'use client';

import { Printer } from 'lucide-react';
import { Button } from '../ui/Button';

export function BrowserPrintButton({ label }: { label: string }) {
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      <Printer size={18} aria-hidden />
      {label}
    </Button>
  );
}
