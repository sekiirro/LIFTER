/** Answers the page from memory. Real seed, simulated saving: nothing here reaches a server. */
import type { Catalogue, Exercise } from '../../../lib/exercise-catalog/types';
import { applied } from '../xlb/model';
import type { LibraryPort, Own, Seen, WorkspaceVideo } from '../xlb/port';
import type { Scene } from './scenes';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function shelf(scene: Scene, seed: Catalogue): Catalogue {
  const copy = structuredClone(seed);
  if (scene === 'empty') return { ...copy, exercises: [] };
  if (scene === 'one')
    return {
      ...copy,
      exercises: copy.exercises.filter((e) => e.key === 'hack-squat'),
    };
  if (scene === 'thousand') {
    const ready = copy.exercises.filter((e) => !e.ask.length);
    const places = [
      'Tempo',
      'Paused',
      'Low anchor',
      'High anchor',
      'Offset',
      'Split stance',
      'Half-kneeling',
      'Long lever',
      'Short lever',
      'Neutral grip',
      'Wide stance',
      'Heels raised',
    ];
    places.forEach(
      (p, i) =>
        (copy.traits[`x${i}`] = { axis: 'path', en: p, ar: `شكل ${i + 1}` }),
    );
    return {
      ...copy,
      exercises: [
        ...copy.exercises,
        ...ready.flatMap((e) =>
          places.slice(0, 11).map((p, i): Exercise => ({
            ...structuredClone(e),
            key: `${e.key}-x${i}`,
            id: `${e.id}-x${i}`,
            en: `${p} ${e.en}`,
            ar: `${e.ar} شكل ${i + 1}`,
            aliases: [],
            traits: [...e.traits, `x${i}`],
          })),
        ),
      ],
    };
  }
  if (scene === 'worst') {
    const long = copy.exercises.find(
      (e) => e.key === 'seated-dumbbell-lateral-raise',
    )!;
    Object.assign(long, {
      en: 'Chest-Supported Half-Kneeling Single-Arm Cuffed Low-to-High Behind-the-Back Cable Lateral Raise With Neutral Grip',
      ar: 'رفرفة جانبي كابل بالكاف لإيد واحدة من ورا الضهر على ركبة ونص وصدر مسنود بمسكة محايدة من تحت لفوق',
      aliases: [
        'BTB',
        'half-kneeling cuffed behind-the-back cable lateral raise, low anchor',
        'رفرفة كاف',
        'x',
        '🔥 side delts',
        'DB/BB combo (old name) — do not use',
      ],
      secondary: ['front_delts', 'traps', 'upper_back', 'forearms', 'abs'],
      defaults: {
        sets: 10,
        reps: { min: 100, max: 100 },
        seconds: null,
        rir: [5, 5, 4, 4, 3, 3, 2, 2, 1, 0],
        rest: 600,
      },
      notes:
        'Keep the shoulder down, stop when the elbow reaches the height of the shoulder, and never let the cable pull the arm across the body.\nلو الكتف بيوجع وقف فورًا وبلّغ المدرب.',
      alternatives: [
        'cable-lateral-raise',
        'dumbbell-lateral-raise',
        'wrist-height-cable-lateral-raise',
      ],
    });
    Object.assign(
      copy.exercises.find((e) => e.key === 'dumbbell-lateral-raise')!,
      {
        ar: null,
        aliases: [],
        defaults: {
          sets: 4,
          reps: null,
          seconds: { min: 30, max: 60 },
          rir: [2, 1, 0],
          rest: 0,
        },
      },
    );
    copy.movements.lateral_raise = {
      en: 'Standing or Seated Lateral Raise and Its Many Variations',
      ar: 'رفرفة جانبي واقف أو قاعد بكل أشكالها',
    };
  }
  return copy;
}
const OWN: Record<string, Own> = {
  'dumbbell-lateral-raise': {
    defaults: { rest: 60, reps: { min: 12, max: 15 }, seconds: null },
  },
  'leg-press': { defaults: { rest: 120 } },
  'flat-dumbbell-chest-press': { ar: 'بنش دمبل', defaults: { rir: [2] } },
};

const WORKSPACES = [
  'Alex Coastal Fitness',
  'Giza Iron House',
  'Nile Strength Club',
  'Riyadh Online Coaching',
  'Zamalek Performance',
];

type Observed = Record<
  string,
  {
    evidence: { note: string; url: string | null } | null;
    chosen: [string, string, number] | null;
    seen: Seen[];
  }
>;
export function samplePort(
  scene: Scene,
  workspace: { id: string; name: string } | null,
  seed: Catalogue,
  observed: Observed,
): LibraryPort {
  let tries = 0;
  const ms = scene === 'slow' ? 2600 : 340;
  const videos = new Map<string, WorkspaceVideo[]>();
  const answer = async () => {
    await wait(ms);
    tries += 1;
    return scene === 'failing' && tries % 2 === 1
      ? ({ ok: false, why: 'offline' } as const)
      : ({ ok: true } as const);
  };
  return {
    scope: workspace ? { kind: 'workspace', ...workspace } : { kind: 'shared' },
    owns: scene !== 'coach',
    async load() {
      await wait(scene === 'slow' ? 2600 : 60);
      // Down for the first second of a visit, back when someone tries again.
      const since = Number(sessionStorage.getItem('xlb-down') ?? 0);
      if (scene === 'down' && (!since || Date.now() - since < 1000))
        return (
          sessionStorage.setItem('xlb-down', String(since || Date.now())),
          null
        );
      sessionStorage.removeItem('xlb-down');
      const catalogue = shelf(scene, seed);
      if (workspace)
        catalogue.exercises.push({
          ...structuredClone(
            catalogue.exercises.find((e) => e.key === 'cable-lateral-raise') ??
              catalogue.exercises[0]!,
          ),
          key: 'own-1',
          id: 'own-1',
          en: 'Coach Karim’s Leaning Cable Lateral Raise',
          ar: 'رفرفة كريم مايل كابل',
          aliases: [],
          traits: ['cross_body'],
          workspace: workspace.id,
        });
      // A coach never receives the owner's private records, not even their number.
      if (scene === 'coach' || workspace)
        catalogue.exercises = catalogue.exercises.filter((e) => !e.ask.length);
      return { catalogue, own: workspace ? structuredClone(OWN) : {} };
    },
    async save(changes, force) {
      if (scene === 'conflict' && !force && changes[0]) {
        await wait(ms);
        const e = changes[0].exercise;
        return {
          ok: false,
          why: 'conflict',
          key: e.key,
          theirs: {
            ...applied(e, { defaults: { rest: 180 } }),
            version: e.version + 1,
          },
        };
      }
      return answer();
    },
    async videosOf(key) {
      await wait(ms);
      if (scene === 'down') return null;
      const list =
        videos.get(key) ??
        WORKSPACES.map((name, i) => ({
          id: `w${i}`,
          name,
          version: 0,
          video: null,
        }));
      videos.set(key, list);
      return structuredClone(list);
    },
    async saveVideo(e, at, video) {
      const r = await answer();
      if (!r.ok) return 'offline';
      const it = videos.get(e.key)?.find((w) => w.id === at.id);
      if (it) Object.assign(it, { video, version: it.version + 1 });
      return 'ok';
    },
    create: answer,
    settle: answer,
    restore: answer,
    setState: answer,
    async seen(key) {
      const o = observed[seed.exercises.find((e) => e.key === key)?.id ?? ''];
      return {
        rows: o?.seen ?? [],
        chosen: o?.chosen ?? null,
        evidence: o?.evidence ?? null,
      };
    },
  };
}
