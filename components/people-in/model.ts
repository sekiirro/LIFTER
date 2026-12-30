/** One person coming into a gym: what is known, what is still missing, and what the product accepts. No screen in here. */
import { validatePassword } from '../../lib/auth/password-policy';
import { normalizedEmail } from '../../lib/client-accounts/validation';
import {
  isPastCalendarDate,
  isReservedSignupUsername,
  isValidSignupUsername,
  isValidTelegramUsername,
  validateSignupName,
} from '../../lib/forms/signup-policy';

export type Fact = 'name' | 'phone' | 'email' | 'birth';
/** The order a person is asked in. */
export const FACTS: readonly Fact[] = ['name', 'phone', 'email', 'birth'];
export type Person = {
  name: string;
  /** ISO country, and what was typed after it. Empty: the number itself says its country, as +1 or 001. */
  country: string;
  phone: string;
  email: string;
  /** 1998-04-03, or the parts typed so far: 1998-04- */
  birth: string;
  telegram: string;
  /** Empty: proposed from the e-mail. */
  username: string;
  password: string;
};
export const NOBODY: Person = {
  name: '',
  country: 'EG',
  phone: '',
  email: '',
  birth: '',
  telegram: '',
  username: '',
  password: '',
};

export type Fault =
  | 'missing'
  | 'words'
  | 'short'
  | 'format'
  | 'day'
  | 'future'
  | 'taken'
  | 'here'
  | 'username'
  | 'password';

/** Arabic digits are read as what they are. */
export const latin = (s: string) =>
  s.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15));
export const digits = (s: string) => latin(s).replace(/\D/g, '');

/** The national number without spaces, a leading zero or the country's own code. */
export function national(country: string, typed: string, code: string) {
  const plain = latin(typed).trim();
  let d = digits(plain);
  if (/^(\+|00)/.test(plain)) {
    d = d.replace(/^00/, '');
    if (!country) return d;
    if (d.startsWith(code)) d = d.slice(code.length);
  } else if (country === 'EG' && d.length === 12 && d.startsWith('20'))
    d = d.slice(2);
  return d.replace(/^0+/, '');
}
/** A number out of a sheet: Egyptian unless it says otherwise. The older template wrote {"country":"US","nationalNumber":"…"}. */
export function placed(cell: string): Pick<Person, 'country' | 'phone'> {
  const plain = latin(cell).trim();
  if (plain.startsWith('{'))
    try {
      const was = JSON.parse(plain) as Record<string, unknown>;
      if (
        typeof was.country === 'string' &&
        /^[A-Z]{2}$/.test(was.country) &&
        typeof was.nationalNumber === 'string'
      )
        return { country: was.country, phone: was.nationalNumber };
    } catch {
      /* Not that after all: judged as it stands. */
    }
  return /^(\+|00)(?!20)/.test(plain.replace(/[\s()-]/g, ''))
    ? { country: '', phone: plain }
    : { country: 'EG', phone: cell };
}
/** 0100 234 5678: an Egyptian mobile the way it is said. */
export function spoken(country: string, typed: string, code: string) {
  const d = national(country, typed, code);
  if (!country) return `+${d}`;
  return country === 'EG' && d.length === 10
    ? `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`
    : d.replace(/(\d{3})(?=\d{3})/g, '$1 ');
}

/** 1998-4-3 as it was typed, 1998-04-03 as it is kept. */
export function whole(birth: string) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(birth);
  return m ? `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}` : '';
}
export function faultOf(p: Person, fact: Fact, code = '20'): Fault | null {
  switch (fact) {
    case 'name':
      return !p.name.trim()
        ? 'missing'
        : validateSignupName(p.name)
          ? null
          : 'words';
    case 'phone': {
      const d = national(p.country, p.phone, code);
      if (!d) return 'missing';
      if (p.country === 'EG')
        return /^1[0125]\d{8}$/.test(d)
          ? null
          : d.length < 10
            ? 'short'
            : 'format';
      return d.length < 6 ? 'short' : d.length > 14 ? 'format' : null;
    }
    case 'email':
      return !p.email.trim()
        ? 'missing'
        : normalizedEmail(p.email.trim()) &&
            /@[^@]+\.[^@.\s]{2,}$/.test(p.email.trim())
          ? null
          : 'format';
    case 'birth': {
      const day = whole(p.birth);
      if (!day) return 'missing';
      const [y, m, d] = day.split('-').map(Number);
      const at = new Date(Date.UTC(y!, m! - 1, d!));
      if (at.getUTCMonth() !== m! - 1 || at.getUTCDate() !== d) return 'day';
      if (y! < 1910) return 'day';
      return isPastCalendarDate(day, new Date()) ? null : 'future';
    }
  }
}

/** «عبد الرحمن» is one first name. */
export function firstName(name: string) {
  const w = name.trim().split(/\s+/);
  return /^(عبد|أبو|ابو|عبد-)$/.test(w[0] ?? '') && w[1]
    ? `${w[0]} ${w[1]}`
    : (w[0] ?? '');
}

/** What signs in is the e-mail; the username only has to exist and fit. */
export function usernameFor(p: Person, extra = '') {
  if (p.username) return p.username;
  if (!p.email) return '';
  let u = p.email
    .split('@')[0]!
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 20 - extra.length);
  if (u.length < 3 || isReservedSignupUsername(u))
    u = `${u}${digits(p.phone).slice(-4)}`.slice(0, 20 - extra.length);
  return u ? u + extra : '';
}
export const usernameFits = (u: string) =>
  isValidSignupUsername(u) && !isReservedSignupUsername(u);
export const telegramFits = isValidTelegramUsername;
export const passwordFits = (p: string) => validatePassword(p).valid;

/** Easy to read out: kamo-4821-tilu. About 38 bits, and the sign-in page limits tries. */
export function newPassword() {
  const n = crypto.getRandomValues(new Uint32Array(9));
  const c = 'bdfgkmnprstvz',
    v = 'aeiou';
  const beat = (i: number) =>
    c[n[i]! % c.length]! + v[Math.floor(n[i]! / 97) % v.length]!;
  return `${beat(0)}${beat(1)}-${1000 + (n[2]! % 9000)}-${beat(3)}${beat(4)}`;
}
