'use client';

/*
 * C08 (Astryxdesign astryx-tokenizer): the upstream `Tokenizer` from @astryxdesign/core, used as published.
 * P04b configuration: no suggestions (an empty search source, no menu, no "Create" row), Enter commits the typed text as a
 * removable token, nothing is split on hyphens, results appear in the table. Visual tokens are re-pointed at the Apple
 * design system in clients-table.css (`.ct-tokens`). Delta table: components/vendor/Astryxdesign__astryx-tokenizer/DELTA-P04.md
 */
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import { useCallback, useMemo } from 'react';
import { Search } from 'lucide-react';
import { Tokenizer, type TokenizerChange } from '@astryxdesign/core/Tokenizer';
import type {
  SearchableItem,
  SearchSource,
} from '@astryxdesign/core/Typeahead';
import { useDocumentTheme } from '../ui/useDocumentTheme';
import {
  addSearchToken,
  removeSearchToken,
} from '../../lib/client-directory/table-filters';
import type { ClientsTableCopy } from '../../lib/client-directory/table-copy';

const NO_SUGGESTIONS: SearchSource = {
  search: async () => [],
  bootstrap: async () => [],
};

export function SearchTokens({
  tokens,
  onTokensChange,
  copy,
  dir,
}: {
  tokens: string[];
  onTokensChange: (tokens: string[]) => void;
  copy: ClientsTableCopy;
  dir: 'ltr' | 'rtl';
}) {
  const scheme = useDocumentTheme();
  const value = useMemo<SearchableItem[]>(
    () => tokens.map((token) => ({ id: token, label: token })),
    [tokens],
  );
  const onChange = useCallback(
    (_items: SearchableItem[], change: TokenizerChange<SearchableItem>) => {
      if (change.type === 'create' || change.type === 'add')
        onTokensChange(addSearchToken(tokens, change.item.label));
      else if (change.type === 'remove')
        onTokensChange(removeSearchToken(tokens, change.item.id));
    },
    [onTokensChange, tokens],
  );
  return (
    <div
      className="ct-tokens"
      data-astryx-theme="neutral"
      data-astryx-scheme={scheme}
      data-theme={scheme}
      dir={dir}
    >
      <Tokenizer
        label={copy.toolbar.searchLabel}
        isLabelHidden
        placeholder={
          tokens.length
            ? copy.toolbar.searchPlaceholderMore
            : copy.toolbar.searchPlaceholder
        }
        searchSource={NO_SUGGESTIONS}
        value={value}
        onChange={onChange}
        hasCreate
        hasClear
        presentation="popover"
        emptySearchText=""
        menu={{ role: 'listbox', render: () => null }}
        debounceMs={0}
        startIcon={<Search size={16} aria-hidden="true" />}
        tokenOverflowBehavior="none"
        size="lg"
      />
    </div>
  );
}
