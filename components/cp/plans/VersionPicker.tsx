'use client';

import { useRouter } from 'next/navigation';
import { useId, useTransition } from 'react';
import { ChevronsUpDown } from 'lucide-react';
import styles from './PlanHeader.module.css';

/** Native select (best on phones + screen readers); navigates to ?revision=n. */
export function VersionPicker({
  label,
  basePath,
  value,
  options,
}: {
  label: string;
  basePath: string;
  value: number;
  options: Array<{ value: number; label: string }>;
}) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  return (
    <div className={styles.picker} data-pending={pending ? '' : undefined}>
      <label htmlFor={id} className={styles.pickerLabel}>
        {label}
      </label>
      <select
        id={id}
        className={styles.select}
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          const latest = Math.max(...options.map((o) => o.value));
          start(() =>
            router.push(n === latest ? basePath : `${basePath}?revision=${n}`),
          );
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronsUpDown size={16} aria-hidden className={styles.selectIcon} />
    </div>
  );
}
