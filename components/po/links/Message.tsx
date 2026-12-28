'use client';

/** The client's message: chosen and copied on the link's own step, written on a step of its own. */
import {
  Banknote,
  Building2,
  CalendarDays,
  Clock3,
  HandCoins,
  Link2,
  ListChecks,
  Package,
  RotateCcw,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { Link } from '../../../lib/platform-owner/registration-links';
import { useWords } from './logic';
import { useData } from './store';
import {
  chooseMessageAction,
  dropMessageAction,
  saveMessageAction,
} from '../../../app/(app)/po-registration-links';
import { copyFor, type Copy } from './copy';
import { fly } from './move';
import {
  blank,
  fill,
  has,
  holdsAddress,
  ORIGINAL,
  same,
  tidy,
  valuesFor,
  VARS,
  type Body,
  type Template,
  type Var,
} from './template';
import { Seg } from './ui';

const ICON: Record<Var, LucideIcon> = {
  workspace: Building2,
  package: Package,
  days: CalendarDays,
  price: Banknote,
  first: HandCoins,
  plan: ListChecks,
  ends: Clock3,
  link: Link2,
};
export const LANGS = [
  { key: 'ar', text: 'العربية', lang: 'ar' },
  { key: 'en', text: 'English', lang: 'en' },
] as const;

/** Where an address begins, as it is read, and the half that belongs to one link. */
export const partsOfAddress = (address: string) => {
  const at = address.lastIndexOf('/') + 1;
  return {
    host: address.slice(0, at).replace(/^https?:\/\//, ''),
    secret: address.slice(at),
  };
};

/** Which message is used, and the one being written. */
export function useMessages() {
  const { locale } = useWords();
  const c = copyFor(locale);
  const { messages } = useData();
  const [kept, setKept] = useState(messages);
  const [from, setFrom] = useState(messages);
  if (from !== messages) {
    setFrom(messages);
    setKept(messages);
  }
  const [working, setWorking] = useState(false);
  const [trouble, setTrouble] = useState<'many' | 'failed' | null>(null);
  const [lang, setLang] = useState<Locale>(locale);
  const [draft, setDraft] = useState<Template | null>(null);
  const chosen = kept.list.find((x) => x.id === kept.chosen) ?? ORIGINAL;
  const open = (d: Template | null) => {
    setTrouble(null);
    setDraft(d);
  };
  const fresh = (from: Pick<Template, 'ar' | 'en'>): Template => ({
    id: crypto.randomUUID(),
    name: c.mine(kept.list.length + 1),
    ar: from.ar,
    en: from.en,
  });
  return {
    lang,
    setLang,
    list: kept.list,
    chosen,
    choose: (id: string) => {
      const next = id === ORIGINAL.id ? null : id;
      setKept((k) => ({ ...k, chosen: next }));
      /* Which one comes up next time is a convenience: if it is not kept, nothing here is wrong. */
      void chooseMessageAction(next).catch(() => {});
    },
    draft,
    /** LIFTER's own words are never written over: changing them starts a message of your own. */
    write: (another = false) =>
      open(
        another
          ? fresh(blank())
          : chosen === ORIGINAL
            ? fresh(ORIGINAL)
            : { ...chosen },
      ),
    set: useCallback(
      (patch: Partial<Template>) =>
        setDraft((d) => (d ? { ...d, ...patch } : d)),
      [],
    ),
    close: () => open(null),
    working,
    trouble,
    ready: !!draft && has(draft.ar, 'link') && has(draft.en, 'link'),
    /** Kept first, shown after: gives back what to change on screen, or null when it could not be kept. */
    save: async () => {
      if (!draft || working) return null;
      const d: Template = {
        ...draft,
        name: draft.name.trim() || c.mine(1),
        ar: tidy(draft.ar),
        en: tidy(draft.en),
      };
      setWorking(true);
      setTrouble(null);
      const r = await saveMessageAction(d).catch(() => 'failed' as const);
      setWorking(false);
      if (r !== 'ok') {
        setTrouble(r === 'too_many' ? 'many' : 'failed');
        return null;
      }
      return () => {
        setKept((k) => ({
          list: k.list.some((x) => x.id === d.id)
            ? k.list.map((x) => (x.id === d.id ? d : x))
            : [...k.list, d],
          chosen: d.id,
        }));
        setDraft(null);
      };
    },
    saved: !!draft && kept.list.some((x) => x.id === draft.id),
    drop: async () => {
      if (!draft || working) return null;
      const { id } = draft;
      setWorking(true);
      setTrouble(null);
      const ok = await dropMessageAction(id).catch(() => false);
      setWorking(false);
      if (!ok) {
        setTrouble('failed');
        return null;
      }
      return () => {
        setKept((k) => ({
          list: k.list.filter((x) => x.id !== id),
          chosen: k.chosen === id ? null : k.chosen,
        }));
        setDraft(null);
      };
    },
  };
}
export type Messages = ReturnType<typeof useMessages>;

/** The message as the client will read it. What was filled in is a little stronger, so it can be checked at a glance. */
export function Reading({
  body,
  link,
  address,
  lang,
  full,
}: {
  body: Body;
  link: Link;
  address: string;
  lang: Locale;
  /** Someone has asked to see the address. */
  full?: boolean;
}) {
  const { wsName } = useWords();
  const values = valuesFor(link, lang, wsName, address);
  return body.map((p, i) =>
    typeof p === 'string' ? (
      p
    ) : p.v === 'link' ? (
      <span key={i} className="rx-says-link" dir="ltr" lang="en">
        {partsOfAddress(address).host}
        {full ? partsOfAddress(address).secret : `••••••••${address.slice(-4)}`}
      </span>
    ) : (
      <b key={i} data-var={p.v}>
        {values[p.v]}
      </b>
    ),
  );
}
/** Exactly what goes into the clipboard. The address comes from memory, never from the screen. */
export const messageText = (
  body: Body,
  link: Link,
  lang: Locale,
  workspace: string,
  address: string,
) => fill(tidy(body), valuesFor(link, lang, workspace, address));

/* ------------------------------------------------------------- writing */

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/* An empty letter after each detail gives the caret somewhere to stand. */
const REST = '\u200b';
const chip = (x: Var, c: Copy) =>
  `<span class="rx-chip" contenteditable="false" data-var="${x}">${esc(c.vars[x])}</span>${REST}`;
const toHtml = (body: Body, c: Copy) =>
  body.map((p) => (typeof p === 'string' ? esc(p) : chip(p.v, c))).join('');
function fromDom(el: Node): Body {
  const out: Body = [];
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE)
      out.push(
        (n.textContent ?? '').replaceAll(REST, '').replaceAll('\u00a0', ' '),
      );
    else if (n instanceof HTMLElement) {
      const x = n.dataset.var as Var | undefined;
      if (x) out.push({ v: x });
      else if (n.tagName === 'BR') out.push('\n');
      else {
        if (n.tagName === 'DIV' && out.length) out.push('\n');
        n.childNodes.forEach(walk);
      }
    }
  };
  el.childNodes.forEach(walk);
  return tidy(out);
}

export function Writer({
  m,
  link,
  address,
}: {
  m: Messages;
  link: Link;
  address: string;
}) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const { draft, lang, set } = m;
  const box = useRef<HTMLDivElement>(null);
  const caret = useRef<Range | null>(null);
  const [view, setView] = useState<'write' | 'read'>('write');
  const [told, setTold] = useState(false);
  const body = draft![lang];
  const id = draft!.id;

  /* The text belongs to the browser while it is being written; it is only put there when another one is opened. */
  const opened = useRef({ body, c });
  useEffect(() => {
    opened.current = { body, c };
  });
  const put = useCallback((b: Body, words: Copy) => {
    const el = box.current;
    if (!el) return;
    el.innerHTML = toHtml(b, words);
    caret.current = null;
    /* Ready to go on writing: at the end of the words, before the line the link stands on. */
    const link = [...el.querySelectorAll('[data-var=link]')].at(-1);
    const lead = link?.previousSibling;
    if (lead?.nodeType !== Node.TEXT_NODE) return;
    const text = lead.textContent ?? '';
    const range = document.createRange();
    range.setStart(lead, text.endsWith('\n') ? text.length - 1 : text.length);
    range.collapse(true);
    caret.current = range;
  }, []);
  useLayoutEffect(() => {
    put(opened.current.body, opened.current.c);
  }, [lang, id, put]);
  useEffect(() => {
    const save = () => {
      const s = getSelection();
      if (s?.rangeCount && box.current?.contains(s.anchorNode))
        caret.current = s.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', save);
    return () => document.removeEventListener('selectionchange', save);
  }, []);
  const read = () => {
    const el = box.current!;
    if (holdsAddress(el.textContent ?? '')) {
      /* An address belongs to one client. In a message that is kept it can only be the detail. */
      const clean = fromDom(el);
      put(clean, c);
      const made = [...el.querySelectorAll('[data-var=link]')].at(-1);
      if (made?.nextSibling) getSelection()?.collapse(made.nextSibling, 1);
      set({ [lang]: clean });
      setTold(true);
      return;
    }
    set({ [lang]: fromDom(el) });
  };
  const add = (x: Var, from: Element | null) => {
    const el = box.current!;
    el.focus({ preventScroll: true });
    const s = getSelection()!;
    if (caret.current && el.contains(caret.current.startContainer)) {
      s.removeAllRanges();
      s.addRange(caret.current);
    } else {
      s.selectAllChildren(el);
      s.collapseToEnd();
    }
    const before = new Set(el.querySelectorAll('.rx-chip'));
    /* A detail is a word: it gets its spaces without being asked. */
    const r = s.getRangeAt(0);
    const ahead = document.createRange();
    ahead.selectNodeContents(el);
    ahead.setEnd(r.startContainer, r.startOffset);
    const behind = document.createRange();
    behind.selectNodeContents(el);
    behind.setStart(r.endContainer, r.endOffset);
    const a = ahead.toString().replaceAll(REST, '').at(-1);
    const b = behind.toString().replaceAll(REST, '')[0];
    /* The browser's own command, so Undo takes it back. */
    document.execCommand(
      'insertHTML',
      false,
      `${a && !/[\s(«“]/.test(a) ? ' ' : ''}${chip(x, c)}${b && /[\p{L}\p{N}]/u.test(b) ? ' ' : ''}`,
    );
    const made = [...el.querySelectorAll<HTMLElement>('.rx-chip')].find(
      (n) => !before.has(n),
    );
    made?.scrollIntoView({ block: 'nearest' });
    if (from) fly(from, made, { duration: 340 });
  };
  const missing = !has(body, 'link');
  return (
    <div className="rx-step rx-write" data-step="message" data-view={view}>
      <div className="rx-write-top">
        <label>
          <span className="sr-only">{c.name}</span>
          <input
            value={draft!.name}
            maxLength={40}
            dir="auto"
            onChange={(e) => set({ name: e.target.value })}
          />
        </label>
        <Seg<Locale>
          calm
          label={t.messageLang}
          value={lang}
          onChange={m.setLang}
          options={LANGS}
        />
        <Seg<'write' | 'read'>
          calm
          className="rx-write-view"
          label={c.preview}
          value={view}
          onChange={setView}
          options={[
            { key: 'write', text: c.write },
            { key: 'read', text: c.read },
          ]}
        />
      </div>
      <div className="rx-write-area">
        <div
          ref={box}
          className="rx-editor"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline
          aria-label={c.editor}
          data-first
          lang={lang}
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          spellCheck
          onInput={read}
          onFocus={(e) => {
            /* Reached without a pointer: go to where the writing left off. */
            const s = getSelection();
            if (
              caret.current &&
              s?.anchorOffset === 0 &&
              s.anchorNode === e.currentTarget.firstChild
            ) {
              s.removeAllRanges();
              s.addRange(caret.current);
            }
          }}
          onPaste={(e) => {
            e.preventDefault();
            document.execCommand(
              'insertText',
              false,
              e.clipboardData.getData('text/plain'),
            );
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              document.execCommand('insertLineBreak');
            } else if (
              (e.metaKey || e.ctrlKey) &&
              ['b', 'i', 'u'].includes(e.key.toLowerCase())
            )
              e.preventDefault();
          }}
          onDrop={(e) => e.preventDefault()}
        />
        <div className="rx-vars">
          <p>
            <b>{c.insert}</b>
            {c.insertHint}
          </p>
          <div>
            {VARS.map((x) => {
              const Icon = ICON[x];
              return (
                <button
                  key={x}
                  type="button"
                  data-var={x}
                  data-used={has(body, x) || undefined}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={(e) => add(x, e.currentTarget)}
                >
                  <Icon size={15} aria-hidden />
                  {c.vars[x]}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="rx-write-see">
        <h3>{c.preview}</h3>
        <div
          className="rx-says"
          data-flip="says"
          lang={lang}
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
        >
          <p>
            <Reading body={body} link={link} address={address} lang={lang} />
          </p>
        </div>
        {m.trouble ? (
          <p className="rx-note-line" data-warn role="alert">
            <TriangleAlert size={16} aria-hidden />
            <span>{m.trouble === 'many' ? c.tooMany : c.notSaved}</span>
          </p>
        ) : missing ? (
          <p className="rx-note-line" data-warn role="status">
            <TriangleAlert size={16} aria-hidden />
            <span>{c.noLink}</span>
            <button
              type="button"
              className="rx-text-btn"
              onClick={() => add('link', null)}
            >
              {c.addLink}
            </button>
          </p>
        ) : told ? (
          <p className="rx-note-line" role="status">
            <Link2 size={16} aria-hidden />
            <span>{c.secret}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
export function WriterEnd({
  m,
  onDone,
}: {
  m: Messages;
  onDone: (change: () => void, saved: boolean) => void;
}) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const { draft, lang } = m;
  const plain = useMemo(
    () => !!draft && same(draft[lang], ORIGINAL[lang]),
    [draft, lang],
  );
  /* Asked for again, the same text has to be put back into the page too: a new id does that. */
  const restore = () => {
    const el = document.querySelector<HTMLElement>('.rx-editor');
    m.set({ [lang]: ORIGINAL[lang] });
    if (el) el.innerHTML = toHtml(ORIGINAL[lang], c);
  };
  return (
    <footer className="rx-end">
      <div className="rx-end-start">
        <button
          type="button"
          className="rx-text-btn"
          data-quiet
          disabled={plain}
          onClick={restore}
        >
          <RotateCcw size={16} aria-hidden />
          {c.restore}
        </button>
        {m.saved ? (
          <button
            type="button"
            className="rx-icon"
            data-bin
            aria-label={c.drop}
            data-hint={c.drop}
            aria-disabled={m.working || undefined}
            onClick={() =>
              void m.drop().then((done) => done && onDone(done, false))
            }
          >
            <Trash2 size={17} aria-hidden />
          </button>
        ) : null}
      </div>
      <button
        type="button"
        className="rx-btn"
        onClick={() => onDone(m.close, false)}
      >
        {t.cancel}
      </button>
      <button
        type="button"
        className="rx-btn"
        data-main
        aria-disabled={!m.ready || m.working || undefined}
        data-busy={m.working || undefined}
        onClick={() => {
          if (m.ready) void m.save().then((done) => done && onDone(done, true));
          else if (draft && has(draft[lang], 'link'))
            m.setLang(lang === 'ar' ? 'en' : 'ar');
        }}
      >
        {c.save}
      </button>
    </footer>
  );
}
