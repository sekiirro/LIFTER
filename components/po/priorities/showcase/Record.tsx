'use client';

/** Stands in for the record that opens. It belongs to other pages; here it can only be marked as done and left again. */
import { ArrowLeft, Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useDeckPage } from '../../deck/context';
import { kept } from './place';

export function Record({ id }: { id: string }) {
  const { ws, locale } = useDeckPage();
  const router = useRouter();
  if (!ws) return null;
  const ar = locale === 'ar';
  const who = kept(ws.id).stood?.name ?? id;
  return (
    <main
      style={{
        display: 'grid',
        gap: 20,
        padding: '40px 32px',
        justifyItems: 'start',
      }}
    >
      <button type="button" className="ln-second" onClick={() => router.back()}>
        <ArrowLeft size={16} className="dk-flip" aria-hidden />
        <span>{ar ? 'الأولويات' : 'Priorities'}</span>
      </button>
      <h1 style={{ font: 'var(--t-page)' }}>
        <bdi>{who}</bdi>
      </h1>
      <p>
        {ar
          ? 'هنا بيفتح السجل نفسه. الصفحة دي بديل في النموذج بس.'
          : 'The record itself opens here. This page only stands in for it in the sample.'}
      </p>
      <button
        type="button"
        className="ln-go"
        onClick={() => {
          kept(ws.id).done.add(id);
          router.back();
        }}
      >
        <Check size={16} aria-hidden />
        <span>{ar ? 'اعتبرها خلصت وارجع' : 'Settle it and go back'}</span>
      </button>
    </main>
  );
}
