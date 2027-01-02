'use client';
/**
 * The search of the owners' list. It answers while somebody types; Enter keeps the word and goes on to the first result, and
 * another word narrows it further.
 */
import { Search, X } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  addSearchToken,
  removeSearchToken,
} from '../../lib/client-directory/table-filters';
import {
  fill,
  type ClientsTableCopy,
} from '../../lib/client-directory/table-copy';

export type SearchWordsProps = {
  words: string[];
  onWords: (words: string[]) => void;
  /** What stands in the field now. */
  onType: (text: string) => void;
  onDone: () => void;
  hint: string;
  /** Asks only once a letter that is being put together is whole. */
  composed?: boolean;
  /** The longest word the answer can take. */
  most?: number;
  copy: ClientsTableCopy;
};
export function SearchWords({
  words,
  onWords,
  onType,
  onDone,
  hint,
  most,
  composed = false,
  copy,
}: SearchWordsProps) {
  const [text, setText] = useState(''),
    field = useRef<HTMLInputElement>(null),
    composing = useRef(false);
  const write = (value: string) => {
    setText(value);
    /* A letter still being put together is not a question yet. */
    if (!composing.current) onType(value);
  };
  return (
    <div
      className="ct-tokens ct-find"
      role="group"
      aria-label={copy.toolbar.searchLabel}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          field.current?.focus();
        }
      }}
    >
      <Search size={16} aria-hidden />
      {words.map((word) => (
        <span className="ct-word" key={word}>
          <bdi>{word}</bdi>
          <button
            type="button"
            aria-label={fill(copy.toolbar.removeToken, { token: word })}
            onClick={() => {
              onWords(removeSearchToken(words, word));
              field.current?.focus();
            }}
          >
            <X aria-hidden />
          </button>
        </span>
      ))}
      <input
        ref={field}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={most}
        /* Empty, it reads like the page; with a name in it, like the name. */
        dir={text ? 'auto' : undefined}
        aria-label={copy.toolbar.searchLabel}
        placeholder={words.length ? undefined : hint}
        value={text}
        onChange={(event) => write(event.target.value)}
        onCompositionStart={
          composed
            ? () => {
                composing.current = true;
              }
            : undefined
        }
        onCompositionEnd={
          composed
            ? (event) => {
                composing.current = false;
                onType(event.currentTarget.value);
              }
            : undefined
        }
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            if (text.trim()) {
              onWords(addSearchToken(words, text));
              setText('');
            }
            onDone();
          } else if (event.key === 'Escape' && text) {
            event.stopPropagation();
            write('');
          } else if (event.key === 'Backspace' && !text && words.length)
            onWords(words.slice(0, -1));
        }}
      />
      {text ? (
        <button
          type="button"
          className="ct-find-x"
          aria-label={copy.toolbar.clearSearch}
          onClick={() => {
            write('');
            field.current?.focus();
          }}
        >
          <X aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
