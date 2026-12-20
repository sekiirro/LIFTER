/**
 * Shared structural primitives & crisp inline icons used across Digital Book templates.
 * Matches the authoritative Opus reference (`LIFTER-Digital-Books.html`) exactly.
 */
import type { ReactNode } from 'react';
import { fmtPad2 } from '../../../lib/documents/localization';
import type { DocumentBrandInfo } from '../../../lib/documents/types';

export function BdiNum({ children }: { children: ReactNode }) {
  return (
    <bdi dir="ltr" className="num">
      {children}
    </bdi>
  );
}

export function BoltIcon() {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M9.2 1.6 3.6 9h4l-1 5.4L12.4 7h-4z" fill="currentColor" />
    </svg>
  );
}

export function MoonIcon() {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M10.6 1.9a6.3 6.3 0 1 0 3.6 9.6 5 5 0 0 1-3.6-9.6z"
        fill="currentColor"
      />
    </svg>
  );
}

export function NoteIcon() {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M3 2.5h10v8.2L9.7 14H3z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M5.5 6h5M5.5 8.6h3.4"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ClockIcon() {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="6.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path
        d="M8 4.6V8l2.4 1.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function PlayIcon() {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="6.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path d="M6.4 5.2 11 8l-4.6 2.8z" fill="currentColor" />
    </svg>
  );
}

export function SwapIcon() {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M2.5 5.5h10M9.8 2.8l2.7 2.7-2.7 2.7M13.5 10.5h-10M6.2 7.8l-2.7 2.7 2.7 2.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BackIcon() {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M10 3 5 8l5 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WorkspaceMark({ brand }: { brand: DocumentBrandInfo }) {
  return (
    <span className="ws">
      {brand.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logoUrl} alt="" className="ws-logo" />
      ) : (
        <span className="ws-mono">{brand.monogram}</span>
      )}
      <bdi dir="ltr" className="lat">
        {brand.workspaceName}
      </bdi>
    </span>
  );
}

export function BookFooter({
  brand,
  programLabel,
  pageNumber,
  totalPages,
  backHref,
}: {
  brand: DocumentBrandInfo;
  programLabel: string;
  pageNumber: number;
  totalPages: number;
  backHref?: string;
}) {
  return (
    <footer className="pg-foot" dir="ltr">
      <span className="ft-s ft-left ft-ws" dir="ltr">
        {backHref && (
          <a href={backHref} className="ft-back" aria-label="Back to overview">
            <BackIcon />
          </a>
        )}
        <bdi dir="ltr" className="lat">
          {brand.workspaceName}
        </bdi>
        <i />
        {programLabel}
      </span>
      <span className="ft-s ft-right ft-no" dir="ltr">
        <b>LIFTER</b>
        <BdiNum>
          {fmtPad2(pageNumber)} / {fmtPad2(totalPages)}
        </BdiNum>
      </span>
    </footer>
  );
}
