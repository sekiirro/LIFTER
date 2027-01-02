'use client';

/** Stands in for a page of the workspace: its own people, so another workspace's data would be seen at once. */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useDeckContext } from '../deck/context';
import { WsTile } from '../deck/shared';
import { OwnerColours } from './OwnerColours';
import './owner-sample.css';

const NAMES: Record<string, readonly string[]> = {
  'gym-helio': ['Farida Lotfy', 'زياد منصور', 'Laila Hamdy', 'Adham Reda'],
};
const NILE = [
  'عبدالرحمن محمد عبدالفتاح الشرقاوي',
  'Mariam Adel',
  'م',
  'Mariam Adel',
  'Omar Khaled',
];

export function OwnerSamplePage({ path }: { path: readonly string[] }) {
  const shell = useDeckContext()!;
  const { ws, plan, key, locale, scope } = shell;
  const ar = locale === 'ar';
  const [text, setText] = useState('');
  useEffect(() => {
    if (!text) return;
    const ask = (e: Event) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [text]);
  if (!ws)
    return (
      <main className="osp">
        {scope === 'missing' ? (
          <>
            <h1>
              {ar ? 'المساحة دي مش متاحة ليك' : 'You can’t open this workspace'}
            </h1>
            <p>
              {ar
                ? 'يمكن اتشلت منها أو اللينك غلط. مساحاتك:'
                : 'You may have been removed, or the link is wrong. Your workspaces:'}
            </p>
            <ul>
              {shell.workspaces.map((w) => (
                <li key={w.id}>
                  <Link href={shell.href({ key: 'home', ws: w.id })}>
                    <WsTile w={w} size={32} />
                    <bdi>{w.label}</bdi>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </main>
    );
  if (!path.length) return <OwnerColours key={ws.id} />;
  const client = path[0] === 'clients' && path[1];
  const names = ws.id === 'gym-nour' ? [] : (NAMES[ws.id] ?? NILE);
  return (
    <main className="osp" data-sample-ws={ws.id}>
      <h1>
        {client
          ? (names[Number(path[1]!.slice(-1))] ?? names[1])
          : plan.label(key, locale)}
      </h1>
      <p className="osp-note">
        {ar
          ? 'صفحة تجريبية بأسماء مش حقيقية'
          : 'Sample page with invented names'}
      </p>
      {names.length ? (
        <ul>
          {names.map((n, i) => (
            <li key={i}>
              <Link
                href={shell.href({
                  key: 'clients',
                  href: `/clients/00000000-0000-4000-8000-00000000000${i}?workspace=${ws.id}`,
                })}
              >
                <bdi>{n}</bdi>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>{ar ? 'لسه مفيش عملاء.' : 'No clients yet.'}</p>
      )}
      <textarea
        aria-label={ar ? 'ملاحظة' : 'Note'}
        placeholder={
          ar ? 'اكتب هنا عشان تجرّب شغل مش محفوظ' : 'Type to try unsaved work'
        }
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="button" className="osp-do">
        {ar ? 'زرار بلون المساحة' : 'A button in the workspace colour'}
      </button>
      <div style={{ blockSize: 900 }} aria-hidden />
    </main>
  );
}
