'use client';
import { useState, type ChangeEvent } from 'react';
/** Harness-only stand-in for the originui hook (not shipped in the retrieved payload). */
export function useCharacterLimit({ maxLength, initialValue = '' }: { maxLength: number; initialValue?: string }) {
  const [value, setValue] = useState(initialValue);
  const [characterCount, setCharacterCount] = useState(initialValue.length);
  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const next = e.target.value;
    if (next.length <= maxLength) { setValue(next); setCharacterCount(next.length); }
  };
  return { value, characterCount, handleChange, maxLength };
}
export default useCharacterLimit;
