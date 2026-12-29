'use client';

/**
 * What a client really receives, screen by screen. Each one takes only what the real page takes: registration and
 * sign-in follow the brand colour but not the corners or the background, and the sign-in smoke is LIFTER's own.
 */
import {
  Bell,
  Check,
  ChevronRight,
  ClipboardCheck,
  Dumbbell,
  CalendarCheck,
  House,
  LayoutGrid,
  Salad,
  TrendingUp,
  User,
  Users,
} from 'lucide-react';
import { more } from './more';
import { Pic } from './Frame';
import {
  BANNER,
  COACH,
  LOGO,
  slotOf,
  type Picture,
  type Slot,
} from './picture-file';
import { dayLine } from './copy';
import { useScreen } from './screen-facts';

type Images = Readonly<Record<string, Picture>>;
type Shows = {
  images: Images;
  wide: boolean;
  /** Pressing a picture on the screen opens its place in the editor. */
  onPick: (slot: Slot) => void;
  /** Whether a part is this person's to change. A picture that isn't only shows. */
  may?: (part: string) => boolean;
};
/** Only for a pointer: the same places are all in the panel beside it. */
const spot = (slot: Slot, { onPick, may }: Pick<Shows, 'onPick' | 'may'>) =>
  may && !may(`img:${slot.id}`)
    ? null
    : { 'data-spot': '', onClick: () => onPick(slot) };

/** The name at the top of the client's app, chosen as the app chooses it. */
function useName() {
  const { ws, locale, names } = useScreen();
  return names?.[locale] || names?.[locale === 'ar' ? 'en' : 'ar'] || ws.label;
}

const TAB = [House, Dumbbell, Salad, TrendingUp];
/** The client's Today screen, as it is in the client portal. */
export function Home({ wide }: Pick<Shows, 'wide'>) {
  const { w, model, locale } = useScreen();
  const name = useName();
  const p = w.look.phone;
  const tabs = (
    <nav className="st-app-tabs">
      {TAB.map((Icon, i) => (
        <span key={i} data-on={!i || undefined}>
          <Icon size={wide ? 18 : 24} strokeWidth={2} />
          {p.tabs[i]}
        </span>
      ))}
    </nav>
  );
  return (
    <>
      <header className="st-app-top" data-aim="name picture">
        <i>{[...name.trim()][0]}</i>
        <b>
          <bdi>{name}</bdi>
        </b>
        {wide ? tabs : null}
        <span>
          <Bell size={22} />
        </span>
        <span>
          <User size={22} />
        </span>
      </header>
      <div className="st-app-body">
        <div>
          <small>{dayLine(model.now, locale)}</small>
          <h4>{p.hi}</h4>
        </div>
        <p className="st-app-wait">
          <i>
            <ClipboardCheck size={20} />
          </i>
          {p.wait}
          <ChevronRight size={20} className="dk-flip" />
        </p>
        <div className="st-app-plan">
          {/* eslint-disable-next-line @next/next/no-img-element -- the client portal's own artwork, decorative here */}
          <img src="/client-portal/strength.webp" alt="" />
          <h5>{p.plan}</h5>
          <p>{p.days}</p>
          <em data-aim="colour">
            {p.open}
            <ChevronRight size={18} className="dk-flip" />
          </em>
        </div>
        <div className="st-app-food">
          <header>
            <h5>{p.food}</h5>
            <em>
              {p.openFood}
              <ChevronRight size={18} className="dk-flip" />
            </em>
          </header>
          <div>
            <svg viewBox="0 0 120 120">
              {[
                [0, 0.29, 'a'],
                [0.31, 0.39, 'b'],
                [0.72, 0.26, 'c'],
              ].map(([from, len, k]) => (
                <circle
                  key={k}
                  data-k={k}
                  cx="60"
                  cy="60"
                  r="50"
                  pathLength={1}
                  strokeDasharray={`${len} 1`}
                  strokeDashoffset={-Number(from)}
                />
              ))}
              <text x="60" y="62">
                2150
              </text>
              <text x="60" y="80" className="st-app-unit">
                {p.kcal}
              </text>
            </svg>
            <ul>
              {(['160 g', '220 g', '70 g'] as const).map((g, i) => (
                <li key={g} data-k={'abc'[i]}>
                  {p.macros[i]}
                  <b dir="ltr">{g}</b>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      {wide ? null : tabs}
    </>
  );
}

const Art = ({ mode }: { mode: 'light' | 'dark' }) => (
  // eslint-disable-next-line @next/next/no-img-element -- a still of the real moving panel
  <img src={`/po-studio/smoke-${mode}.webp`} alt="" />
);

/** The page behind a registration link. */
export function Join({
  images,
  mode,
  ...press
}: Shows & { mode: 'light' | 'dark' }) {
  const { locale } = useScreen();
  const name = useName();
  const m = more(locale).look.join;
  const { banner, logo } = images;
  return (
    <div className="st-app-split">
      <div className="st-app-form">
        <header data-aim="name">
          {logo ? (
            <span className="st-app-logo" {...spot(LOGO, press)}>
              <Pic value={logo} slot={LOGO} fit="contain" />
            </span>
          ) : null}
          <b>
            <bdi>{name}</bdi>
          </b>
        </header>
        <div>
          <small>{m.by(name)}</small>
          <h4>{m.title}</h4>
          <p>{m.body}</p>
          <span>{m.name}</span>
          <span>{m.phone}</span>
          <em data-aim="colour">{m.go}</em>
        </div>
      </div>
      <div
        className="st-app-art"
        data-aim="picture"
        data-photo={banner ? '' : undefined}
        {...spot(BANNER, press)}
      >
        {banner ? <Pic value={banner} slot={BANNER} /> : <Art mode={mode} />}
        <b>{m.aside}</b>
        <p>{m.asideBody}</p>
      </div>
    </div>
  );
}

export function SignIn({
  images,
  own,
  mode,
  ...press
}: Shows & { own: boolean; mode: 'light' | 'dark' }) {
  const { ws, w } = useScreen();
  const p = w.look.phone;
  const coach = own ? images[COACH.id] : undefined;
  return (
    <div className="st-app-split" data-sign="">
      <div className="st-app-form">
        <header>
          <b>
            <bdi>{ws.label}</bdi>
          </b>
        </header>
        <div>
          <h4>{p.signIn}</h4>
          <p>{p.signBody}</p>
          <span>{p.email}</span>
          <span>{p.password}</span>
          <em data-aim="colour">{p.signIn}</em>
          <small>{p.forgot}</small>
        </div>
      </div>
      <div
        className="st-app-art"
        data-photo={coach ? '' : undefined}
        {...spot(COACH, press)}
      >
        {coach ? <Pic value={coach} slot={COACH} /> : <Art mode={mode} />}
        <b>{p.tag}</b>
        <p>{p.tagWhy}</p>
      </div>
    </div>
  );
}

/** Between signing up and the first plan: approval, then five days of the plan being made. */
export function Wait({ images, at, ...press }: Shows & { at: string }) {
  const { locale } = useScreen();
  const m = more(locale).look.wait;
  const slot = slotOf(at);
  const day = /^d(\d)/.exec(at.replace(/^chef-/, ''))?.[1];
  const step = at === 'mascot' ? 0 : 2;
  const now = images[at] ?? slot.src;
  return (
    <div className="st-app-waits">
      <ol>
        {m.steps.map((s, i) => (
          <li
            key={s}
            data-done={i < step || undefined}
            data-on={i === step || undefined}
          >
            <i>{i < step ? <Check size={14} strokeWidth={3} /> : null}</i>
            {s}
          </li>
        ))}
      </ol>
      <div className="st-app-chef" {...spot(slot, press)}>
        {now ? <Pic value={now} slot={slot} fit="contain" /> : null}
      </div>
      <h4>
        {day ? m.day(day) : at === 'mascot' ? m.pending : slot.name[locale]}
      </h4>
      <p>{at === 'mascot' ? m.pendingBody : m.plan}</p>
    </div>
  );
}

const TEAM = {
  en: {
    hi: 'Today',
    lead: '3 check-ins to answer',
    go: 'Answer check-ins',
    list: 'Your clients',
    rows: [
      'Salma Adel',
      'Omar Khaled',
      'Nadine Karim',
      'Youssef Ali',
      'Mona Tarek',
      'Hassan Fathy',
      'Laila Nour',
      'Adam Sherif',
    ],
    due: [
      'Plan ends Sunday',
      'New check-in',
      'New check-in',
      'On track',
      'On track',
      'New check-in',
      'On track',
      'On track',
    ],
    tabs: ['Today', 'Clients', 'Plans', 'More'],
  },
  ar: {
    hi: 'النهارده',
    lead: '3 متابعات مستنية رد',
    go: 'رد على المتابعات',
    list: 'العملاء',
    rows: [
      'سلمى عادل',
      'عمر خالد',
      'نادين كريم',
      'يوسف علي',
      'منى طارق',
      'حسن فتحي',
      'ليلى نور',
      'آدم شريف',
    ],
    due: [
      'الخطة بتخلص الأحد',
      'متابعة جديدة',
      'متابعة جديدة',
      'ماشي تمام',
      'ماشي تمام',
      'متابعة جديدة',
      'ماشي تمام',
      'ماشي تمام',
    ],
    tabs: ['النهارده', 'العملاء', 'الخطط', 'المزيد'],
  },
};
const DESK = [CalendarCheck, Users, ClipboardCheck, LayoutGrid];
/** What the workspace's own team works in. It takes the colour, the corners and the background, as the client app does. */
export function Team({ wide }: Pick<Shows, 'wide'>) {
  const { ws, locale } = useScreen();
  const t = TEAM[locale];
  const tabs = (
    <nav className="st-app-tabs">
      {DESK.map((Icon, i) => (
        <span key={i} data-on={!i || undefined}>
          <Icon size={wide ? 18 : 24} strokeWidth={2} />
          {t.tabs[i]}
        </span>
      ))}
    </nav>
  );
  return (
    <>
      <header className="st-app-top">
        <i>{ws.label.trim()[0]}</i>
        <b>
          <bdi>{ws.label}</bdi>
        </b>
        {wide ? tabs : null}
        <span>
          <Bell size={22} />
        </span>
      </header>
      <div className="st-app-body st-app-team">
        <div className="st-app-lead">
          <h4>{t.hi}</h4>
          <p>{t.lead}</p>
          <em data-aim="colour">{t.go}</em>
        </div>
        <div className="st-app-people">
          <h5>{t.list}</h5>
          {t.rows.slice(0, wide ? 8 : 4).map((n, i) => (
            <p key={n}>
              <i>{n[0]}</i>
              <span>
                <b>{n}</b>
                <small>{t.due[i]}</small>
              </span>
              <ChevronRight size={20} className="dk-flip" />
            </p>
          ))}
        </div>
      </div>
      {wide ? null : tabs}
    </>
  );
}
