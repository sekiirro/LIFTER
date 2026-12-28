'use client';

/* Every workout template the platform owner sent to other workspaces, who has it, and when it was sent. It looks as the nutrition one does. */
import { RotateCw, Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import type { SharedWorkout } from '../../lib/workout-templates/sharing';
import '../plan-discovery/styles';
import '../plan-discovery/share.css';
import { Share } from './find/Share';
import { shareWords } from './find/share-words';
import { wordsOf } from './find/words';

const page = (workspace: string) =>
  `/workout-templates?${new URLSearchParams({ workspace })}`;

export function SharedWorkouts({
  workspaceId,
  list,
}: {
  /** The workspace it was opened from. What was written there comes first. */
  workspaceId: string;
  list: SharedWorkout[] | null;
}) {
  const { locale } = useLocaleMessages(),
    router = useRouter(),
    w = shareWords(locale),
    [sending, setSending] = useState<SharedWorkout | null>(null),
    day = new Intl.DateTimeFormat(
      locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
      {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Africa/Cairo',
      },
    );
  return (
    <main className="nt d3-shared">
      <header>
        <h1>{w.page}</h1>
        <p>{w.intro}</p>
        <Link className="nt-soft" href={page(workspaceId)}>
          {w.back}
        </Link>
      </header>
      {list === null ? (
        <section className="d3-bare" role="alert">
          <h2>{w.failed}</h2>
          <button
            type="button"
            className="nt-soft"
            onClick={() => router.refresh()}
          >
            <RotateCw size={16} aria-hidden />
            {w.retry}
          </button>
        </section>
      ) : !list.length ? (
        <section className="d3-bare">
          <h2>{w.empty}</h2>
          <p>{w.emptyHow}</p>
        </section>
      ) : (
        <ul className="d3-masters">
          {[
            ...list.filter((t) => t.ws === workspaceId),
            ...list.filter((t) => t.ws !== workspaceId),
          ].map((t) => (
            <li key={`${t.ws}/${t.id}`}>
              <div>
                <h2>
                  <bdi>{t.name}</bdi>
                </h2>
                <p>
                  <bdi>{w.from(t.wsName)}</bdi>
                  {t.own !== t.name ? (
                    <>
                      {' · '}
                      <bdi>{w.called(t.own)}</bdi>
                    </>
                  ) : null}
                  {t.days ? ` · ${w.days(t.days)}` : ''}
                </p>
              </div>
              <div>
                <h3>{w.copies(t.copies.length)}</h3>
                <ul className="d3-copies">
                  {t.copies.map((c) => (
                    <li key={c.id}>
                      {/* An archived copy has no page of its own, so its link goes to the library it is in. */}
                      <Link
                        href={`${page(c.ws)}${c.archived ? '' : `&template=${c.id}`}`}
                      >
                        <bdi>{c.wsName}</bdi>
                        {c.archived || c.changed ? (
                          <small>{c.archived ? w.archived : w.changed}</small>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3>{w.sends}</h3>
                <ul className="d3-sends">
                  {t.sends.map((s) => (
                    <li key={s.id}>
                      <time dateTime={s.at}>{day.format(new Date(s.at))}</time>
                      <span>{w.sendLine(s.sent, s.by, s.first)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {t.archived || t.version > t.sentVersion ? (
                <p className="d3-note">{t.archived ? w.inArchive : w.newer}</p>
              ) : null}
              {t.archived ? null : (
                <footer>
                  <button
                    type="button"
                    className="nt-go"
                    onClick={() => setSending(t)}
                  >
                    <Send size={16} aria-hidden />
                    {w.more}
                  </button>
                  <Link
                    className="nt-soft"
                    href={`${page(t.ws)}&template=${t.id}`}
                  >
                    {w.open}
                  </Link>
                </footer>
              )}
            </li>
          ))}
        </ul>
      )}
      {sending ? (
        <Share
          workspaceId={sending.ws}
          template={sending.id}
          name={sending.own}
          l={locale}
          close={wordsOf(locale).close}
          onSent={() => router.refresh()}
          onClose={() => setSending(null)}
        />
      ) : null}
    </main>
  );
}
