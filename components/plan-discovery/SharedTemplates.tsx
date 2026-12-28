'use client';

/* Every template the platform owner sent to other workspaces, and who has it. */
import { RotateCw, Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { templatesHref } from '../../lib/food-library/model';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import type { SharedTemplate } from '../../lib/plan-discovery/sharing';
import { num } from './copy';
import { ShareWindow } from './ShareWindow';
import { shareWords } from './share-words';
import './styles';
import './share.css';

export function SharedTemplates({
  workspaceId,
  list,
}: {
  /** The workspace it was opened from. What was written there comes first. */
  workspaceId: string;
  list: SharedTemplate[] | null;
}) {
  const { locale } = useLocaleMessages(),
    router = useRouter(),
    w = shareWords(locale),
    [sending, setSending] = useState<{
      t: SharedTemplate;
      from: DOMRect | null;
    } | null>(null);
  return (
    <main className="nt d3-shared">
      <header>
        <h1>{w.page}</h1>
        <p>{w.intro}</p>
        <Link className="nt-soft" href={templatesHref(workspaceId)}>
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
                  {t.kcal === null ? null : (
                    <>
                      {' · '}
                      <bdi>{num(t.kcal)}</bdi> {w.kcal}
                    </>
                  )}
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
                        href={templatesHref(
                          c.ws,
                          c.archived ? undefined : c.id,
                        )}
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
              {t.archived || t.version > t.sentVersion ? (
                <p className="d3-note">{t.archived ? w.inArchive : w.newer}</p>
              ) : null}
              {t.archived ? null : (
                <footer>
                  <button
                    type="button"
                    className="nt-go"
                    onClick={(e) =>
                      setSending({
                        t,
                        from: e.currentTarget.getBoundingClientRect(),
                      })
                    }
                  >
                    <Send size={16} aria-hidden />
                    {w.more}
                  </button>
                  <Link className="nt-soft" href={templatesHref(t.ws, t.id)}>
                    {w.open}
                  </Link>
                </footer>
              )}
            </li>
          ))}
        </ul>
      )}
      {sending ? (
        <ShareWindow
          workspaceId={sending.t.ws}
          template={sending.t.id}
          from={sending.from}
          locale={locale}
          onSent={() => router.refresh()}
          onClose={() => setSending(null)}
        />
      ) : null}
    </main>
  );
}
