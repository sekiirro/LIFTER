'use client';

/**
 * What a role can do. The list never moves: choosing another role only lights other lines, so the difference is what changes.
 * Under each role's name stands how much of it that is, and the person's own face marks the role they have.
 */
import { Check, Minus } from 'lucide-react';
import { useRef, useState, type CSSProperties } from 'react';
import { firstName, put } from './copy';
import {
  ABILITIES,
  can,
  ROLES,
  type Ability,
  type Person,
  type Role,
} from '../../../lib/platform-owner/people';
import { useTeam } from './store';
import type { Figure, Grounds } from './figure';
import { Glyph } from './Glyph';
import { Peep } from './Peep';
import { moreFor, roleSays } from './words';

const GROUPS: [
  key: 'gCoach' | 'gSpace' | 'gClients' | 'gMoney',
  list: Ability[],
][] = [
  ['gCoach', ['coaching_work', 'read_form_answers', 'author_forms']],
  ['gClients', ['generate_registration_link', 'approve_registration']],
  [
    'gMoney',
    [
      'record_payment',
      'configure_installment_schedule',
      'confirm_renewal_payment',
      'manage_freeze',
    ],
  ],
  ['gSpace', ['generate_recovery_link', 'manage_branding']],
];
const N = new Map(GROUPS.flatMap(([, l]) => l).map((a, i) => [a, i]));

export function Roles({
  p,
  f,
  grounds,
}: {
  p: Person;
  f: Figure;
  grounds: Grounds;
}) {
  const { t, locale, rtl } = useTeam();
  const m = moreFor(locale),
    row = useRef<HTMLDivElement>(null);
  const [role, setRole] = useState<Role>(p.role);
  const much = (r: Role) => {
    const n = ABILITIES.filter((a) => can(r, a)).length;
    return put(n === ABILITIES.length ? m.allOf : m.nOf, {
      n,
      m: ABILITIES.length,
    });
  };
  const go = (by: number) => {
    setRole(ROLES[(ROLES.indexOf(role) + by + 3) % 3]!);
    requestAnimationFrame(() =>
      row.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus(),
    );
  };
  return (
    <div
      className="ptr-ro"
      style={{ '--at': ROLES.indexOf(role) } as CSSProperties}
    >
      <div
        ref={row}
        className="ptr-ro-pick"
        role="radiogroup"
        aria-label={m.roles}
        onKeyDown={(e) => {
          const by = {
            ArrowRight: rtl ? -1 : 1,
            ArrowLeft: rtl ? 1 : -1,
            ArrowDown: 1,
            ArrowUp: -1,
          }[e.key];
          if (by) {
            e.preventDefault();
            go(by);
          }
        }}
      >
        <span className="ptr-ro-thumb" aria-hidden />
        {ROLES.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={r === role}
            data-first={r === p.role || undefined}
            tabIndex={r === role ? 0 : -1}
            onClick={() => setRole(r)}
            aria-label={`${t[r]}${r === p.role ? `, ${firstName(p.name)}` : ''}. ${put(m.canN, { n: ABILITIES.filter((a) => can(r, a)).length, m: ABILITIES.length })}`}
          >
            <span className="ptr-ro-ico" aria-hidden>
              <Glyph is={r} size={22} />
            </span>
            <b>{t[r]}</b>
            <small>{much(r)}</small>
            {r === p.role ? (
              <span className="ptr-ro-face" aria-hidden>
                <Peep
                  f={f}
                  grounds={grounds}
                  tone={p.invite ? 'line' : 'full'}
                />
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <p className="ptr-ro-says" key={role} aria-live="polite">
        {roleSays(m, role)}
      </p>
      <div className="ptr-ro-all">
        {GROUPS.map(([k, l]) => (
          <section key={k}>
            <h3>{m[k]}</h3>
            <ul>
              {l.map((a) => (
                <li
                  key={a}
                  data-yes={can(role, a) || undefined}
                  style={{ '--i': N.get(a) } as CSSProperties}
                >
                  <span className="ptr-ro-tick" aria-hidden>
                    <Check size={12} strokeWidth={3.4} />
                    <Minus size={11} strokeWidth={2.6} />
                  </span>
                  <span className="ptr-ro-sr">
                    {can(role, a) ? t.yes : t.no}:{' '}
                  </span>
                  {t[`ab_${a}`]}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="ptr-ro-you">
        <p>
          <Glyph is="lock" size={16} />
          {m.onlyYou}
        </p>
        <p>
          <Glyph is={p.role} size={16} />
          {m.fixed}
        </p>
      </div>
    </div>
  );
}
