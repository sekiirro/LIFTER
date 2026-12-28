'use client';

/** Pages of the first artwork, for workspaces whose clients still get it. Its own renderer draws them; nothing is imitated. */
import { useLayoutEffect, useRef, useState } from 'react';
import { DocumentBookRenderer } from '../../documents/DocumentBookRenderer';
import type {
  DocumentBrandInfo,
  DocumentData,
  DocumentLocale,
  DocumentTemplateId,
} from '../../../lib/documents/types';

/** 180 x 240 mm. */
const HIGH = (240 / 25.4) * 96;
export default function Earlier({
  style,
  data,
  brand,
  locale,
  showCover,
  part,
  high,
  single,
}: {
  style: DocumentTemplateId;
  data: DocumentData;
  brand: DocumentBrandInfo;
  locale: DocumentLocale;
  showCover: boolean;
  part: number;
  high: number;
  single?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [total, setTotal] = useState(0);
  const at = Math.round(part * Math.max(0, total - 1));
  const first = single ? at : at % 2 ? at : at - 1;
  useLayoutEffect(() => {
    const pages = [
      ...(box.current?.querySelectorAll<HTMLElement>('.pg') ?? []),
    ];
    setTotal(pages.length);
    pages.forEach((p, i) => {
      p.hidden = !(i === first || (!single && i === first + 1));
    });
  }, [style, data, brand, locale, showCover, first, single]);
  return (
    <div className="dc-earlier" ref={box} style={{ zoom: high / HIGH }}>
      <DocumentBookRenderer
        templateId={style}
        data={data}
        brand={brand}
        locale={locale}
        showCover={showCover}
        idScope="dc-earlier"
      />
    </div>
  );
}
