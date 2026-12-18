'use client';

import { useMemo, useState } from 'react';
import { Surface } from '../../../ui/Surface';
import styles from '../../../home/payments/payments.module.css';

type Row = { id: string; customer: string; plan: string; amount: string; status: 'Paid' | 'Pending' | 'Overdue'; detail: string };
const rows: Row[] = [
  { id: '1050', customer: 'Northwind Labs', plan: 'Pro Annual', amount: '$169.00', status: 'Paid', detail: 'Renewed automatically on May 12.' },
  { id: '1049', customer: 'Studio Meridian', plan: 'Teams', amount: 'Custom', status: 'Pending', detail: 'Awaiting review.' },
  { id: '1048', customer: 'Orbit Systems', plan: 'Pro Lifetime', amount: '$199.00', status: 'Paid', detail: 'Lifetime license issued.' },
  { id: '1047', customer: 'Cascade AI', plan: 'Pro Annual', amount: '$169.00', status: 'Overdue', detail: 'Payment was not completed.' },
  { id: '1046', customer: 'Fjord Digital', plan: 'Pro Annual', amount: '$169.00', status: 'Paid', detail: 'Renewed on the account.' },
  { id: '1045', customer: 'Helix Studio', plan: 'Pro Lifetime', amount: '$199.00', status: 'Paid', detail: 'Three seats.' },
  { id: '1044', customer: 'Pinecone AI', plan: 'Pro Annual', amount: '$169.00', status: 'Pending', detail: 'First purchase.' },
  { id: '1043', customer: 'Axiom Research', plan: 'Pro Annual', amount: '$169.00', status: 'Paid', detail: 'Team seats.' },
  { id: '1042', customer: 'Vantage Health', plan: 'Pro Annual', amount: '$169.00', status: 'Overdue', detail: 'Payment remains open.' },
  { id: '1041', customer: 'Meridian East', plan: 'Pro Annual', amount: '$169.00', status: 'Paid', detail: 'Quarterly billing.' },
  { id: '1040', customer: 'Kepler Data', plan: 'Pro Lifetime', amount: '$199.00', status: 'Paid', detail: 'Lifetime license.' },
  { id: '1039', customer: 'Talus Bio', plan: 'Pro Annual', amount: '$169.00', status: 'Overdue', detail: 'Payment remains open.' },
];

export default function Demo() {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'customer' | 'plan' | 'amount' | 'status'>('customer');
  const [descending, setDescending] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>(['1048']);
  const [expanded, setExpanded] = useState<string | null>(null);
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('en');
    const result = rows.filter((row) => `${row.customer} ${row.plan} ${row.status}`.toLocaleLowerCase('en').includes(needle));
    return result.toSorted((a, b) => (descending ? -1 : 1) * a[sort].localeCompare(b[sort]));
  }, [descending, search, sort]);
  const pageRows = filtered.slice(page * 5, page * 5 + 5);
  function sortBy(key: typeof sort) { setPage(0); if (sort === key) setDescending((value) => !value); else { setSort(key); setDescending(false); } }
  return (
    <Surface as="section" className="mx-auto w-full max-w-5xl overflow-hidden p-4 sm:p-6" aria-labelledby="wensity-demo-title">
      <h1 id="wensity-demo-title" className="font-display type-card-title">Recent invoices</h1>
      <p className="mb-4 mt-1 type-body text-muted-foreground">Search, sort, select rows, page through results, and expand a row for its note.</p>
      <label className={styles.search}>Search invoices<input type="search" placeholder="Search invoices" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></label>
      <div className={styles.wrap}>
        <table className={styles.table}>
          <thead><tr><th scope="col" aria-label="Select rows"><span className="sr-only">Select</span></th>{(['customer', 'plan', 'amount', 'status'] as const).map((key) => <th scope="col" key={key}><button className={styles.sort} type="button" onClick={() => sortBy(key)}>{key[0]!.toUpperCase() + key.slice(1)} <span aria-hidden="true">{sort === key ? (descending ? '↓' : '↑') : '↕'}</span></button></th>)}</tr></thead>
          <tbody>{pageRows.map((row) => <FragmentRow key={row.id} row={row} selected={selected.includes(row.id)} expanded={expanded === row.id} onSelect={() => setSelected((current) => current.includes(row.id) ? current.filter((id) => id !== row.id) : [...current, row.id])} onExpand={() => setExpanded((current) => current === row.id ? null : row.id)} />)}</tbody>
        </table>
      </div>
      <nav className={styles.pagination} aria-label="Invoice pages"><span>Showing {filtered.length ? page * 5 + 1 : 0} to {Math.min((page + 1) * 5, filtered.length)} of {filtered.length}</span><button type="button" onClick={() => setPage((value) => Math.max(value - 1, 0))} disabled={page === 0}>Previous</button><button type="button" onClick={() => setPage((value) => Math.min(value + 1, Math.ceil(filtered.length / 5) - 1))} disabled={page + 1 >= Math.ceil(filtered.length / 5)}>Next</button></nav>
    </Surface>
  );
}

function FragmentRow({ row, selected, expanded, onSelect, onExpand }: { row: Row; selected: boolean; expanded: boolean; onSelect: () => void; onExpand: () => void }) {
  const statusClass = row.status === 'Paid' ? styles.paid : row.status === 'Pending' ? styles.installment : styles.notApproved;
  return <>
    <tr>
      <td><input type="checkbox" aria-label={`Select ${row.customer}`} checked={selected} onChange={onSelect} /></td>
      <td><button type="button" className={styles.sort} onClick={onExpand} aria-expanded={expanded}>{row.customer}</button></td>
      <td>{row.plan}</td><td>{row.amount}</td><td><span className={`${styles.badge} ${statusClass}`}>{row.status}</span></td>
    </tr>
    {expanded && <tr><td colSpan={5}><span className="type-body text-muted-foreground">{row.detail}</span></td></tr>}
  </>;
}
