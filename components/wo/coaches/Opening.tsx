'use client';

/** The page while it opens: its own sign and name, and the room its people will stand in. No number is drawn before it is known. */
import type { ReactNode } from 'react';
import { Head, useWords } from './kit';
import { BOARD_MARK, FOLLOW_MARK, TEAM_MARK } from './marks';
import './base.css';
import './opening.css';

const PAGE = {
  team: { mark: TEAM_MARK, word: 'team' },
  follow: { mark: FOLLOW_MARK, word: 'follow' },
  board: { mark: BOARD_MARK, word: 'board' },
} as const;
const ROOM: Record<keyof typeof PAGE, ReactNode> = {
  team: <i />,
  follow: (
    <>
      <i />
      <i />
      <i />
      <i />
    </>
  ),
  board: (
    <>
      <i />
      <i />
    </>
  ),
};
export function Opening({ page }: { page: keyof typeof PAGE }) {
  const { t } = useWords();
  const { mark, word } = PAGE[page];
  return (
    <main className="gec" aria-busy="true">
      <Head mark={mark} title={t[word]} />
      <p role="status" className="gec-sr">
        {t.opening}
      </p>
      <div className="gop" data-page={page} aria-hidden>
        {ROOM[page]}
      </div>
    </main>
  );
}
