'use client';

/* Small signs used everywhere on the page: who it is for, how it stands, how far each language is. */
import {
  Archive,
  Building2,
  Check,
  CircleAlert,
  CircleHelp,
  Clock3,
  CloudOff,
  Dumbbell,
  Handshake,
  PenLine,
  Send,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import {
  effectiveStatus,
  type Portal,
  type Tour,
} from '../../../lib/platform-owner/releases';
import {
  inOrder,
  troubles,
  type Lang,
  type Row,
} from '../../../lib/releases/model';
import { cap, deskCopy, fill, people, whenText } from './copy';

const WHO: Record<Portal, LucideIcon> = {
  trainer: Dumbbell,
  workspace_owner: Building2,
  sales: Handshake,
  client: UserRound,
};
export function Glyph({ portal, off }: { portal: Portal; off?: boolean }) {
  const I = WHO[portal];
  return (
    <i className="gl" data-who={portal} data-off={off || undefined} aria-hidden>
      <I size={14} strokeWidth={2.2} />
    </i>
  );
}
export function Who({
  portals,
  lang,
}: {
  portals: readonly Portal[];
  lang: Lang;
}) {
  const list = inOrder(portals);
  return (
    <span className="gl-who">
      <span className="gl-stack">
        {list.map((p) => (
          <Glyph key={p} portal={p} />
        ))}
      </span>
      <span>{list.length ? cap(people(list, lang)) : ''}</span>
    </span>
  );
}

export type Stand =
  'left' | 'ready' | 'failed' | 'unsure' | 'scheduled' | 'sent' | 'down';
export function standOf(r: Row, tours: readonly Tour[]): Stand {
  const s = effectiveStatus(r, new Date());
  if (s === 'published') return 'sent';
  if (s === 'scheduled') return 'scheduled';
  if (s === 'archived') return 'down';
  if (r.attempt) return r.attempt.result === 'unknown' ? 'unsure' : 'failed';
  return troubles(r, tours).length ? 'left' : 'ready';
}
const SIGN: Record<Stand, LucideIcon> = {
  left: PenLine,
  ready: Check,
  failed: CloudOff,
  unsure: CircleHelp,
  scheduled: Clock3,
  sent: Send,
  down: Archive,
};
export function State({
  row,
  tours,
  lang,
}: {
  row: Row;
  tours: readonly Tour[];
  lang: Lang;
}) {
  const c = deskCopy(lang);
  const s = standOf(row, tours);
  const I = SIGN[s];
  const said =
    s === 'left'
      ? c.st_left
      : s === 'ready'
        ? c.ready
        : s === 'failed'
          ? fill(c.didNotGo, { t: whenText(row.attempt!.at, lang) })
          : s === 'unsure'
            ? fill(c.notSure, { t: whenText(row.attempt!.at, lang) })
            : s === 'scheduled'
              ? cap(fill(c.goesOut, { t: whenText(row.publishAt!, lang) }))
              : s === 'sent'
                ? cap(fill(c.st_sent, { t: whenText(row.publishAt!, lang) }))
                : c.takenDown;
  return (
    <span className="st" data-is={s}>
      <I size={15} strokeWidth={2.2} aria-hidden />
      {said}
    </span>
  );
}

/** What each language still needs. The other things (version, picture, who) are counted by themselves. */
export function gaps(r: Row, tours: readonly Tour[]) {
  const n = { en: 0, ar: 0, other: 0 };
  for (const t of troubles(r, tours))
    if ('lang' in t) n[t.lang] += 1;
    else n.other += 1;
  return n;
}
export function Langs({
  row,
  tours,
  lang,
}: {
  row: Row;
  tours: readonly Tour[];
  lang: Lang;
}) {
  const c = deskCopy(lang);
  const n = gaps(row, tours);
  return (
    <span className="lg">
      {(['en', 'ar'] as const).map((l) => (
        <span key={l} data-left={n[l] || undefined}>
          {n[l] ? (
            <CircleAlert size={15} strokeWidth={2.2} aria-hidden />
          ) : (
            <Check size={15} strokeWidth={2.6} aria-hidden />
          )}
          <b>{l === 'en' ? c.english : c.arabic}</b>
          {n[l] ? (
            <em>{fill(c.langLeft, { n: n[l] })}</em>
          ) : (
            <span className="sr-only">{c.langDone}</span>
          )}
        </span>
      ))}
    </span>
  );
}
