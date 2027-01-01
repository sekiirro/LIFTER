'use client';

/**
 * TEST OF THE GYM TILE ONLY (T02-C-frame, W01's question): the shared leaderboard's gym list, on the sample records of
 * components/po/leaderboard/sample, drawn inside whichever frame hosts it. Not the coach's leaderboard; showcase only.
 */
import { useMemo } from 'react';
import '../leaderboard/leaderboard.css';
import { useShellCopy } from '../../shell/wo/hooks';
import type { DeckWorkspace } from '../deck/core';
import { WsTile } from '../deck/shared';
import { All } from '../leaderboard/All';
import { copyOf, words } from '../leaderboard/copy';
import { lookOf } from '../leaderboard/model';
import { SITUATIONS, TODAY } from '../leaderboard/sample/data';

const CARDS: DeckWorkspace[] = SITUATIONS.map((s) => ({
  id: s.id,
  label: s.label,
  finish: s.finish as DeckWorkspace['finish'],
  clients: s.clients,
  since: 2025,
}));

export function TileTest() {
  const { locale } = useShellCopy();
  const c = copyOf(locale);
  const w = useMemo(() => words(locale, TODAY), [locale]);
  const rows = SITUATIONS.map((s, i) => ({
    label: s.label,
    tile: <WsTile w={CARDS[i]!} size={40} />,
    ...lookOf(s.id, s.ledger(), TODAY),
  }));
  return (
    <main className="osp" data-tile-test>
      <p className="osp-note">
        {locale === 'ar'
          ? 'اختبار شكل الجيم في الإطار بس، مش لوحة الصدارة بتاعة المدرب'
          : "Test of the gym tile in this frame only, not the coach's leaderboard"}
      </p>
      <All
        rows={rows}
        today={TODAY}
        href={() => '#'}
        onOpen={() => {}}
        onPrepare={async () => ({ answer: 'failed' })}
        c={c}
        w={w}
      />
    </main>
  );
}
