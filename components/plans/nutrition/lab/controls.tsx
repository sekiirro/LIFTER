'use client';

import { Apple, Ellipsis } from 'lucide-react';
import type { ReactNode } from 'react';
import { Menu, MenuContent, MenuTrigger } from '../../../ds/Overlays';

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="nl-blank">
      <Apple aria-hidden size={26} />
      <h3>{title}</h3>
      <p>{body}</p>
    </div>
  );
}

export function RowMenu({
  label,
  dir,
  children,
}: {
  label: string;
  dir: 'ltr' | 'rtl';
  children: ReactNode;
}) {
  return (
    <Menu dir={dir}>
      <MenuTrigger className="nl-icon" aria-label={label} title={label}>
        <Ellipsis aria-hidden size={16} />
      </MenuTrigger>
      <MenuContent align="end">{children}</MenuContent>
    </Menu>
  );
}
