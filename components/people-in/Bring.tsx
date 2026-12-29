'use client';

/** Bringing people into a gym. One page: a person, or the sheet that was dropped on it. The Platform Owner and the owner of a gym use the same one. */
import { ArrowLeft, ArrowRight, FileUp, Link2, Undo2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Locale } from '../../lib/design/preferences';
import type { LinkOffer } from '../../lib/registration-links/list-model';
import { useReportUnsaved } from '../po/deck/useReportUnsaved';
import { Act, After } from './Act';
import { Deal } from './Deal';
import { Facts, Name } from './Facts';
import { Line } from './Line';
import { People, type Many } from './People';
import { dayFrom, letters } from './read';
import { MAX_BYTES, open, type Refused, type Sheet } from './sheet';
import { useNewcomer, type Country, type Port } from './store';
import { dayText, wordsFor } from './words';
import './people.css';

export type Look = 'record' | 'price' | 'line';

const Mark = () => (
  <span className="pi-mark" aria-hidden>
    <svg viewBox="0 0 52 52" width="52" height="52">
      <circle cx="22" cy="20" r="6.5" />
      <path d="M10.500 39c1-7 5.500-10.500 11.500-10.500S32.500 32 33.500 39z" />
      <path
        d="M38 19.500v11M32.500 25h11"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    </svg>
  </span>
);

export function Bring({
  offers,
  countries,
  port,
  many,
  l,
  look = 'record',
  sample,
}: {
  offers: LinkOffer[];
  countries: Country[];
  port: Port;
  many: Many;
  l: Locale;
  look?: Look;
  sample?: () => File;
}) {
  const t = wordsFor(l);
  const who = useNewcomer({ offers, countries, port });
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [no, setNo] = useState<Refused | null>(null);
  const [over, setOver] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLElement>(null);
  const saved = who.state.name === 'saved';
  const { person } = who;
  useReportUnsaved(
    !!(sheet || (!saved && (person.name || person.phone || person.email))),
  );

  const take = async (f: File | undefined) => {
    if (!f) return;
    setNo(null);
    if (f.size > MAX_BYTES) return setNo('big');
    if (/\.(xlsx?|numbers|pdf|jpe?g|png|zip)$/i.test(f.name))
      return setNo('kind');
    const got = open(f.name, letters(await f.arrayBuffer()));
    if (typeof got === 'string') setNo(got);
    else setSheet(got);
  };
  /** Rows copied from a sheet, wherever they are pasted. */
  const rows = (text: string) => {
    if (text.trim().split(/\r?\n/).length < 3 || !/\t|,/.test(text))
      return false;
    const got = open(t.sheet, text);
    if (typeof got === 'string') return false;
    setSheet(got);
    return true;
  };

  /* A phone's keyboard makes the page shorter, not longer: the way on stays above it. */
  useEffect(() => {
    const v = window.visualViewport;
    const el = root.current;
    if (!v || !el) return;
    const fit = () => {
      el.style.setProperty('--vh', `${v.height}px`);
      el.style.setProperty('--vt', `${v.offsetTop}px`);
      el.toggleAttribute('data-keys', innerHeight - v.height > 160);
    };
    fit();
    v.addEventListener('resize', fit);
    v.addEventListener('scroll', fit);
    return () => {
      v.removeEventListener('resize', fit);
      v.removeEventListener('scroll', fit);
    };
  }, []);
  /* With a real keyboard the first letter can be typed at once. */
  useEffect(() => {
    if (
      matchMedia('(hover: hover) and (pointer: fine)').matches &&
      look === 'record'
    )
      root.current
        ?.querySelector<HTMLElement>('[data-fact="name"] textarea')
        ?.focus({ preventScroll: true });
  }, [look]);

  const Back = l === 'ar' ? ArrowRight : ArrowLeft;
  const act = saved ? <After who={who} l={l} /> : <Act who={who} l={l} />;
  let body: ReactNode;
  if (sheet)
    body = (
      <People
        sheet={sheet}
        onSheet={setSheet}
        offers={offers}
        port={many}
        l={l}
      />
    );
  else if (look === 'price')
    body = (
      <div className="pi-priced" data-on={!!who.draft.offer || undefined}>
        <Deal who={who} l={l} solid={saved} wide />
        {who.draft.offer ? (
          <div className="pi-person">
            <Name who={who} l={l} solid={saved} />
            <Facts who={who} l={l} solid={saved} />
            {act}
          </div>
        ) : null}
      </div>
    );
  else if (look === 'line')
    body = (
      <Line who={who} l={l} solid={saved}>
        <Deal who={who} l={l} solid={saved} />
        {act}
      </Line>
    );
  else
    body = (
      <div className="pi-record">
        <div className="pi-person">
          <Name who={who} l={l} solid={saved} />
          <Facts who={who} l={l} solid={saved} />
        </div>
        <div className="pi-side">
          <Deal who={who} l={l} solid={saved} />
          {act}
        </div>
      </div>
    );
  return (
    <main
      ref={root}
      className="pi"
      data-over-frame
      data-look={look}
      data-over={over || undefined}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setOver(false);
        void take(e.dataTransfer.files[0]);
      }}
      onPasteCapture={(e) => {
        if (!sheet && rows(e.clipboardData.getData('text'))) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <header className="pi-head">
        <button
          type="button"
          className="pi-x"
          aria-label={sheet ? t.back : t.close}
          onClick={() => (sheet ? setSheet(null) : port.leave())}
        >
          {sheet ? <Back size={22} aria-hidden /> : <X size={22} aria-hidden />}
        </button>
        <Mark />
        <h1>{sheet ? t.titleMany : t.title}</h1>
        {sheet || saved ? null : (
          <div className="pi-ways">
            <p>
              <span>{t.notHere}</span>
              <button type="button" onClick={port.links}>
                <Link2 size={18} aria-hidden />
                {t.sendLink}
              </button>
            </p>
            <p>
              <span>{t.haveSheet}</span>
              <button
                type="button"
                onClick={() => pick.current!.click()}
                title={`${t.sheetHint}. ${t.sheetLimit}`}
              >
                <FileUp size={18} aria-hidden />
                {t.bringSheet}
              </button>
              {sample ? (
                <button
                  type="button"
                  data-sample
                  onClick={() => void take(sample())}
                >
                  {t.sample}
                </button>
              ) : null}
            </p>
          </div>
        )}
        <input
          ref={pick}
          type="file"
          accept=".csv,.txt,.tsv,text/csv"
          hidden
          onChange={(e) => {
            void take(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </header>
      {no ? (
        <p className="pi-trouble" role="alert">
          {t.bad[no]}
          <button
            type="button"
            className="pi-link"
            onClick={() => pick.current!.click()}
          >
            {t.choose}
          </button>
        </p>
      ) : null}
      {who.landed && !sheet && !saved ? (
        <p className="pi-landed" role="status">
          {t.landed}: {who.landed.facts.map((f) => t.fact[f]).join(t.comma)}
          {who.landed.doubt ? (
            <span className="pi-doubt">
              {(['dmy', 'mdy'] as const).map((o) => {
                const day = dayFrom(who.landed!.doubt!, o)!;
                return (
                  <button
                    key={o}
                    type="button"
                    aria-pressed={person.birth === day}
                    onClick={() => who.settle(day)}
                  >
                    {dayText(day, l)}
                  </button>
                );
              })}
            </span>
          ) : null}
          <button type="button" className="pi-link" onClick={who.unland}>
            <Undo2 size={15} aria-hidden />
            {t.undo}
          </button>
        </p>
      ) : null}
      {body}
      {over ? (
        <div className="pi-drop" aria-hidden>
          <b>{t.dropNow}</b>
        </div>
      ) : null}
    </main>
  );
}
