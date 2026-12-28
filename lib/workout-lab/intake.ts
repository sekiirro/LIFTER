/* What the client's own form says about training, in the words the client saw. Nothing is guessed: a question that was
   not asked or not answered is not there. */
export type Two = { ar: string; en: string };
export type IntakeFacts = {
  submittedAt: string | null;
  goal: Two | null;
  days: number | null;
  minutes: number | null;
  /** Injuries, as they were written. */ care: string | null;
  answers: { ask: Two; say: Two }[];
};
type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): string =>
  typeof v === 'string'
    ? v.trim()
    : typeof v === 'number' && Number.isFinite(v)
      ? String(v)
      : '';
const two = (v: unknown): Two | null => {
  if (typeof v === 'string')
    return v.trim() ? { ar: v.trim(), en: v.trim() } : null;
  if (!isObj(v)) return null;
  const ar = text(v.ar),
    en = text(v.en);
  return ar || en ? { ar: ar || en, en: en || ar } : null;
};
const both = (v: string): Two => ({ ar: v, en: v });
const western = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

/** Training first, then what decides how hard and how long. A detail is part of the answer it belongs to. */
const ASKED = [
  'T01',
  'T03',
  'T04',
  'T02',
  'T08',
  'T05',
  'T06',
  'T07.liked',
  'T07.disliked',
  'T07',
  'B03',
  'B05',
] as const;
const DETAIL = ['details', 'detail', 'sport', 'system'];

export function readIntake(
  answers: unknown,
  snapshot: unknown,
  master: readonly unknown[],
  submittedAt: string | null,
): IntakeFacts {
  const a = isObj(answers) ? answers : {};
  const asked = (id: string): Raw | undefined => {
    const of = (list: unknown) =>
      Array.isArray(list)
        ? (list.find((q) => isObj(q) && q.id === id) as Raw | undefined)
        : undefined;
    return of(isObj(snapshot) ? snapshot.questions : null) ?? of(master);
  };
  /** The answer's own label. A code nobody can read is not shown. */
  const label = (id: string, code: string): Two => {
    for (const q of [
      asked(id),
      master.find((x) => isObj(x) && x.id === id) as Raw | undefined,
    ]) {
      if (!q) continue;
      const labels = q.optionLabels ?? q.choiceLabels,
        at = Array.isArray(q.choices) ? q.choices.indexOf(code) : -1;
      const hit = at >= 0 && Array.isArray(labels) ? two(labels[at]) : null;
      if (hit) return hit;
      const option = Array.isArray(q.options)
        ? q.options.find((o) => isObj(o) && (o.id === code || o.value === code))
        : null;
      const said = isObj(option) ? two(option.label) : null;
      if (said) return said;
    }
    /* "ref:<id>:<name>" and "medium:eggs" carry the readable part at the end. */
    return both(
      western(
        /^[a-z]+:/.test(code)
          ? code.slice(code.lastIndexOf(':') + 1).replace(/[-_]+/g, ' ')
          : code,
      ),
    );
  };
  const detail = (id: string): string => {
    const v = a[id];
    if (isObj(v)) {
      const d = DETAIL.map((k) => text(v[k])).find(Boolean);
      if (d) return d;
    }
    return DETAIL.map((k) => text(a[`${id}.${k}`])).find(Boolean) ?? '';
  };
  const say = (id: string): Two | null => {
    const v =
      isObj(a[id]) && 'value' in (a[id] as Raw) ? (a[id] as Raw).value : a[id];
    if (v === true)
      return both(detail(id)).ar ? both(detail(id)) : { ar: 'أيوه', en: 'Yes' };
    if (v === false) return { ar: 'لأ', en: 'No' };
    if (Array.isArray(v)) {
      const list = v
        .map(text)
        .filter(Boolean)
        .map((x) => label(id, x));
      return list.length
        ? {
            ar: list.map((x) => x.ar).join('، '),
            en: list.map((x) => x.en).join(', '),
          }
        : null;
    }
    const s = text(v);
    if (!s) return null;
    const unit = two(asked(id)?.unit),
      said = label(id, s);
    if (id === 'T04' && /^\d+$/.test(western(s)))
      return { ar: `${western(s)} دقيقة`, en: `${western(s)} minutes` };
    return unit && typeof v === 'number'
      ? { ar: `${said.ar} ${unit.ar}`, en: `${said.en} ${unit.en}` }
      : said;
  };
  const number = (id: string, low: number, high: number): number | null => {
    const n = Number(
      /^\s*(\d+(?:\.\d+)?)/.exec(western(text(a[id])))?.[1] ?? Number.NaN,
    );
    return n >= low && n <= high ? n : null;
  };
  const hurt = isObj(a.T02) ? a.T02.value : a.T02;
  const care =
    hurt === true
      ? detail('T02')
      : hurt === false || hurt === undefined || hurt === null
        ? ''
        : text(hurt);
  /* "An hour and a half" is an answer too, but not a number the calculators may use. */
  const time = text(a.T04),
    minutes = /^\s*[\d٠-٩]+(?:\s*(?:min|minutes|دقيقة|دقيقه|د))?\s*$/i.test(
      time,
    )
      ? number('T04', 10, 300)
      : null;
  return {
    submittedAt,
    goal: text(a.T01) ? say('T01') : null,
    days: number('T03', 1, 7),
    minutes,
    care: care || null,
    answers: ASKED.flatMap((id) => {
      const q = asked(id),
        ask = two(q?.label),
        s = ask && say(id);
      return ask && s ? [{ ask, say: s }] : [];
    }),
  };
}
