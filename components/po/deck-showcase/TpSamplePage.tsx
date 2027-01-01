'use client';

/**
 * A coach's page inside the coach's Deck (T02-C-frame). The coach's own sample pages are mounted as they are, so they
 * can be judged in the new frame before their own sessions replace them. A client's file stands in with its gym's name.
 */
import { TileTest } from './TileTest';
import { SummaryTest } from './SummaryTest';
import { useDeckContext } from '../deck/context';
import { WsTile } from '../deck/shared';
import { LostPage } from '../../system-states/live';
import { TrainerShowcaseToday } from '../../tp/showcase/TrainerShowcaseToday';
import { TrainerShowcaseReview } from '../../tp/showcase/TrainerShowcaseReview';
import { TrainerShowcaseRequests } from '../../tp/showcase/TrainerShowcaseRequests';
import { TrainerShowcaseMe } from '../../tp/showcase/TrainerShowcaseMe';
import { TpNotYet } from '../../tp/showcase/TpNotYet';
import { tpClientName } from './tpCases';
import './owner-sample.css';

export function TpSamplePage({ path }: { path: readonly string[] }) {
  const shell = useDeckContext()!;
  const { ws, plan, key, locale, scope } = shell;
  const ar = locale === 'ar';
  if (!ws)
    return scope === 'missing' || scope === 'none' ? (
      <LostPage coach />
    ) : (
      <main className="osp" />
    );
  const [first, id] = path;
  if (!first) return <TrainerShowcaseToday />;
  if (first === 'tile-test') return <TileTest />;
  if (first === 'summary-test') return <SummaryTest />;
  if (first === 'trainer-check-ins') return <TrainerShowcaseReview />;
  if (first === 'requests') return <TrainerShowcaseRequests />;
  if (first === 'me') return <TrainerShowcaseMe />;
  if (first === 'clients' && id) {
    const name = tpClientName(ws.id, id);
    return (
      <main className="osp">
        <p className="osp-gym">
          <WsTile w={ws} size={24} />
          <bdi>{ws.label}</bdi>
        </p>
        <h1>
          <bdi>{name ?? (ar ? 'عميل' : 'Client')}</bdi>
        </h1>
        <p>
          {name
            ? ar
              ? 'ملف تجريبي لعميل من الجيم ده.'
              : 'Sample file of a client of this gym.'
            : ar
              ? 'العميل ده مش في الجيم ده.'
              : 'This client isn’t in this gym.'}
        </p>
      </main>
    );
  }
  if (key === 'none') return <LostPage coach />;
  return (
    <main className="osp">
      <p className="osp-gym">
        <WsTile w={ws} size={24} />
        <bdi>{ws.label}</bdi>
      </p>
      <h1>{plan.label(key, locale)}</h1>
      <TpNotYet />
    </main>
  );
}
