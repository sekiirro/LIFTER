'use client';

/** A new person: who they look like, who they are, what they do and where. The person in front keeps up with every line. */
import { Check } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import {
  cleanName,
  isNameAllowed,
  ROLES,
  type Person,
  type Role,
} from '../../../lib/platform-owner/people';
import { useTeam, type Draft } from './store';
import { Find, RoleIcon, Segments, WsTile } from './ui';
import type { Figure, Grounds } from './figure';
import { Cast } from './Wardrobe';

type Miss = Partial<
  Record<'name' | 'email' | 'role' | 'places' | 'amount', string>
>;
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function missing(
  d: Draft,
  t: ReturnType<typeof useTeam>['t'],
  people: readonly Person[],
): Miss {
  const m: Miss = {};
  const name = cleanName(d.name);
  if (name.length < 2) m.name = t.needName;
  else if (!isNameAllowed(name)) m.name = t.nameLetters;
  if (!MAIL.test(d.email.trim())) m.email = t.needEmail;
  else if (
    people.some((p) => p.email.toLowerCase() === d.email.trim().toLowerCase())
  )
    m.email = t.takenEmail;
  if (!d.role) m.role = t.needRole;
  if (!d.places.length) m.places = t.needWs;
  if (
    d.role &&
    d.role !== 'owner' &&
    !(/^\d{1,9}(\.\d{1,2})?$/.test(d.amount) && Number(d.amount) > 0)
  )
    m.amount = t.needPay;
  return m;
}
const CURRENCY = {
  Egypt: ['EGP'],
  International: ['EGP', 'USD', 'SAR'],
} as const;

type Props = {
  draft: Draft;
  setDraft: (d: Draft) => void;
  f: Figure;
  taken: Figure[];
  grounds: Grounds;
  onFigure: (f: Figure) => void;
  onTry: (f: Figure | null) => void;
  onCancel: () => void;
  onMade: (p: Person) => void;
};
export function Compose({
  draft: d,
  setDraft,
  f,
  taken,
  grounds,
  onFigure,
  onTry,
  onCancel,
  onMade,
}: Props) {
  const { t, workspaces, create, people, rtl } = useTeam();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [miss, setMiss] = useState<Miss>({});
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const set = (x: Partial<Draft>) => {
    setDraft({ ...d, ...x });
    setMiss(
      (m) =>
        Object.fromEntries(
          Object.entries(m).filter(([k]) => !(k in x)),
        ) as Miss,
    );
  };
  const does: Record<Role, string> = {
    owner: t.ownerDoes,
    coach: t.coachDoes,
    sales: t.salesDoes,
  };
  const free = workspaces.filter((w) => w.open),
    list = free.filter((w) =>
      w.name.toLowerCase().includes(q.trim().toLowerCase()),
    );
  const submit = async () => {
    if (busy) return;
    const m = missing(d, t, people);
    setMiss(m);
    const first = (['name', 'email', 'role', 'places', 'amount'] as const).find(
      (k) => m[k],
    );
    if (first) {
      form.current
        ?.querySelector<HTMLElement>(`[data-at="${first}"] :is(input, button)`)
        ?.focus();
      return;
    }
    setBusy(true);
    const made = await create(d, f);
    setBusy(false);
    if (made) onMade(made);
  };
  const say = (k: keyof Miss) =>
    miss[k] ? (
      <p className="ptr-tm-err" id={`${id}-${k}`} role="alert">
        {miss[k]}
      </p>
    ) : null;
  const paid = d.role && d.role !== 'owner';
  /* On a low screen the pay line opens below the edge, so it is brought up. On a phone the workspaces still come first. */
  const reach = () => {
    const el = form.current?.querySelector('.ptr-pn-paid');
    if (el?.closest('[data-wide]'))
      setTimeout(
        () =>
          el.scrollIntoView({
            block: 'nearest',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'auto'
              : 'smooth',
          }),
        440,
      );
  };
  return (
    <form
      ref={form}
      className="ptr-pn"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="ptr-pn-who">
        <div data-at="name" className="ptr-pn-name">
          <input
            autoFocus
            aria-label={t.theirName}
            placeholder={t.theirName}
            value={d.name}
            maxLength={80}
            autoComplete="off"
            aria-invalid={!!miss.name}
            aria-describedby={miss.name ? `${id}-name` : undefined}
            dir="auto"
            onChange={(e) => set({ name: e.target.value })}
          />
          {say('name')}
        </div>
        <div data-at="email" className="ptr-pn-name ptr-pn-mail">
          <input
            type="email"
            dir="ltr"
            style={{ textAlign: rtl ? 'right' : 'left' }}
            aria-label={t.email}
            placeholder={t.email}
            value={d.email}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!miss.email}
            aria-describedby={miss.email ? `${id}-email` : undefined}
            onChange={(e) => set({ email: e.target.value })}
          />
          {say('email')}
        </div>
      </div>
      <Cast
        f={f}
        taken={taken}
        grounds={grounds}
        onTry={onTry}
        onChange={onFigure}
      />
      <fieldset data-at="role">
        <legend>{t.chooseRole}</legend>
        <div
          className="ptr-pn-roles"
          role="radiogroup"
          aria-label={t.chooseRole}
          data-on={d.role ?? undefined}
          style={
            { '--at': ROLES.indexOf(d.role ?? 'owner') } as React.CSSProperties
          }
        >
          <span className="ptr-pn-roles-on" aria-hidden />
          {ROLES.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={d.role === r}
              onClick={(e) => {
                set({ role: r });
                if (r !== 'owner' && !paid) reach();
                if (d.role !== r)
                  e.currentTarget.dispatchEvent(
                    new CustomEvent('pp-nod', { bubbles: true }),
                  );
              }}
            >
              <RoleIcon role={r} size={19} />
              <b>{t[r]}</b>
              <span>{does[r]}</span>
            </button>
          ))}
        </div>
        {say('role')}
      </fieldset>
      <fieldset data-at="places">
        <legend>{t.chooseWsN}</legend>
        {free.length > 8 ? <Find value={q} onChange={setQ} /> : null}
        <div className="ptr-pn-choose">
          {list.map((w) => {
            const on = d.places.includes(w.id);
            return (
              <button
                key={w.id}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  set({
                    places: on
                      ? d.places.filter((x) => x !== w.id)
                      : [...d.places, w.id],
                  })
                }
              >
                <WsTile ws={w} />
                <bdi title={w.name}>{w.name}</bdi>
                <span className="ptr-pn-tick" aria-hidden>
                  <Check size={13} strokeWidth={3} />
                </span>
              </button>
            );
          })}
        </div>
        {say('places')}
      </fieldset>
      <div
        className="ptr-pp-fold ptr-pn-paid"
        data-open={paid || undefined}
        inert={paid ? undefined : true}
      >
        <div className="ptr-tm-field" data-at="amount">
          <span className="ptr-pn-pay">
            <b>{t.payQ}</b>
            <span className="ptr-pn-amount">
              <input
                inputMode="decimal"
                dir="ltr"
                aria-label={t.payQ}
                placeholder="0"
                value={d.amount}
                aria-invalid={!!miss.amount}
                onChange={(e) =>
                  set({ amount: e.target.value.replace(/[^\d.]/g, '') })
                }
              />
              <i>{d.currency}</i>
            </span>
            <Segments
              plain
              label={t.payQ}
              value={d.market}
              items={[
                { id: 'Egypt', label: t.egypt },
                { id: 'International', label: t.intl },
              ]}
              onChange={(market) =>
                set({
                  market,
                  currency: (CURRENCY[market] as readonly string[]).includes(
                    d.currency,
                  )
                    ? d.currency
                    : 'EGP',
                })
              }
            />
            {d.market === 'International' ? (
              <Segments
                plain
                label={t.payQ}
                value={d.currency}
                items={CURRENCY.International.map((c) => ({
                  id: c as string,
                  label: c,
                }))}
                onChange={(currency) => set({ currency })}
              />
            ) : (
              <small>{t.payHelp}</small>
            )}
          </span>
          {say('amount')}
        </div>
      </div>
      <footer>
        <button
          type="submit"
          className="ptr-tm-btn"
          data-main
          data-big
          aria-disabled={busy || undefined}
        >
          <span className="ptr-tm-swap">
            <span data-off={busy ? 'up' : undefined}>{t.create}</span>
            <span data-off={busy ? undefined : 'down'}>{t.creating}</span>
          </span>
        </button>
        <button
          type="button"
          className="ptr-tm-btn"
          data-quiet
          onClick={onCancel}
        >
          {t.cancel}
        </button>
        <p className="ptr-tm-help">{t.createNote}</p>
      </footer>
    </form>
  );
}
