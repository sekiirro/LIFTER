'use client';

// Filter chips with counts follow 21st @cnippet-dev Role Filter Chips (C68).
import { Anatomy } from '../anatomy/Anatomy';
import { SegmentedControl } from '../ds/SegmentedControl';
import {
  EQUIPMENT_CODES,
  type EquipmentCode,
  type MuscleGroupCode,
} from '../../lib/catalog/schemas';
import type { Copy, Key } from './copy';
import { activeCount, noFilters, type Filters } from './model';
import styles from './board.module.css';

const REGIONS: readonly [Key, readonly MuscleGroupCode[]][] = [
  ['regionChest', ['chest']],
  ['regionBack', ['lats', 'upper_back', 'traps', 'spinal_erectors']],
  ['regionShoulders', ['front_delts', 'side_delts', 'rear_delts']],
  ['regionArms', ['biceps', 'triceps', 'forearms']],
  ['regionCore', ['abs']],
  [
    'regionLegs',
    ['quads', 'hamstrings', 'glutes', 'adductors', 'abductors', 'calves'],
  ],
];

const toggle = <T,>(list: T[], item: T) =>
  list.includes(item) ? list.filter((v) => v !== item) : [...list, item];

export function FilterRail({
  filters,
  counts,
  names,
  t,
  onChange,
}: {
  filters: Filters;
  counts: {
    muscles: Record<MuscleGroupCode, number>;
    equipment: Record<EquipmentCode, number>;
  };
  names: {
    muscle: (code: string) => string;
    equipment: (code: string) => string;
  };
  t: Copy;
  onChange: (change: Partial<Filters>) => void;
}) {
  const chip = (
    key: string,
    label: string,
    count: number,
    on: boolean,
    press: () => void,
  ) => (
    <button
      key={key}
      type="button"
      className={styles.chip}
      aria-pressed={on}
      data-empty={(!count && !on) || undefined}
      onClick={press}
    >
      {label}
      <span>{count}</span>
    </button>
  );
  const toggleMuscle = (code: MuscleGroupCode) =>
    onChange({ muscles: toggle(filters.muscles, code) });

  return (
    <div className={styles.railBody}>
      <div className={styles.railHead}>
        <h2>{t('filters')}</h2>
        {activeCount(filters) > 0 && (
          <button
            type="button"
            className={styles.textButton}
            onClick={() =>
              onChange({
                ...noFilters,
                query: filters.query,
                sort: filters.sort,
              })
            }
          >
            {t('clearAll')}
          </button>
        )}
      </div>

      <section>
        <h3>{t('muscles')}</h3>
        <Anatomy
          className={styles.railAnatomy}
          label={t('muscleFilter')}
          viewLabels={{ front: t('front'), back: t('back') }}
          nameOf={names.muscle}
          selected={filters.muscles}
          onToggle={toggleMuscle}
        />
        <div className={styles.regions}>
          {REGIONS.map(([region, codes]) => (
            <div key={region} role="group" aria-label={t(region)}>
              <span className={styles.regionName}>{t(region)}</span>
              <span className={styles.chips}>
                {codes.map((code) =>
                  chip(
                    code,
                    names.muscle(code),
                    counts.muscles[code],
                    filters.muscles.includes(code),
                    () => toggleMuscle(code),
                  ),
                )}
              </span>
            </div>
          ))}
        </div>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={filters.secondaryToo}
            onChange={(event) =>
              onChange({ secondaryToo: event.target.checked })
            }
          />
          {t('secondaryToo')}
        </label>
      </section>

      <section>
        <h3>{t('equipment')}</h3>
        <div className={styles.chips}>
          {EQUIPMENT_CODES.map((code) =>
            chip(
              code,
              names.equipment(code),
              counts.equipment[code],
              filters.equipment.includes(code),
              () => onChange({ equipment: toggle(filters.equipment, code) }),
            ),
          )}
        </div>
      </section>

      <section>
        <h3>{t('source')}</h3>
        <SegmentedControl
          size="sm"
          className="w-full"
          aria-label={t('source')}
          value={filters.source}
          onValueChange={(source) => onChange({ source })}
          segments={[
            { value: 'all', label: t('all') },
            { value: 'global', label: t('sourceGlobal') },
            { value: 'workspace', label: t('sourceWorkspace') },
          ]}
        />
      </section>

      <section>
        <h3>{t('video')}</h3>
        <SegmentedControl
          size="sm"
          className="w-full"
          aria-label={t('video')}
          value={filters.video}
          onValueChange={(video) => onChange({ video })}
          segments={[
            { value: 'all', label: t('any') },
            { value: 'with', label: t('hasVideo') },
            { value: 'without', label: t('noVideoShort') },
          ]}
        />
      </section>
    </div>
  );
}
