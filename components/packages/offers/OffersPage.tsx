'use client';

/** The page: what is said, the two packages, all of them, and what the client gets. The link is made over it. */
import { useState, type ReactNode } from 'react';
import { Chooser } from './Chooser';
import { Gets } from './Gets';
import { Empty, Head, Share } from './parts';
import { useOfferKeys } from './keys';
import type { Locale, Offer, Shelf } from './model';
import { useShelf, type Kept } from './shelf';
import { Stage } from './Stage';
import { wordsFor } from './words';
import './offers.css';

export function OffersPage({
  shelf,
  kept,
  l,
  maker,
  onAsk,
}: {
  shelf: Shelf;
  kept: Kept;
  l: Locale;
  /** The maker of a link for one package, until it is put away. */
  maker: (id: string, offers: Offer[], done: () => void) => ReactNode;
  /** A link is about to be asked for: time to have everything ready. */
  onAsk?: () => void;
}) {
  const desk = useShelf(shelf, kept);
  const t = wordsFor(l);
  /* The link is made over this page: the call goes on where it was. */
  const [asked, setAsked] = useState<string | null>(null);
  const link = (o: Offer) => {
    onAsk?.();
    setAsked(o.id);
  };
  useOfferKeys(desk, t, link);
  return (
    <>
      <main className="of">
        <Head desk={desk} t={t}>
          {desk.a ? <Share desk={desk} l={l} /> : null}
        </Head>
        {desk.a ? (
          <>
            <Stage desk={desk} l={l} onLink={link} />
            <div className="of-below">
              <Chooser desk={desk} l={l} />
              <Gets desk={desk} l={l} />
            </div>
          </>
        ) : (
          <Empty l={l} />
        )}
      </main>
      {asked ? maker(asked, desk.offers, () => setAsked(null)) : null}
    </>
  );
}
