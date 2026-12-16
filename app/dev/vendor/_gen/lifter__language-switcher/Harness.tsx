// @ts-nocheck
'use client';
import { useState } from 'react';
import { LanguageSwitcher } from '../../../../../components/ui/LanguageSwitcher';

export default function Harness() {
  const [locale, setLocale] = useState<'en' | 'ar'>('en');
  return (
    <div className="flex flex-col items-start gap-4 p-4">
      <LanguageSwitcher value={locale} label="Language" onChange={setLocale} />
    </div>
  );
}
