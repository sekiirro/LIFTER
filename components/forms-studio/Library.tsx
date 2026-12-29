'use client';

import { usePageSearch } from '../po/deck/pageKeys';

/** The list: what came back, what a new form could start with, and every form as the string of controls it is. */
import {
  Archive,
  ArchiveRestore,
  Copy,
  LayoutTemplate,
  MoreHorizontal,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { kindOf } from '../../lib/forms/engine/kinds';
import {
  ago,
  clientsCount,
  count,
  friendly,
  midway,
} from '../../lib/forms-studio/dates';
import { upcoming } from '../../lib/forms-studio/delivery';
import type { StudioForm } from '../../lib/forms-studio/model';
import { standouts, type Entry } from '../../lib/forms-studio/review';
import { useLibrary } from './shared/library';
import { usePhone } from './shared/kit';
import { useStudio } from './shared/studio';
import { about } from './effort';
import { FAMILY, Glyph, StudioTile } from './glyphs';
import { hand } from './shared/handoff';
import { travel } from './move';
import { said, valueOf, why } from './read';
import { tell } from './saying';
import { useGo } from './Room';
import { Starter } from './Starter';
import { Strand, wordsOf } from './Strand';
import { Btn, Face, Icon, Pop } from './ui';

const RANK = { opened: 0, down: 1, wrote: 2, skipped: 3, up: 4 } as const;

export function Library() {
  const {
    ar,
    lang,
    forms,
    entries,
    load,
    retryLoad,
    createForm,
    masterIntake,
    unread,
  } = useStudio();
  const go = useGo();
  const lib = useLibrary();
  const find = usePageSearch(
    ar ? 'الاستمارات' : 'Forms',
    ar ? 'دوّر في الاستمارات' : 'Search forms',
    load === 'ready' && forms.length > 0,
  );
  const [finding, setFinding] = useState(false);
  const live = forms.filter((f) => f.live && !f.archived).length;
  const news = entries.filter(
    // One that is only named has nothing to say yet.
    (e) =>
      e.state === 'new' &&
      !e.brief &&
      forms.some((f) => f.draft.id === e.formId),
  );
  // The database counts them; what is listed here is only the newest.
  const waiting = unread();
  const start = (text: string) => {
    const id = createForm();
    hand(id, text);
    go({ view: 'edit', form: id });
  };

  return (
    <>
      <header className="fr-head" data-calm="40">
        <StudioTile />
        <div className="fr-head-words">
          <h1>{ar ? 'الاستمارات' : 'Forms'}</h1>
          {load === 'ready' && forms.length ? (
            <p>
              {count(
                live,
                lang,
                ['form in use', 'forms in use'],
                [
                  'استمارة شغالة',
                  'استمارتين شغالين',
                  'استمارات شغالة',
                  'استمارة شغالة',
                ],
              )}
              {waiting ? (
                <>
                  {' '}
                  ·{' '}
                  {count(
                    waiting,
                    lang,
                    ['new reply', 'new replies'],
                    ['رد جديد', 'ردّين جداد', 'ردود جديدة', 'رد جديد'],
                  )}
                </>
              ) : null}
            </p>
          ) : null}
        </div>
        {load === 'ready' && forms.length > 0 ? (
          <div
            className="fr-find"
            data-open={finding || lib.find ? '' : undefined}
          >
            <Search size={17} aria-hidden />
            <input
              ref={find}
              value={lib.find}
              onFocus={() => setFinding(true)}
              onBlur={() => setFinding(false)}
              onChange={(e) => lib.setFind(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  lib.setFind('');
                  e.currentTarget.blur();
                }
              }}
              placeholder={
                ar ? 'دوّر باسم أو بسؤال' : 'Find by name or question'
              }
              aria-label={ar ? 'دوّر في الاستمارات' : 'Search forms'}
            />
            {lib.find ? (
              <button
                type="button"
                aria-label={ar ? 'امسح' : 'Clear'}
                onClick={() => lib.setFind('')}
              >
                <X size={15} />
              </button>
            ) : null}
          </div>
        ) : null}
      </header>

      {load === 'loading' ? (
        <Loading />
      ) : load === 'error' ? (
        <section className="fr-card fr-lb-fail" role="alert">
          <svg
            className="fr-lb-cut"
            width="92"
            height="56"
            viewBox="0 0 92 56"
            aria-hidden
          >
            <rect x="2" y="10" width="30" height="36" rx="11" />
            <rect x="60" y="10" width="30" height="36" rx="11" />
            <path d="M32 28h9M51 28h9" />
            <path d="M43 21l6 14" className="fr-lb-cut-x" />
          </svg>
          <h2>{ar ? 'الاستمارات ما فتحتش' : 'Your forms did not open'}</h2>
          <p>
            {ar
              ? 'استماراتك وردود عملائك في أمان. غالبًا النت فصل لحظة.'
              : 'Your forms and replies are safe. The connection probably dropped for a moment.'}
          </p>
          <Btn look="main" onClick={retryLoad}>
            {ar ? 'جرّب تاني' : 'Try again'}
          </Btn>
        </section>
      ) : (
        <>
          {lib.find || lib.old ? null : (
            <Starter
              onStart={start}
              onReady={(s) => {
                const id = createForm(undefined, s.make());
                go({ view: 'edit', form: id });
              }}
              roomy={forms.length === 0}
            />
          )}
          {!lib.find && !lib.old && news.length ? (
            <Arrived news={news} all={waiting} />
          ) : null}
          {forms.length ? (
            <section
              className="fr-card fr-lb-list"
              aria-label={ar ? 'استماراتك' : 'Your forms'}
            >
              <AnimatePresence mode="popLayout" initial={false}>
                {lib.list.map((f) => (
                  <Row
                    key={f.draft.id}
                    form={f}
                    inside={lib.inside(f)}
                    news={lib.news(f)}
                  />
                ))}
              </AnimatePresence>
              {lib.list.length === 0 ? (
                <p className="fr-lb-none">
                  {lib.find
                    ? ar
                      ? `مفيش استمارة أو سؤال فيه «${lib.find}»`
                      : `No form or question contains “${lib.find}”`
                    : ar
                      ? 'الأرشيف فاضي'
                      : 'The archive is empty'}
                </p>
              ) : null}
              {lib.archivedCount || lib.old ? (
                <button
                  type="button"
                  className="fr-lb-old"
                  onClick={() => lib.setOld(!lib.old)}
                >
                  {lib.old
                    ? ar
                      ? 'ارجع لاستماراتك'
                      : 'Back to your forms'
                    : ar
                      ? `الأرشيف (${lib.archivedCount})`
                      : `Archive (${lib.archivedCount})`}
                </button>
              ) : null}
              {masterIntake && !lib.find && !lib.old ? (
                <Link className="fr-lb-old fr-lb-master" href={masterIntake}>
                  <LayoutTemplate size={16} aria-hidden />
                  {ar
                    ? 'الاستمارة الأساسية لكل ورك سبيس جديد'
                    : 'Master intake for new workspaces'}
                </Link>
              ) : null}
            </section>
          ) : null}
        </>
      )}
    </>
  );
}

/** What came back since the coach last looked. Clients who said the same thing stand together, so five replies about food are one story. */
function Arrived({ news, all: total }: { news: Entry[]; all: number }) {
  const { ar, lang, forms, entries, personOf, today, askedIn } = useStudio();
  const go = useGo();
  const most = usePhone() ? 2 : 4;
  const list = useMemo(() => {
    const all = news.flatMap((e) => {
      const form = forms.find((f) => f.draft.id === e.formId)!;
      const asked =
        askedIn(e)?.questions ?? (form.live ?? form.draft).questions;
      const before = entries
        .filter(
          (x) =>
            x.formId === e.formId &&
            x.clientId === e.clientId &&
            x.answeredOn &&
            !x.brief &&
            x.sentOn < e.sentOn,
        )
        .sort((a, b) => b.sentOn.localeCompare(a.sentOn))[0];
      const client = personOf(e.clientId);
      if (!client) return [];
      return standouts(asked, e.answers, before?.answers ?? null)
        .filter((x) => form.role === 'checkin' || x.why !== 'opened')
        .map((s) => ({
          e,
          s,
          q: asked.find((x) => x.id === s.questionId)!,
          before,
          client,
        }));
    });
    const by = new Map<string, typeof all>();
    for (const x of all) {
      const key = x.s.why === 'wrote' ? `${x.e.id}w` : `${x.q.id}${x.s.why}`;
      by.set(key, [...(by.get(key) ?? []), x]);
    }
    const told = new Set<string>();
    return [...by.values()]
      .sort(
        (a, b) => RANK[a[0]!.s.why] - RANK[b[0]!.s.why] || b.length - a.length,
      )
      .filter((g) => {
        if (g.every((x) => told.has(x.client.id))) return false;
        g.forEach((x) => told.add(x.client.id));
        return true;
      })
      .slice(0, most);
  }, [news, forms, entries, personOf, most, askedIn]);
  if (!list.length) return null;
  const shown = new Set(list.flatMap((g) => g.map((x) => x.e.id)));
  const rest = total - shown.size;
  return (
    <section
      className="fr-ar-in"
      data-calm="70"
      data-f={FAMILY[kindOf(list[0]![0]!.q).id]}
    >
      <header>
        <h2>{ar ? 'ابدأ بالردود دي' : 'Start with these replies'}</h2>
        {rest > 0 ? (
          <button
            type="button"
            className="fr-ar-rest"
            onClick={() =>
              go({ view: 'answers', form: list[0]![0]!.e.formId, client: null })
            }
          >
            {ar
              ? `و${count(rest, lang, ['', ''], ['رد كمان', 'ردّين كمان', 'ردود كمان', 'رد كمان'])}`
              : `${rest} more`}
          </button>
        ) : null}
      </header>
      <ul>
        {list.map((g) => {
          const { e, s, q, before, client } = g[0]!;
          const nums = g
            .map((x) => x.e.answers[q.id])
            .filter((v): v is number => typeof v === 'number');
          const lo = Math.min(...nums),
            hi = Math.max(...nums);
          const head =
            s.why === 'opened'
              ? nums.length && lo !== hi
                ? ar
                  ? `من ${lo} لـ ${said(q, hi, lang)}`
                  : `${lo} to ${said(q, hi, lang)}`
                : said(q, e.answers[q.id], lang)
              : g.length > 1
                ? s.why === 'down'
                  ? ar
                    ? 'نزل عن المرة اللي فاتت'
                    : 'Lower than last time'
                  : s.why === 'up'
                    ? ar
                      ? 'طلع عن المرة اللي فاتت'
                      : 'Higher than last time'
                    : why(q, s, e, before, lang)
                : why(q, s, e, before, lang);
          return (
            <li key={`${e.id}${s.questionId}`}>
              <button
                type="button"
                className="fr-gl-live"
                onClick={() =>
                  go({ view: 'answers', form: e.formId, client: e.clientId })
                }
                data-f={FAMILY[kindOf(q).id]}
              >
                <Glyph
                  kind={kindOf(q).id}
                  size={36}
                  value={valueOf(q, nums.length ? lo : e.answers[q.id])}
                />
                {s.why === 'wrote' ? (
                  <b data-quote dir="auto">
                    {head}
                  </b>
                ) : (
                  <>
                    <b>{head}</b>
                    <small>{wordsOf(q, lang)}</small>
                  </>
                )}
                <span className="fr-ar-who">
                  {g.length > 1 ? (
                    <>
                      <span className="fr-faces">
                        {g.slice(0, 4).map((x) => (
                          <Face
                            key={x.client.id}
                            name={x.client.name[lang]}
                            seed={x.client.id}
                            size={26}
                          />
                        ))}
                      </span>
                      <bdi>{clientsCount(g.length, lang)}</bdi>
                    </>
                  ) : (
                    <>
                      <Face
                        name={client.name[lang]}
                        seed={client.id}
                        size={26}
                      />
                      <bdi>{client.name[lang]}</bdi>
                      <time>{ago(e.answeredOn!, today, lang)}</time>
                    </>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Row({
  form,
  inside,
  news,
}: {
  form: StudioForm;
  inside: string | null;
  news: number;
}) {
  const { ar, lang, clients, personOf, today, entries } = useStudio();
  const go = useGo();
  const { draft } = form;
  const title =
    draft.title[lang] ||
    draft.title.ar ||
    draft.title.en ||
    (ar ? 'استمارة جديدة' : 'New form');
  const next =
    form.rule && form.live
      ? upcoming(form.rule, clients, today, 60)[0]
      : undefined;
  const who = entries
    .filter((e) => e.formId === draft.id && e.state === 'new')
    .flatMap((e) => personOf(e.clientId) ?? [])
    .filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i)
    .slice(0, 4);
  const open = () => go({ view: 'edit', form: draft.id });
  return (
    <motion.article
      layout="position"
      className="fr-lb-row"
      data-surface={draft.id}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.1 } }}
      transition={travel}
      onClick={open}
    >
      <div className="fr-lb-name">
        <h3 aria-level={2}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              open();
            }}
          >
            <bdi data-t={draft.id}>{title}</bdi>
          </button>
        </h3>
        <p data-calm="90">
          {inside ? (
            <>
              {ar ? 'فيها: ' : 'Has: '}
              {inside}
            </>
          ) : form.shut ? (
            <strong className="fr-shut">
              {ar
                ? 'العملاء مش قادرين يفتحوها. انشرها تاني.'
                : 'Clients cannot open it. Publish it again.'}
            </strong>
          ) : form.live ? (
            tell(form.rule, clients, today, lang)
          ) : ar ? (
            `مسودة، آخر تعديل ${ago(form.editedOn, today, lang)}`
          ) : (
            `Draft, edited ${midway(ago(form.editedOn, today, lang))}`
          )}
        </p>
      </div>
      <Strand form={draft} size={33} max={24} fit />
      <div className="fr-lb-end" data-calm="80">
        {news ? (
          <button
            type="button"
            className="fr-lb-news"
            onClick={(e) => {
              e.stopPropagation();
              go({ view: 'answers', form: draft.id, client: null });
            }}
          >
            <span className="fr-faces" aria-hidden>
              {who.map((c) => (
                <Face key={c.id} name={c.name[lang]} seed={c.id} size={26} />
              ))}
            </span>
            <span>
              {count(
                news,
                lang,
                ['new reply', 'new replies'],
                ['رد جديد', 'ردّين جداد', 'ردود جديدة', 'رد جديد'],
              )}
            </span>
          </button>
        ) : next ? (
          <span className="fr-lb-next">
            <b>{friendly(next.day, today, lang)}</b>
            <small>{clientsCount(next.clients.length, lang)}</small>
          </span>
        ) : (
          <span className="fr-lb-next">
            <small>
              {form.live
                ? form.rule?.moment === 'hand'
                  ? ar
                    ? 'بتبعتها بنفسك'
                    : 'You send it'
                  : ''
                : about(draft, lang)}
            </small>
          </span>
        )}
        <RowMenu form={form} />
      </div>
    </motion.article>
  );
}

function RowMenu({ form }: { form: StudioForm }) {
  const { ar, archive, restore, remove, createForm, say } = useStudio();
  const go = useGo();
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const act = (f: () => void) => () => {
    setOpen(false);
    f();
  };
  const locked = form.role === 'checkin' || form.role === 'onboarding';
  const ref = useRef<HTMLButtonElement>(null);
  const erase = () => {
    // The row this was opened from leaves, so the keyboard goes on from the one beside it.
    const row = ref.current?.closest('article');
    const near = row?.nextElementSibling ?? row?.previousElementSibling;
    setOpen(false);
    remove(form.draft.id);
    say(ar ? 'المسودة اتمسحت' : 'Draft deleted');
    window.setTimeout(
      () => near?.querySelector<HTMLElement>('h3 button')?.focus(),
      180,
    );
  };
  return (
    <span onClick={(e) => e.stopPropagation()}>
      <Pop
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (o) setSure(false);
        }}
        align="end"
        width={250}
        title={
          form.draft.title[ar ? 'ar' : 'en'] ||
          form.draft.title.ar ||
          form.draft.title.en ||
          (ar ? 'استمارة جديدة' : 'New form')
        }
        trigger={
          <Icon ref={ref} label={ar ? 'المزيد' : 'More'}>
            <MoreHorizontal size={18} />
          </Icon>
        }
      >
        {sure ? (
          <div
            className="fr-sd-fact fr-ed-stay"
            role="group"
            aria-label={ar ? 'مسح المسودة' : 'Delete the draft'}
          >
            <b>{ar ? 'نمسح المسودة دي؟' : 'Delete this draft?'}</b>
            <small id={`gone-${form.draft.id}`}>
              {ar
                ? 'هتتمسح بكل أسئلتها، ومش هترجع تاني. محدش من عملائك استلمها.'
                : 'It goes with all its questions and cannot come back. No client ever received it.'}
            </small>
            <span>
              <Btn
                data-bad
                aria-describedby={`gone-${form.draft.id}`}
                onClick={erase}
              >
                {ar ? 'امسحها خالص' : 'Delete for good'}
              </Btn>
              <Btn look="quiet" autoFocus onClick={() => setSure(false)}>
                {ar ? 'سيبها' : 'Keep it'}
              </Btn>
            </span>
          </div>
        ) : (
          <div className="fr-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={act(() => {
                const id = createForm(form);
                say(ar ? 'اتعملت نسخة' : 'Copy made');
                go({ view: 'edit', form: id });
              })}
            >
              <Copy size={17} />
              {ar ? 'اعمل نسخة وعدّل فيها' : 'Copy it and edit the copy'}
            </button>
            {locked ? (
              <p>
                {ar
                  ? 'كل عملائك شغالين بيها، فمينفعش تتأرشف.'
                  : 'All your clients use this one, so it cannot be archived.'}
              </p>
            ) : form.archived ? (
              <button
                type="button"
                role="menuitem"
                onClick={act(() => restore(form.draft.id))}
              >
                <ArchiveRestore size={17} />
                {ar ? 'رجّعها' : 'Bring it back'}
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                onClick={act(() => {
                  const { rule } = form;
                  archive(form.draft.id);
                  say(
                    ar
                      ? 'اتأرشفت، ومش هتتبعت تاني'
                      : 'Archived. It will not be sent again',
                    { undo: () => restore(form.draft.id, rule) },
                  );
                })}
              >
                <Archive size={17} />
                {ar ? 'أرشفها' : 'Archive it'}
              </button>
            )}
            {form.removable && !locked ? (
              <button
                type="button"
                role="menuitem"
                data-bad
                onClick={() => setSure(true)}
              >
                <Trash2 size={17} />
                {ar ? 'امسح المسودة' : 'Delete the draft'}
              </button>
            ) : null}
          </div>
        )}
      </Pop>
    </span>
  );
}

function Loading() {
  const { ar } = useStudio();
  return (
    <section
      className="fr-card fr-lb-list fr-lb-wait"
      role="status"
      aria-label={ar ? 'بيفتح استماراتك' : 'Opening your forms'}
    >
      {[9, 14, 10, 8].map((n, r) => (
        <div key={r} className="fr-lb-row">
          <div className="fr-lb-name">
            <i style={{ inlineSize: 150 - r * 14 }} />
            <i style={{ inlineSize: 230 - r * 20 }} />
          </div>
          <div className="fr-st" aria-hidden>
            {Array.from({ length: n }, (_, i) => (
              <u key={i} style={{ animationDelay: `${(i + r * 3) * 60}ms` }} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
