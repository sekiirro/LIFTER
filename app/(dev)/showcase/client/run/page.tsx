import { CpRoot } from '../../../../../components/cp/core/CpRoot';
import { ClientRunFrame } from '../../../../../components/forms-studio/shared/ClientRunFrame';

export const dynamic = 'force-dynamic';

/** /showcase/client/run: a client's whole visit on the form being written, for "Try it". Nothing is saved or sent. */
export default async function ClientRunPage({
  searchParams,
}: {
  searchParams: Promise<{ gym?: string }>;
}) {
  const { gym } = await searchParams;
  return (
    <CpRoot>
      <ClientRunFrame gym={gym || 'Iron Temple Gym'} sample />
    </CpRoot>
  );
}
