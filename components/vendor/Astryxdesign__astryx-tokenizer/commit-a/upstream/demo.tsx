'use client';

/* Copyright (c) 2026 Meta Platforms, Inc. See MIT notice in astryx-tokenizer.tsx. */

import '@/components/ui/astryx-tokenizer-utils/astryx-preview.css';
import {useState} from 'react';
import {Tokenizer} from '@/components/ui/astryx-tokenizer';
import type {SearchableItem, SearchSource} from '@astryxdesign/core/Typeahead';

const tags: SearchableItem[] = [
  {id: '1', label: 'Design'},
  {id: '2', label: 'Engineering'},
  {id: '3', label: 'Marketing'},
  {id: '4', label: 'Product'},
  {id: '5', label: 'Research'},
  {id: '6', label: 'Sales'},
];

const source: SearchSource = {
  search: (query: string) =>
    tags.filter(tag => tag.label.toLowerCase().includes(query.toLowerCase())),
  bootstrap: () => tags,
};

function OfficialSample() {
  const [value, setValue] = useState<SearchableItem[]>([tags[0], tags[1]]);
  return (
    <div style={{display: 'grid', width: '100%', gridTemplateColumns: 'minmax(0, 1fr)'}}>
      <Tokenizer
        label="Tags"
        placeholder="Search..."
        searchSource={source}
        value={value}
        onChange={setValue}
      />
    </div>
  );
}

export default function Demo() {
  return (
    <div className="astryx-demo" data-astryx-theme="neutral" data-theme="light">
      <div className="astryx-demo-content" data-centered style={{maxWidth: 400}}>
        <OfficialSample />
      </div>
    </div>
  );
}
