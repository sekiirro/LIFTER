import * as React from 'react';
import { cn } from './utils';
const mk = <T extends HTMLElement>(Tag: 'table' | 'thead' | 'tbody' | 'tfoot' | 'tr' | 'th' | 'td' | 'caption', base: string) => {
  const C = React.forwardRef<T, React.HTMLAttributes<T>>(({ className, ...p }, ref) => React.createElement(Tag, { ref, className: cn(base, className), ...p }));
  C.displayName = Tag; return C;
};
export const Table = mk<HTMLTableElement>('table', 'w-full caption-bottom text-sm');
export const TableHeader = mk<HTMLTableSectionElement>('thead', '[&_tr]:border-b');
export const TableBody = mk<HTMLTableSectionElement>('tbody', '[&_tr:last-child]:border-0');
export const TableFooter = mk<HTMLTableSectionElement>('tfoot', 'border-t bg-muted/50 font-medium');
export const TableRow = mk<HTMLTableRowElement>('tr', 'border-b transition-colors hover:bg-muted/50');
export const TableHead = mk<HTMLTableCellElement>('th', 'h-10 px-2 text-start align-middle font-medium');
export const TableCell = mk<HTMLTableCellElement>('td', 'p-2 align-middle');
export const TableCaption = mk<HTMLTableCaptionElement>('caption', 'mt-4 text-sm text-muted-foreground');
