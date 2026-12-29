import { readList } from '../../../../../components/po/clients/showcase/read';
import { TourList } from '../../../../../components/po/clients/showcase/TourList';

export default function WorkspaceOwnerClientsSample() {
  return (
    <TourList {...readList('plain', 'day', {}, new Set())} preferences={null} />
  );
}
